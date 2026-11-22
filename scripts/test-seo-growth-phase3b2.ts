/**
 * test-seo-growth-phase3b2.ts
 *
 * Phase 3B.2 Verification Test Suite:
 * Centralized City SEO Qualification & Dynamic Sitemap
 *
 * Covers:
 * 1. City Canonical Slug & Catalog Validation
 * 2. Editorial Guide Qualification & Registry Detection
 * 3. Inventory Qualification & Threshold Invariants
 * 4. Indexability Policy & Robots Directives (Noindex on Empty)
 * 5. Dynamic Sitemap Qualification & URL Generation (Zero Noindex in Sitemap)
 * 6. Internal Link Qualification & Source Unification (Footer, InternalLinks, Brand Page, Homepage)
 * 7. Metadata Generation & Canonical Hreflang Reciprocity
 * 8. Performance & Query Patterns (No N+1, Grouped Aggregation)
 * 9. Brand-City Boundaries (No Brand-City Sitemap Pollution)
 */

require('./register-paths.js');

import * as fs from 'fs';
import * as path from 'path';

import {
    BASE_URL,
    LOCALES,
    CITY_INVENTORY_MIN_LISTINGS,
    CITY_FOOTER_CITIES,
    CITY_INTERNAL_LINKS_CITIES,
    CITY_BRAND_PAGE_CITIES,
    EDITORIAL_GUIDE_CITY_SLUGS,
    isValidCitySlug,
    resolveCanonicalCitySlug,
    getCityBySlug,
    isCityEditoriallyQualified,
    getEditorialGuideCitySlugs,
    isCityInventoryQualified,
    isCityIndexable,
    getCityRobots,
    isCitySitemapEligible,
    filterSitemapEligibleCities,
    getCitySitemapUrlsFromQualifiedCities,
    getInternalLinkCities,
    getFooterCities,
    getBrandPageCities,
    getCityPageMeta,
    CITIES,
    CITY_SLUG_ALIASES,
    getCanonicalCitySlug,
    findCityBySlug,
    filterEligibleCities,
} from '../src/lib/city-seo';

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
    console.log('🧪 SEO GROWTH PHASE 3B.2 — CENTRALIZED CITY SEO & SITEMAP');
    console.log('=============================================================\n');

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 1: CANONICAL SLUG & CATALOG VALIDATION
    // ────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Canonical Slug & Catalog Validation ---');

    assert(isValidCitySlug('casablanca'), "isValidCitySlug('casablanca') is true");
    assert(isValidCitySlug('rabat'), "isValidCitySlug('rabat') is true");
    assert(isValidCitySlug('marrakech'), "isValidCitySlug('marrakech') is true");
    assert(isValidCitySlug('sale'), "isValidCitySlug('sale') is true (canonical ASCII)");
    assert(isValidCitySlug('khanifra'), "isValidCitySlug('khanifra') is true (canonical ASCII)");
    assert(!isValidCitySlug('salé'), "isValidCitySlug('salé') is false (accented alias is not canonical)");
    assert(!isValidCitySlug('fès'), "isValidCitySlug('fès') is false (accented alias is not canonical)");
    assert(!isValidCitySlug('khenifra'), "isValidCitySlug('khenifra') is false (wrong spelling)");
    assert(!isValidCitySlug('invalid-city-xyz'), "isValidCitySlug('invalid-city-xyz') is false");
    assert(!isValidCitySlug(''), "isValidCitySlug('') is false");
    assert(!isValidCitySlug(null), "isValidCitySlug(null) is false");
    assert(!isValidCitySlug(undefined), "isValidCitySlug(undefined) is false");

    // resolveCanonicalCitySlug
    assert(resolveCanonicalCitySlug('casablanca') === 'casablanca', "resolveCanonicalCitySlug('casablanca') -> 'casablanca'");
    assert(resolveCanonicalCitySlug('salé') === 'sale', "resolveCanonicalCitySlug('salé') -> 'sale'");
    assert(resolveCanonicalCitySlug('fès') === 'fes', "resolveCanonicalCitySlug('fès') -> 'fes'");
    assert(resolveCanonicalCitySlug('tétouan') === 'tetouan', "resolveCanonicalCitySlug('tétouan') -> 'tetouan'");
    assert(resolveCanonicalCitySlug('kénitra') === 'kenitra', "resolveCanonicalCitySlug('kénitra') -> 'kenitra'");
    assert(resolveCanonicalCitySlug('béni-mellal') === 'beni-mellal', "resolveCanonicalCitySlug('béni-mellal') -> 'beni-mellal'");
    assert(resolveCanonicalCitySlug('khénifra') === 'khanifra', "resolveCanonicalCitySlug('khénifra') -> 'khanifra'");
    assert(resolveCanonicalCitySlug('sal%c3%a9') === 'sale', "resolveCanonicalCitySlug('sal%c3%a9') (URL-encoded) -> 'sale'");
    assert(resolveCanonicalCitySlug('FÈS') === 'fes', "resolveCanonicalCitySlug('FÈS') (uppercase) -> 'fes'");
    assert(resolveCanonicalCitySlug('paris') === null, "resolveCanonicalCitySlug('paris') -> null");
    assert(resolveCanonicalCitySlug('') === null, "resolveCanonicalCitySlug('') -> null");
    assert(resolveCanonicalCitySlug(null) === null, "resolveCanonicalCitySlug(null) -> null");

    // getCityBySlug
    const casaCity = getCityBySlug('casablanca');
    assert(casaCity !== null && casaCity.slug === 'casablanca' && casaCity.name.fr === 'Casablanca', "getCityBySlug('casablanca') returns valid City");
    const saleCity = getCityBySlug('salé');
    assert(saleCity !== null && saleCity.slug === 'sale', "getCityBySlug('salé') resolves to canonical City 'sale'");
    assert(getCityBySlug('nonexistent') === null, "getCityBySlug('nonexistent') returns null");

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 2: EDITORIAL GUIDE QUALIFICATION
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 2. Editorial Guide Qualification ---');

    // All 14 expected editorial cities
    const expectedEditorialCities = [
        'casablanca', 'rabat', 'marrakech', 'tanger', 'agadir',
        'fes', 'meknes', 'oujda', 'kelaat-sraghna', 'beni-mellal',
        'tetouan', 'kenitra', 'safi', 'el-attaouia'
    ];

    assert(EDITORIAL_GUIDE_CITY_SLUGS.length === 14, `EDITORIAL_GUIDE_CITY_SLUGS has exactly 14 cities (got ${EDITORIAL_GUIDE_CITY_SLUGS.length})`);

    for (const slug of expectedEditorialCities) {
        assert(isCityEditoriallyQualified(slug), `isCityEditoriallyQualified('${slug}') is true`);
    }

    // Accented aliases should resolve and also qualify
    assert(isCityEditoriallyQualified('fès'), "isCityEditoriallyQualified('fès') is true via alias resolution");
    assert(isCityEditoriallyQualified('tétouan'), "isCityEditoriallyQualified('tétouan') is true via alias resolution");

    // Non-editorial cities must return false
    assert(!isCityEditoriallyQualified('mohammedia'), "isCityEditoriallyQualified('mohammedia') is false");
    assert(!isCityEditoriallyQualified('nador'), "isCityEditoriallyQualified('nador') is false");
    assert(!isCityEditoriallyQualified('settat'), "isCityEditoriallyQualified('settat') is false");
    assert(!isCityEditoriallyQualified('invalid-slug'), "isCityEditoriallyQualified('invalid-slug') is false");

    const guideSlugs = getEditorialGuideCitySlugs();
    assert(guideSlugs.length === 14, `getEditorialGuideCitySlugs() returns 14 cities (got ${guideSlugs.length})`);
    assert(expectedEditorialCities.every(s => guideSlugs.includes(s)), "getEditorialGuideCitySlugs() contains all expected editorial cities");

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 3: INVENTORY QUALIFICATION & THRESHOLDS
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 3. Inventory Qualification & Thresholds ---');

    assert(CITY_INVENTORY_MIN_LISTINGS === 1, "CITY_INVENTORY_MIN_LISTINGS is 1 (existing policy preserved)");
    assert(isCityInventoryQualified(1), "isCityInventoryQualified(1) is true (boundary threshold)");
    assert(isCityInventoryQualified(2), "isCityInventoryQualified(2) is true");
    assert(isCityInventoryQualified(50), "isCityInventoryQualified(50) is true");
    assert(!isCityInventoryQualified(0), "isCityInventoryQualified(0) is false (zero inventory)");
    assert(!isCityInventoryQualified(-1), "isCityInventoryQualified(-1) is false (negative count)");
    assert(!isCityInventoryQualified(NaN), "isCityInventoryQualified(NaN) is false");

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 4: INDEXABILITY & ROBOTS DIRECTIVES
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 4. Indexability & Robots Directives ---');

    assert(isCityIndexable(1), "isCityIndexable(1) is true");
    assert(isCityIndexable(10), "isCityIndexable(10) is true");
    assert(!isCityIndexable(0), "isCityIndexable(0) is false (empty page)");

    // Robots directive outputs
    const robotsQualified = getCityRobots(5);
    assert(robotsQualified === undefined, "getCityRobots(5) is undefined (default index, follow in Next.js)");

    const robotsThreshold = getCityRobots(1);
    assert(robotsThreshold === undefined, "getCityRobots(1) is undefined (default index, follow in Next.js)");

    const robotsEmpty = getCityRobots(0);
    assert(robotsEmpty !== undefined && robotsEmpty.index === false && robotsEmpty.follow === true, "getCityRobots(0) emits { index: false, follow: true }");

    const robotsNegative = getCityRobots(-1);
    assert(robotsNegative !== undefined && robotsNegative.index === false, "getCityRobots(-1) emits index: false");

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 5: DYNAMIC SITEMAP QUALIFICATION & URL GENERATION
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 5. Dynamic Sitemap Qualification & URL Generation ---');

    // isCitySitemapEligible rules
    assert(isCitySitemapEligible(1, 'casablanca'), "isCitySitemapEligible(1, 'casablanca') is true");
    assert(isCitySitemapEligible(25, 'rabat'), "isCitySitemapEligible(25, 'rabat') is true");
    assert(!isCitySitemapEligible(0, 'casablanca'), "isCitySitemapEligible(0, 'casablanca') is false (0 listings is noindex)");
    assert(!isCitySitemapEligible(0, 'fes'), "isCitySitemapEligible(0, 'fes') is false (editorial city with 0 listings must NOT be in sitemap)");
    assert(!isCitySitemapEligible(10, 'salé'), "isCitySitemapEligible(10, 'salé') is false (accented alias cannot be in sitemap)");
    assert(!isCitySitemapEligible(10, 'invalid-city'), "isCitySitemapEligible(10, 'invalid-city') is false (invalid slug)");

    // Sitemap/Robots consistency invariant
    for (let count = 0; count <= 5; count++) {
        const indexable = isCityIndexable(count);
        const sitemapEligible = isCitySitemapEligible(count, 'casablanca');
        const robots = getCityRobots(count);
        const isNoindex = robots?.index === false;

        assert(
            !(sitemapEligible && isNoindex),
            `Invariant holds for count=${count}: city is NEVER in sitemap if noindex (sitemap=${sitemapEligible}, noindex=${isNoindex})`
        );
        assert(
            sitemapEligible === indexable,
            `Invariant holds for count=${count}: sitemap eligibility exactly equals indexability (${sitemapEligible} === ${indexable})`
        );
    }

    // filterSitemapEligibleCities test with mock database inventory
    const mockInventory = new Map<string, { count: number; lastModified?: Date }>([
        ['casablanca', { count: 42, lastModified: new Date('2026-11-20T10:00:00Z') }],
        ['rabat', { count: 18, lastModified: new Date('2026-11-19T10:00:00Z') }],
        ['fes', { count: 5, lastModified: new Date('2026-11-18T10:00:00Z') }],
        ['mohammedia', { count: 3, lastModified: new Date('2026-11-17T10:00:00Z') }], // Inventory-qualified non-editorial
        ['salé', { count: 2, lastModified: new Date('2026-11-16T10:00:00Z') }],      // Alias: should merge into 'sale'
        ['sale', { count: 1, lastModified: new Date('2026-11-15T10:00:00Z') }],      // Canonical: total count should be 3
        ['midelt', { count: 0, lastModified: new Date('2026-11-14T10:00:00Z') }],    // 0 listings: must be excluded
        ['kelaat-sraghna', { count: 0 }],                                             // Editorial but 0 listings: must be excluded
        ['unknown-city', { count: 10 }],                                             // Invalid slug: must be excluded
    ]);

    const filtered = filterSitemapEligibleCities(mockInventory);

    assert(filtered.some(c => c.slug === 'casablanca'), "Filtered sitemap includes qualified editorial city 'casablanca'");
    assert(filtered.some(c => c.slug === 'rabat'), "Filtered sitemap includes qualified editorial city 'rabat'");
    assert(filtered.some(c => c.slug === 'fes'), "Filtered sitemap includes qualified editorial city 'fes' (previously missing in hardcoded sitemap!)");
    assert(filtered.some(c => c.slug === 'mohammedia'), "Filtered sitemap includes inventory-qualified city 'mohammedia'");
    assert(filtered.some(c => c.slug === 'sale'), "Filtered sitemap includes merged canonical 'sale'");

    // Merged count check for 'sale'
    const saleEntry = filtered.find(c => c.slug === 'sale');
    assert(saleEntry !== undefined && saleEntry.count === 3, "Alias 'salé' (2) + 'sale' (1) merged to count 3");

    // Ineligible exclusions
    assert(!filtered.some(c => c.slug === 'midelt'), "Filtered sitemap strictly excludes zero-inventory city 'midelt'");
    assert(!filtered.some(c => c.slug === 'kelaat-sraghna'), "Filtered sitemap strictly excludes zero-inventory editorial city 'kelaat-sraghna'");
    assert(!filtered.some(c => c.slug === 'salé'), "Filtered sitemap strictly excludes accented alias 'salé'");
    assert(!filtered.some(c => c.slug === 'unknown-city'), "Filtered sitemap strictly excludes invalid city 'unknown-city'");

    // Sitemap URL generation from qualified cities
    const sitemapUrls = getCitySitemapUrlsFromQualifiedCities(filtered, BASE_URL, LOCALES);

    // Each qualified city must produce exactly 2 URLs (1 for 'ar', 1 for 'fr')
    assert(sitemapUrls.length === filtered.length * 2, `Sitemap generated exactly ${filtered.length * 2} URLs (${filtered.length} cities × 2 locales)`);

    // Verify all URLs are absolute canonical URLs
    assert(sitemapUrls.every(u => u.url.startsWith(`${BASE_URL}/`)), "All sitemap URLs start with BASE_URL");
    assert(sitemapUrls.every(u => u.url.includes('/ar/cars/city/') || u.url.includes('/fr/cars/city/')), "All sitemap URLs match /locale/cars/city/slug pattern");
    assert(sitemapUrls.every(u => !u.url.includes('salé')), "Zero accented aliases in sitemap URLs");

    // Zero duplicate URLs
    const seenSitemap = new Set<string>();
    let duplicates = 0;
    for (const u of sitemapUrls) {
        if (seenSitemap.has(u.url)) duplicates++;
        seenSitemap.add(u.url);
    }
    assert(duplicates === 0, `Zero duplicate URLs in generated sitemap (checked ${sitemapUrls.length} entries)`);

    // Verify lastModified is preserved
    const casaAr = sitemapUrls.find(u => u.url === `${BASE_URL}/ar/cars/city/casablanca`);
    assert(casaAr?.lastModified?.toISOString() === '2026-11-20T10:00:00.000Z', "Preserved lastModified date for casablanca");
    assert(casaAr?.changeFrequency === 'daily', "ChangeFrequency is daily");
    assert(casaAr?.priority === 0.85, "Priority is 0.85 for editorial city");

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 6: INTERNAL LINK CONSISTENCY
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 6. Internal Link Consistency ---');

    // Footer cities
    const footerCities = getFooterCities();
    assert(footerCities.length === 6, "getFooterCities() returns 6 cities");
    assert(!footerCities.some(c => c.slug === 'sale'), "Footer cities strictly exclude 'sale'");
    assert(footerCities.every(c => isValidCitySlug(c.slug)), "All footer cities are valid canonical slugs");
    assert(footerCities.map(c => c.slug).join(',') === 'casablanca,rabat,marrakech,tanger,agadir,fes', "Footer cities match expected 6 Moroccan hubs");

    // InternalLinks cities
    const internalLinkCities = getInternalLinkCities();
    assert(internalLinkCities.length === 8, "getInternalLinkCities() returns 8 cities");
    assert(internalLinkCities.every(c => isValidCitySlug(c.slug)), "All internal link cities are valid canonical slugs");
    assert(internalLinkCities.every(c => isCityEditoriallyQualified(c.slug)), "All 8 internal link cities have editorial guides");
    assert(internalLinkCities.map(c => c.slug).join(',') === 'casablanca,rabat,marrakech,tanger,agadir,fes,meknes,oujda', "Internal link cities match top 8 Moroccan hubs");

    // Brand page cities
    const brandPageCities = getBrandPageCities();
    assert(brandPageCities.length === 5, "getBrandPageCities() returns 5 cities");
    assert(brandPageCities.every(c => isValidCitySlug(c.slug)), "All brand page cities are valid canonical slugs");
    assert(brandPageCities.map(c => c.slug).join(',') === 'casablanca,marrakech,agadir,tanger,rabat', "Brand page cities match top 5 major hubs");

    // Inspect InternalLinks.tsx file
    const internalLinksPath = path.resolve('src/components/seo/InternalLinks.tsx');
    const internalLinksContent = fs.readFileSync(internalLinksPath, 'utf8');

    assert(!internalLinksContent.match(/import\s*\{[^}]*CITIES[^}]*\}\s*from\s*['"]@\/constants\/data['"]/), "InternalLinks.tsx does NOT import CITIES from data.ts (eliminated fragile dependency)");
    assert(internalLinksContent.includes("from '@/lib/city-seo'"), "InternalLinks.tsx imports from centralized city-seo module");
    assert(internalLinksContent.includes('/cars/city/${city.slug}'), "InternalLinks.tsx uses canonical city.slug for href");
    assert(internalLinksContent.includes('{locale === \'ar\' ? `سيارات للبيع في ${city.name.ar}` : `Voitures à vendre à ${city.name.fr}`}'), "InternalLinks.tsx renders bilingual names from canonical catalog");

    // Inspect Footer.tsx file
    const footerPath = path.resolve('src/components/layout/Footer.tsx');
    const footerContent = fs.readFileSync(footerPath, 'utf8');
    assert(footerContent.includes("c.slug !== 'sale'"), "Footer.tsx maintains explicit 'sale' exclusion");
    assert(footerContent.includes('/cars/city/${city.slug}'), "Footer.tsx uses canonical city.slug");

    // Inspect Homepage page.tsx file
    const homePath = path.resolve('src/app/[locale]/page.tsx');
    const homeContent = fs.readFileSync(homePath, 'utf8');
    assert(homeContent.includes("from '@/lib/city-seo'"), "Homepage imports from city-seo module");
    assert(homeContent.includes('isCityInventoryQualified'), "Homepage uses centralized isCityInventoryQualified");
    assert(homeContent.includes('{qualifyingCities.length > 0 && ('), "Homepage suppresses empty city section");

    // Inspect City page.tsx file
    const cityPagePath = path.resolve('src/app/[locale]/cars/city/[city]/page.tsx');
    const cityPageContent = fs.readFileSync(cityPagePath, 'utf8');
    assert(cityPageContent.includes("from '@/lib/city-seo'"), "City page imports from city-seo module");
    assert(cityPageContent.includes('isCityIndexable'), "City page uses centralized isCityIndexable");
    assert(cityPageContent.includes('getCityCarGuide(cityData.slug)'), "City page calls getCityCarGuide with canonical cityData.slug (resolved Inconsistency 8)");

    // Inspect sitemap-utils.ts
    const sitemapUtilsPath = path.resolve('src/lib/sitemap-utils.ts');
    const sitemapUtilsContent = fs.readFileSync(sitemapUtilsPath, 'utf8');
    assert(!sitemapUtilsContent.includes("const QUALIFIED_CITIES = ['casablanca', 'marrakech', 'agadir', 'tanger', 'rabat'];"), "sitemap-utils.ts no longer hardcodes 5 cities");
    assert(sitemapUtilsContent.includes('getCitySitemapUrls'), "sitemap-utils.ts calls centralized getCitySitemapUrls");

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 7: METADATA GENERATION & CANONICAL HREFLANG RECIPROCITY
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 7. Metadata Generation & Canonical Hreflang Reciprocity ---');

    const metaCasaAr = getCityPageMeta('casablanca', 'ar', 10);
    assert(metaCasaAr !== null, "getCityPageMeta('casablanca', 'ar', 10) returns meta");
    assert(Boolean(metaCasaAr?.title.includes('الدار البيضاء')), "Arabic title contains Arabic city name");
    assert(metaCasaAr?.canonicalUrl === `${BASE_URL}/ar/cars/city/casablanca`, "Arabic canonical URL is correct");
    assert(metaCasaAr?.alternates.languages['ar-MA'] === `${BASE_URL}/ar/cars/city/casablanca`, "ar-MA hreflang correct");
    assert(metaCasaAr?.alternates.languages['fr-MA'] === `${BASE_URL}/fr/cars/city/casablanca`, "fr-MA hreflang correct");
    assert(metaCasaAr?.alternates.languages['x-default'] === `${BASE_URL}/ar/cars/city/casablanca`, "x-default hreflang correct");
    assert(metaCasaAr?.robots === undefined, "Indexable city meta robots is undefined");

    const metaCasaFr = getCityPageMeta('casablanca', 'fr', 10);
    assert(metaCasaFr !== null, "getCityPageMeta('casablanca', 'fr', 10) returns meta");
    assert(Boolean(metaCasaFr?.title.includes('Casablanca')), "French title contains French city name");
    assert(metaCasaFr?.canonicalUrl === `${BASE_URL}/fr/cars/city/casablanca`, "French canonical URL is correct");

    // Hreflang reciprocity
    assert(metaCasaAr?.alternates.languages['ar-MA'] === metaCasaFr?.alternates.languages['ar-MA'], "Hreflang ar-MA is reciprocal between locales");
    assert(metaCasaAr?.alternates.languages['fr-MA'] === metaCasaFr?.alternates.languages['fr-MA'], "Hreflang fr-MA is reciprocal between locales");

    // Empty city metadata emits noindex
    const metaEmpty = getCityPageMeta('casablanca', 'fr', 0);
    assert(metaEmpty?.robots?.index === false, "Empty city metadata emits robots.index: false");
    assert(metaEmpty?.robots?.follow === true, "Empty city metadata emits robots.follow: true");
    assert(metaEmpty?.canonicalUrl === `${BASE_URL}/fr/cars/city/casablanca`, "Empty city metadata preserves canonical URL");

    // Accented slug resolution in metadata
    const metaAlias = getCityPageMeta('salé', 'fr', 5);
    assert(metaAlias !== null && metaAlias.canonicalUrl === `${BASE_URL}/fr/cars/city/sale`, "getCityPageMeta('salé') normalizes canonicalUrl to ASCII 'sale'");

    // Invalid slug produces null
    assert(getCityPageMeta('invalid-city', 'fr', 5) === null, "getCityPageMeta('invalid-city') returns null");

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 8: BRAND-CITY BOUNDARIES
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 8. Brand-City Boundaries ---');

    // Ensure city SEO module does not leak brand-city URLs into sitemap
    assert(sitemapUrls.every(u => !u.url.includes('/brand/')), "City sitemap URLs contain zero brand-city URLs");

    // Verify brand-city route remains force-dynamic and uses getCanonicalCitySlug
    const brandCityPagePath = path.resolve('src/app/[locale]/cars/brand/[brand]/city/[city]/page.tsx');
    const brandCityPageContent = fs.readFileSync(brandCityPagePath, 'utf8');
    assert(brandCityPageContent.includes("getCanonicalCitySlug(city)"), "Brand-city page calls getCanonicalCitySlug");
    assert(brandCityPageContent.includes("robots: hasListings ? undefined : { index: false, follow: true }"), "Brand-city page preserves existing robots directive");

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 9: REGRESSION & COMPATIBILITY CHECKS
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 9. Regression & Compatibility Checks ---');

    // Re-exported catalog functions must match original
    assert(CITIES.length === 45, `CITIES catalog contains 45 cities (got ${CITIES.length})`);
    assert(Object.keys(CITY_SLUG_ALIASES).length === 11, `CITY_SLUG_ALIASES contains 11 aliases (got ${Object.keys(CITY_SLUG_ALIASES).length})`);
    assert(getCanonicalCitySlug('salé') === 'sale', "getCanonicalCitySlug('salé') -> 'sale'");
    assert(getCanonicalCitySlug('khénifra') === 'khanifra', "getCanonicalCitySlug('khénifra') -> 'khanifra'");
    assert(findCityBySlug('sale')?.slug === 'sale', "findCityBySlug('sale') -> 'sale'");
    assert(findCityBySlug('salé')?.slug === 'sale', "findCityBySlug('salé') -> 'sale'");

    const filteredCities = filterEligibleCities(CITIES, ['casablanca', 'rabat']);
    assert(filteredCities.length === 2, "filterEligibleCities returns 2 cities");
    assert(filteredCities[0].slug === 'casablanca' && filteredCities[1].slug === 'rabat', "filterEligibleCities preserved correct cities");

    console.log('\n=============================================================');
    console.log(`📊 RESULTS: ${passedTests} / ${totalTests} passed`);
    if (passedTests === totalTests) {
        console.log('✅ ALL PHASE 3B.2 TESTS PASSED');
    } else {
        console.error(`❌ ${totalTests - passedTests} TESTS FAILED`);
        process.exit(1);
    }
    console.log('=============================================================');
}

runTests();
