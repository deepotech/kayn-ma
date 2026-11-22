/**
 * test-seo-growth-phase3c.ts
 *
 * Phase 3C.1 Verification Test Suite:
 * Brand-City Minimal SEO Remediation
 *
 * Covers:
 * 1. Centralized Threshold & Constants (BRAND_CITY_INDEX_MIN_LISTINGS = 3)
 * 2. Inventory Qualification Policy (0, 1, 2 -> false; 3+ -> true)
 * 3. Edge Cases & Invalid Input Handling (Negative, NaN, null, undefined)
 * 4. Robots Directives Generation (noindex, follow for <3; undefined for >=3)
 * 5. Route Integration & Policy Usage in page.tsx
 * 6. Single Primary H1 Guarantee & Duplicate H1 Resolution
 * 7. Breadcrumb & Canonical URL Integrity
 * 8. Sitemap Boundary Invariants (No Brand-City Sitemap Pollution)
 * 9. Regression Safety on Existing City & Model SEO Directives
 */

require('./register-paths.js');

import * as fs from 'fs';
import * as path from 'path';

import {
    BRAND_CITY_INDEX_MIN_LISTINGS,
    isBrandCityInventoryQualified,
    isBrandCityIndexable,
    getBrandCityRobots,
} from '../src/lib/brand-city-seo';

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
    console.log('🧪 SEO GROWTH PHASE 3C.1 — BRAND-CITY SEO REMEDIATION');
    console.log('=============================================================\n');

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 1: CONSTANTS & THRESHOLD
    // ────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Constants & Threshold Definition ---');

    assert(BRAND_CITY_INDEX_MIN_LISTINGS === 3, `BRAND_CITY_INDEX_MIN_LISTINGS is exactly 3 (actual: ${BRAND_CITY_INDEX_MIN_LISTINGS})`);
    assert(typeof BRAND_CITY_INDEX_MIN_LISTINGS === 'number', 'BRAND_CITY_INDEX_MIN_LISTINGS is a number');

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 2: INVENTORY QUALIFICATION POLICY (0, 1, 2 vs 3+)
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 2. Inventory Qualification Policy ---');

    assert(!isBrandCityInventoryQualified(0), '0 listings -> not qualified (false)');
    assert(!isBrandCityInventoryQualified(1), '1 listing -> not qualified (false)');
    assert(!isBrandCityInventoryQualified(2), '2 listings -> not qualified (false)');
    assert(isBrandCityInventoryQualified(3), '3 listings -> qualified (true)');
    assert(isBrandCityInventoryQualified(4), '4 listings -> qualified (true)');
    assert(isBrandCityInventoryQualified(5), '5 listings -> qualified (true)');
    assert(isBrandCityInventoryQualified(10), '10 listings -> qualified (true)');
    assert(isBrandCityInventoryQualified(30), '30 listings -> qualified (true)');
    assert(isBrandCityInventoryQualified(100), '100 listings -> qualified (true)');

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 3: EDGE CASES & INVALID INPUTS
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 3. Edge Cases & Type Safety ---');

    assert(!isBrandCityInventoryQualified(-1), '-1 listing -> false');
    assert(!isBrandCityInventoryQualified(-10), '-10 listings -> false');
    assert(!isBrandCityInventoryQualified(NaN), 'NaN listings -> false');
    assert(!isBrandCityInventoryQualified(null), 'null listings -> false');
    assert(!isBrandCityInventoryQualified(undefined), 'undefined listings -> false');
    assert(!isBrandCityInventoryQualified(2.9), '2.9 listings -> false');
    assert(isBrandCityInventoryQualified(3.0), '3.0 listings -> true');
    // @ts-ignore
    assert(!isBrandCityInventoryQualified('3'), 'string "3" -> false');
    // @ts-ignore
    assert(!isBrandCityInventoryQualified({}), 'empty object -> false');

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 4: INDEXABILITY POLICY & ROBOTS DIRECTIVES
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 4. Indexability & Robots Directives ---');

    // isBrandCityIndexable equivalence
    assert(!isBrandCityIndexable(0), 'isBrandCityIndexable(0) is false');
    assert(!isBrandCityIndexable(1), 'isBrandCityIndexable(1) is false');
    assert(!isBrandCityIndexable(2), 'isBrandCityIndexable(2) is false');
    assert(isBrandCityIndexable(3), 'isBrandCityIndexable(3) is true');
    assert(isBrandCityIndexable(4), 'isBrandCityIndexable(4) is true');
    assert(!isBrandCityIndexable(null), 'isBrandCityIndexable(null) is false');
    assert(!isBrandCityIndexable(undefined), 'isBrandCityIndexable(undefined) is false');
    assert(!isBrandCityIndexable(-5), 'isBrandCityIndexable(-5) is false');

    // getBrandCityRobots
    const robots0 = getBrandCityRobots(0);
    assert(robots0?.index === false && robots0?.follow === true, 'getBrandCityRobots(0) returns { index: false, follow: true }');

    const robots1 = getBrandCityRobots(1);
    assert(robots1?.index === false && robots1?.follow === true, 'getBrandCityRobots(1) returns { index: false, follow: true }');

    const robots2 = getBrandCityRobots(2);
    assert(robots2?.index === false && robots2?.follow === true, 'getBrandCityRobots(2) returns { index: false, follow: true }');

    const robots3 = getBrandCityRobots(3);
    assert(robots3 === undefined, 'getBrandCityRobots(3) returns undefined (defaults to index, follow in Next.js)');

    const robots10 = getBrandCityRobots(10);
    assert(robots10 === undefined, 'getBrandCityRobots(10) returns undefined (defaults to index, follow in Next.js)');

    const robotsNeg = getBrandCityRobots(-1);
    assert(robotsNeg?.index === false && robotsNeg?.follow === true, 'getBrandCityRobots(-1) returns { index: false, follow: true }');

    const robotsNull = getBrandCityRobots(null);
    assert(robotsNull?.index === false && robotsNull?.follow === true, 'getBrandCityRobots(null) returns { index: false, follow: true }');

    const robotsUndef = getBrandCityRobots(undefined);
    assert(robotsUndef?.index === false && robotsUndef?.follow === true, 'getBrandCityRobots(undefined) returns { index: false, follow: true }');

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 5: ROUTE INTEGRATION & POLICY USAGE
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 5. Route Integration & Policy Usage in page.tsx ---');

    const pagePath = path.resolve(__dirname, '../src/app/[locale]/cars/brand/[brand]/city/[city]/page.tsx');
    assert(fs.existsSync(pagePath), 'Brand-city page.tsx exists');

    const pageContent = fs.readFileSync(pagePath, 'utf8');

    // Verify import
    assert(
        pageContent.includes("from '@/lib/brand-city-seo'"),
        "page.tsx imports from '@/lib/brand-city-seo'"
    );
    assert(
        pageContent.includes("isBrandCityIndexable"),
        "page.tsx imports isBrandCityIndexable"
    );

    // Verify policy application in metadata
    assert(
        pageContent.includes("const hasListings = isBrandCityIndexable(listings.length);"),
        "page.tsx sets hasListings using isBrandCityIndexable(listings.length)"
    );

    // Verify robots directive formatting preserved (for Phase 3B.2 test backward compatibility)
    assert(
        pageContent.includes("robots: hasListings ? undefined : { index: false, follow: true }"),
        "page.tsx preserves exact robots directive definition"
    );

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 6: HEADING HIERARCHY & DUPLICATE H1 RESOLUTION
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 6. Heading Hierarchy & Duplicate H1 Resolution ---');

    // Verify that page.tsx does NOT render a secondary <h1>
    const h1Matches = pageContent.match(/<h1[\s>]/g) || [];
    assert(
        h1Matches.length === 0,
        `page.tsx body contains 0 direct <h1 elements (actual: ${h1Matches.length}). Primary H1 is rendered by SeoHeader`
    );

    // Verify that the secondary heading is rendered as <h2>
    assert(
        pageContent.includes('<h2 className="text-2xl font-bold text-gray-900 dark:text-white">'),
        'page.tsx secondary heading is rendered as <h2> with original styling and classes'
    );
    assert(
        pageContent.includes('</h2>'),
        'page.tsx contains matching </h2> closing tag'
    );

    // Verify that SeoHeader component is rendered to provide the primary H1
    assert(
        pageContent.includes('<SeoHeader'),
        'page.tsx renders <SeoHeader to provide the primary H1 and breadcrumbs'
    );

    // Verify SeoHeader itself contains an H1
    const seoHeaderPath = path.resolve(__dirname, '../src/components/seo/SeoHeader.tsx');
    const seoHeaderContent = fs.readFileSync(seoHeaderPath, 'utf8');
    const seoHeaderH1Matches = seoHeaderContent.match(/<h1[\s>]/g) || [];
    assert(
        seoHeaderH1Matches.length === 1,
        'SeoHeader component renders exactly one <h1> heading'
    );

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 7: BREADCRUMBS & CANONICAL INTEGRITY
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 7. Breadcrumb & Canonical URL Integrity ---');

    assert(
        pageContent.includes("breadcrumbs = ["),
        'page.tsx defines structured breadcrumbs'
    );
    assert(
        pageContent.includes("href: '/'") && pageContent.includes("href: '/cars'"),
        'page.tsx breadcrumbs include root and cars hub links'
    );
    assert(
        pageContent.includes("href: `/cars/brand/${brandData.slug}`"),
        'page.tsx breadcrumbs include brand parent link'
    );
    assert(
        pageContent.includes("href: `/cars/brand/${brandData.slug}/city/${cityData.slug}`"),
        'page.tsx breadcrumbs include current brand-city link'
    );
    assert(
        pageContent.includes("'ar-MA': `https://www.cayn.ma/ar/cars/brand/${brandData.slug}/city/${cityData.slug}`") &&
        pageContent.includes("'fr-MA': `https://www.cayn.ma/fr/cars/brand/${brandData.slug}/city/${cityData.slug}`") &&
        pageContent.includes("'x-default': `https://www.cayn.ma/ar/cars/brand/${brandData.slug}/city/${cityData.slug}`"),
        'page.tsx configures correct ar-MA, fr-MA, and x-default alternates'
    );

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 8: SITEMAP BOUNDARY INVARIANTS
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 8. Sitemap Boundary Invariants ---');

    const sitemapPath = path.resolve(__dirname, '../src/app/sitemap.ts');
    const sitemapContent = fs.readFileSync(sitemapPath, 'utf8');
    assert(
        !sitemapContent.includes('/cars/brand/') || !sitemapContent.includes('/city/'),
        'sitemap.ts does not generate brand-city combination URLs (deferred to Phase 3C.2)'
    );

    const sitemapUtilsPath = path.resolve(__dirname, '../src/lib/sitemap-utils.ts');
    if (fs.existsSync(sitemapUtilsPath)) {
        const sitemapUtilsContent = fs.readFileSync(sitemapUtilsPath, 'utf8');
        assert(
            !sitemapUtilsContent.includes('getBrandCitySitemapUrls'),
            'sitemap-utils.ts does not include brand-city sitemap generation'
        );
    }

    // ────────────────────────────────────────────────────────────────────────
    // SECTION 9: REGRESSION SAFETY
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 9. Regression Safety on City & Model SEO ---');

    const citySeoPath = path.resolve(__dirname, '../src/lib/city-seo.ts');
    assert(fs.existsSync(citySeoPath), 'src/lib/city-seo.ts remains intact');

    const modelSeoPath = path.resolve(__dirname, '../src/lib/model-seo.ts');
    assert(fs.existsSync(modelSeoPath), 'src/lib/model-seo.ts remains intact');

    console.log('\n=============================================================');
    console.log(`📊 RESULTS: ${passedTests} / ${totalTests} tests passed`);
    console.log('=============================================================');

    if (passedTests !== totalTests) {
        console.error(`\n❌ TEST SUITE FAILED: ${totalTests - passedTests} failed tests`);
        process.exit(1);
    } else {
        console.log('\n✅ ALL PHASE 3C.1 TESTS PASSED SUCCESSFULLY!');
    }
}

runTests();
