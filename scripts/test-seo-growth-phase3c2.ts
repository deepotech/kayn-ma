/**
 * test-seo-growth-phase3c2.ts
 *
 * Phase 3C.2 Verification Test Suite:
 * Brand-City Internal Link Qualification + Dynamic Sitemap
 *
 * Covers:
 * 1. Centralized Threshold & Helpers (BRAND_CITY_INDEX_MIN_LISTINGS = 3)
 * 2. Brand & City Slug Validation (Catalog lookups & alias resolution)
 * 3. Brand Landing Page Internal Link Qualification (filterQualifyingBrandCities)
 * 4. Brand Page Route Implementation & Anti-N+1 Invariants (page.tsx)
 * 5. Dynamic Sitemap Combination Qualification (filterSitemapEligibleBrandCities)
 * 6. Dynamic Sitemap URL Generation (bilingual reciprocity, zero noindex)
 * 7. Sitemap Orchestration Integration (sitemap-utils.ts & sitemap.ts)
 * 8. Performance & Query Strategy Invariants (Batch queries, zero N+1)
 * 9. Regression Safety on City, Model & Brand-City Routes
 */

require('./register-paths.js');

import * as fs from 'fs';
import * as path from 'path';

import {
    BASE_URL,
    LOCALES,
    BRAND_CITY_INDEX_MIN_LISTINGS,
    validateBrandSlug,
    validateCitySlug,
    isBrandCityInventoryQualified,
    isBrandCityIndexable,
    getBrandCityRobots,
    isBrandCitySitemapEligible,
    filterQualifyingBrandCities,
    filterSitemapEligibleBrandCities,
    getBrandCitySitemapUrlsFromCombinations,
    BrandCitySitemapItem,
} from '../src/lib/brand-city-seo';

import { CITY_BRAND_PAGE_CITIES } from '../src/lib/city-seo';

let totalTests = 0;
let passedTests = 0;

function assert(condition: boolean, message: string) {
    totalTests++;
    if (condition) {
        passedTests++;
        console.log(`  ✅ PASS: ${message}`);
    } else {
        console.error(`  ❌ FAIL: ${message}`);
    }
}

function runTests() {
    console.log('=============================================================');
    console.log('🧪 SEO GROWTH PHASE 3C.2 — BRAND-CITY LINKS & DYNAMIC SITEMAP');
    console.log('=============================================================\n');

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 1: CENTRALIZED THRESHOLD & POLICY INVARIANTS
    // ────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Centralized Threshold & Policy Invariants ---');

    assert(BRAND_CITY_INDEX_MIN_LISTINGS === 3, 'BRAND_CITY_INDEX_MIN_LISTINGS is 3');
    assert(!isBrandCityInventoryQualified(0), '0 listings -> not inventory qualified');
    assert(!isBrandCityInventoryQualified(1), '1 listing -> not inventory qualified');
    assert(!isBrandCityInventoryQualified(2), '2 listings -> not inventory qualified');
    assert(isBrandCityInventoryQualified(3), '3 listings -> inventory qualified');
    assert(isBrandCityInventoryQualified(5), '5 listings -> inventory qualified');

    // Edge cases
    assert(!isBrandCityInventoryQualified(-1), '-1 listing -> false');
    assert(!isBrandCityInventoryQualified(NaN), 'NaN listings -> false');
    assert(!isBrandCityInventoryQualified(null), 'null listings -> false');
    assert(!isBrandCityInventoryQualified(undefined), 'undefined listings -> false');

    // Sitemap eligibility invariant: sitemap eligibility exactly equals indexability
    for (const count of [0, 1, 2, 3, 4, 10, -5]) {
        assert(
            isBrandCitySitemapEligible(count) === isBrandCityIndexable(count),
            `Invariant holds for count=${count}: sitemap eligibility (${isBrandCitySitemapEligible(count)}) === indexability (${isBrandCityIndexable(count)})`
        );
    }

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 2: BRAND & CITY CATALOG VALIDATION
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 2. Brand & City Catalog Validation ---');

    // Brand validation
    assert(validateBrandSlug('dacia') === 'dacia', "validateBrandSlug('dacia') -> 'dacia'");
    assert(validateBrandSlug('DACIA') === 'dacia', "validateBrandSlug('DACIA') (uppercase) -> 'dacia'");
    assert(validateBrandSlug('renault') === 'renault', "validateBrandSlug('renault') -> 'renault'");
    assert(validateBrandSlug('volkswagen') === 'volkswagen', "validateBrandSlug('volkswagen') -> 'volkswagen'");
    assert(validateBrandSlug('porsche') === 'porsche', "validateBrandSlug('porsche') -> 'porsche'");
    assert(validateBrandSlug('invalid-brand-xyz') === null, "validateBrandSlug('invalid-brand-xyz') -> null");
    assert(validateBrandSlug('') === null, "validateBrandSlug('') -> null");
    assert(validateBrandSlug(null) === null, "validateBrandSlug(null) -> null");
    assert(validateBrandSlug(undefined) === null, "validateBrandSlug(undefined) -> null");

    // City validation and canonical alias resolution
    assert(validateCitySlug('casablanca') === 'casablanca', "validateCitySlug('casablanca') -> 'casablanca'");
    assert(validateCitySlug('rabat') === 'rabat', "validateCitySlug('rabat') -> 'rabat'");
    assert(validateCitySlug('sale') === 'sale', "validateCitySlug('sale') -> 'sale'");
    assert(validateCitySlug('salé') === 'sale', "validateCitySlug('salé') (accented alias) -> 'sale'");
    assert(validateCitySlug('fès') === 'fes', "validateCitySlug('fès') (accented alias) -> 'fes'");
    assert(validateCitySlug('tétouan') === 'tetouan', "validateCitySlug('tétouan') -> 'tetouan'");
    assert(validateCitySlug('invalid-city-xyz') === null, "validateCitySlug('invalid-city-xyz') -> null");
    assert(validateCitySlug('') === null, "validateCitySlug('') -> null");
    assert(validateCitySlug(null) === null, "validateCitySlug(null) -> null");

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 3: BRAND LANDING PAGE INTERNAL LINK QUALIFICATION
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 3. Brand Page Internal Link Qualification Logic ---');

    const mockCityCounts = new Map<string, number>([
        ['casablanca', 10], // >= 3 -> qualify
        ['rabat', 3],       // == 3 -> qualify
        ['marrakech', 2],   // < 3 -> DO NOT qualify
        ['agadir', 0],      // 0 -> DO NOT qualify
        ['tanger', 1],      // 1 -> DO NOT qualify
    ]);

    const qualifiedCities = filterQualifyingBrandCities(CITY_BRAND_PAGE_CITIES, mockCityCounts);
    assert(qualifiedCities.includes('casablanca'), "Casablanca (10 listings) qualifies for brand page links");
    assert(qualifiedCities.includes('rabat'), "Rabat (3 listings) qualifies for brand page links");
    assert(!qualifiedCities.includes('marrakech'), "Marrakech (2 listings) strictly excluded (below threshold 3)");
    assert(!qualifiedCities.includes('agadir'), "Agadir (0 listings) strictly excluded");
    assert(!qualifiedCities.includes('tanger'), "Tanger (1 listing) strictly excluded");
    assert(qualifiedCities.length === 2, `Exactly 2 of 5 curated cities qualified (got ${qualifiedCities.length})`);

    // Preserves curated order
    assert(qualifiedCities[0] === 'casablanca', "Curated order preserved: casablanca first");
    assert(qualifiedCities[1] === 'rabat', "Curated order preserved: rabat second");

    // All zero counts -> returns empty array
    const zeroCounts = new Map<string, number>([
        ['casablanca', 0],
        ['rabat', 1],
        ['marrakech', 2],
    ]);
    const zeroQualified = filterQualifyingBrandCities(CITY_BRAND_PAGE_CITIES, zeroCounts);
    assert(zeroQualified.length === 0, "All counts < 3 returns empty array (triggering section suppression)");

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 4: BRAND PAGE ROUTE IMPLEMENTATION & ANTI-N+1 INVARIANTS
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 4. Brand Page Route Implementation Invariants ---');

    const brandPagePath = path.resolve(__dirname, '../src/app/[locale]/cars/brand/[brand]/page.tsx');
    assert(fs.existsSync(brandPagePath), 'Brand page route exists');

    const brandPageContent = fs.readFileSync(brandPagePath, 'utf8');

    // Verify imports
    assert(
        brandPageContent.includes("from '@/lib/brand-city-seo'"),
        "page.tsx imports from '@/lib/brand-city-seo'"
    );
    assert(
        brandPageContent.includes("isBrandCityIndexable"),
        "page.tsx imports isBrandCityIndexable"
    );

    // Verify single batch query with cache
    assert(
        brandPageContent.includes("const getQualifyingBrandCities = cache("),
        "getQualifyingBrandCities is wrapped in React cache() for request deduplication"
    );
    assert(
        brandPageContent.includes("by: ['cityId']"),
        "getQualifyingBrandCities groups by cityId (single batch aggregation)"
    );
    assert(
        brandPageContent.includes("brandSlug: { equals: brandSlug, mode: 'insensitive' }"),
        "getQualifyingBrandCities queries using indexed brandSlug filter"
    );
    assert(
        brandPageContent.includes("status: 'approved'") && brandPageContent.includes("visibility: 'public'"),
        "getQualifyingBrandCities strictly filters approved public listings"
    );

    // Verify no N+1 per-city queries
    assert(
        !brandPageContent.includes("CITY_BRAND_PAGE_CITIES.map(async") &&
        !brandPageContent.includes("for (const city of CITY_BRAND_PAGE_CITIES) {"),
        "Brand page does NOT query database in a loop per city (Zero N+1)"
    );

    // Verify section suppression when qualifyingCities is empty
    assert(
        brandPageContent.includes("qualifyingCities.length > 0 &&"),
        "Brand page conditionally renders city links section ONLY when qualifyingCities.length > 0"
    );

    // Verify URL construction
    assert(
        brandPageContent.includes("href={`/${locale}/cars/brand/${brandData.slug}/city/${citySlug}`}"),
        "Brand page uses canonical locale-prefixed brand-city URL pattern"
    );

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 5: DYNAMIC SITEMAP COMBINATION QUALIFICATION
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 5. Dynamic Sitemap Combination Qualification ---');

    const mockCombinations: BrandCitySitemapItem[] = [
        { brandSlug: 'dacia', citySlug: 'casablanca', count: 15, lastModified: new Date('2026-11-20') },
        { brandSlug: 'dacia', citySlug: 'rabat', count: 3, lastModified: new Date('2026-11-21') },
        { brandSlug: 'dacia', citySlug: 'salé', count: 4, lastModified: new Date('2026-11-22') }, // Alias slug
        { brandSlug: 'renault', citySlug: 'marrakech', count: 2 }, // < 3 -> Exclude
        { brandSlug: 'peugeot', citySlug: 'tanger', count: 0 },   // 0 -> Exclude
        { brandSlug: 'invalid-brand', citySlug: 'casablanca', count: 10 }, // Invalid brand -> Exclude
        { brandSlug: 'dacia', citySlug: 'invalid-city', count: 10 },       // Invalid city -> Exclude
    ];

    const eligibleCombos = filterSitemapEligibleBrandCities(mockCombinations);

    assert(eligibleCombos.some(c => c.brandSlug === 'dacia' && c.citySlug === 'casablanca'), "Dacia in Casablanca (15 listings) is eligible");
    assert(eligibleCombos.some(c => c.brandSlug === 'dacia' && c.citySlug === 'rabat'), "Dacia in Rabat (3 listings) is eligible (boundary)");
    assert(eligibleCombos.some(c => c.brandSlug === 'dacia' && c.citySlug === 'sale'), "Salé alias resolved to canonical 'sale' and is eligible");
    assert(!eligibleCombos.some(c => c.brandSlug === 'renault' && c.citySlug === 'marrakech'), "Renault in Marrakech (2 listings) strictly excluded (< 3)");
    assert(!eligibleCombos.some(c => c.brandSlug === 'peugeot' && c.citySlug === 'tanger'), "Peugeot in Tanger (0 listings) strictly excluded (0)");
    assert(!eligibleCombos.some(c => c.brandSlug === 'invalid-brand'), "Invalid brand strictly excluded");
    assert(!eligibleCombos.some(c => c.citySlug === 'invalid-city'), "Invalid city strictly excluded");
    assert(!eligibleCombos.some(c => c.citySlug === 'salé'), "Accented alias 'salé' is never in canonical eligible combos");
    assert(eligibleCombos.length === 3, `Exactly 3 qualifying combinations selected (got ${eligibleCombos.length})`);

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 6: DYNAMIC SITEMAP URL GENERATION
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 6. Dynamic Sitemap URL Generation ---');

    const sitemapUrls = getBrandCitySitemapUrlsFromCombinations(eligibleCombos, BASE_URL, LOCALES);

    // Each combo must produce exactly 2 URLs (1 for 'ar', 1 for 'fr')
    assert(
        sitemapUrls.length === eligibleCombos.length * 2,
        `Sitemap generated exactly ${eligibleCombos.length * 2} URLs (${eligibleCombos.length} combos × 2 locales)`
    );

    // Verify URL formatting
    assert(sitemapUrls.every(u => u.url.startsWith(`${BASE_URL}/`)), "All sitemap URLs start with BASE_URL");
    assert(sitemapUrls.every(u => u.url.includes('/ar/cars/brand/') || u.url.includes('/fr/cars/brand/')), "All sitemap URLs match /locale/cars/brand/brand/city/city pattern");
    assert(sitemapUrls.every(u => !u.url.includes('salé')), "Zero accented aliases in sitemap URLs");
    assert(sitemapUrls.every(u => !u.url.includes('//cars')), "Zero double slashes in paths");

    // Zero duplicate URLs
    const uniqueUrls = new Set(sitemapUrls.map(u => u.url));
    assert(uniqueUrls.size === sitemapUrls.length, `Zero duplicate URLs in generated sitemap (checked ${sitemapUrls.length} entries)`);

    // Verify SEO attributes
    assert(sitemapUrls.every(u => u.changeFrequency === 'daily'), "changeFrequency is 'daily'");
    assert(sitemapUrls.every(u => u.priority === 0.75), "priority is 0.75");
    assert(sitemapUrls.every(u => u.lastModified instanceof Date), "lastModified is valid Date instance");

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 7: SITEMAP ORCHESTRATION INTEGRATION
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 7. Sitemap Orchestration Integration ---');

    const sitemapUtilsPath = path.resolve(__dirname, '../src/lib/sitemap-utils.ts');
    const sitemapUtilsContent = fs.readFileSync(sitemapUtilsPath, 'utf8');

    assert(
        sitemapUtilsContent.includes("getBrandCityLandingUrls"),
        "sitemap-utils.ts exports getBrandCityLandingUrls"
    );
    assert(
        sitemapUtilsContent.includes("from '@/lib/brand-city-seo'"),
        "sitemap-utils.ts imports from '@/lib/brand-city-seo'"
    );

    const sitemapPath = path.resolve(__dirname, '../src/app/sitemap.ts');
    const sitemapContent = fs.readFileSync(sitemapPath, 'utf8');

    assert(
        sitemapContent.includes("getBrandCityLandingUrls"),
        "sitemap.ts orchestrates getBrandCityLandingUrls"
    );
    assert(
        sitemapContent.includes("Brand-City Landing Pages"),
        "sitemap.ts defines dedicated Brand-City landing pages section"
    );

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 8: PERFORMANCE & QUERY ARCHITECTURE INVARIANTS
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 8. Performance & Query Strategy Invariants ---');

    const brandCitySeoPath = path.resolve(__dirname, '../src/lib/brand-city-seo.ts');
    const brandCitySeoContent = fs.readFileSync(brandCitySeoPath, 'utf8');

    assert(
        brandCitySeoContent.includes("by: ['brandSlug', 'cityId']"),
        "getBrandCitySitemapUrls groups by ['brandSlug', 'cityId'] in a single query"
    );
    assert(
        brandCitySeoContent.includes("status: 'approved'") && brandCitySeoContent.includes("visibility: 'public'"),
        "getBrandCitySitemapUrls strictly filters approved public listings"
    );
    assert(
        brandCitySeoContent.includes("_max: { updatedAt: true }"),
        "getBrandCitySitemapUrls retrieves data-driven max(updatedAt)"
    );
    assert(
        brandCitySeoContent.includes("dbCities = await prisma.city.findMany"),
        "getBrandCitySitemapUrls resolves city IDs in a single batch query"
    );

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 9: REGRESSION SAFETY
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 9. Regression Safety on City, Model & Brand-City Routes ---');

    const citySeoPath = path.resolve(__dirname, '../src/lib/city-seo.ts');
    assert(fs.existsSync(citySeoPath), 'src/lib/city-seo.ts remains intact');

    const modelSeoPath = path.resolve(__dirname, '../src/lib/model-seo.ts');
    assert(fs.existsSync(modelSeoPath), 'src/lib/model-seo.ts remains intact');

    const brandCityRoutePath = path.resolve(__dirname, '../src/app/[locale]/cars/brand/[brand]/city/[city]/page.tsx');
    assert(fs.existsSync(brandCityRoutePath), 'Brand-city route page.tsx remains intact');

    console.log('\n=============================================================');
    console.log(`📊 RESULTS: ${passedTests} / ${totalTests} tests passed`);
    console.log('=============================================================');

    if (passedTests !== totalTests) {
        console.error(`\n❌ TEST SUITE FAILED: ${totalTests - passedTests} failed tests`);
        process.exit(1);
    } else {
        console.log('\n✅ ALL PHASE 3C.2 TESTS PASSED SUCCESSFULLY!');
    }
}

runTests();
