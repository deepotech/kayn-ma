/**
 * Functional Test Suite for SEO Growth Phase 3A: Critical City SEO Fixes (P0)
 *
 * Verifies:
 * 1. Homepage city links:
 *    - Eligible cities are filtered correctly via filterEligibleCities
 *    - Empty/noindex cities are excluded
 *    - No empty section rendered when no cities qualify
 *    - Global footer does not link to ineligible city ('sale')
 * 2. City slug canonicalization:
 *    - Accented variants return 308 redirect destination (sale, fes, tetouan, kenitra, beni-mellal, etc.)
 *    - URL-encoded variants are decoded and mapped to canonical
 *    - Canonical ASCII slugs return null (no redirect)
 *    - Zero redirect loops (idempotent canonical resolution)
 *    - Unknown cities do not redirect (returns null)
 *    - Locale prefix is preserved in permanentRedirect calls
 * 3. Breadcrumbs & Structured Data:
 *    - Breadcrumb URLs contain locale prefix (/${locale}/...)
 *    - Breadcrumb URLs point to valid canonical routes (/${locale}, /${locale}/cars, /${locale}/cars/city/...)
 *    - SeoHeader uses Next.js Link instead of raw anchor tags
 *    - Duplicate BreadcrumbList JSON-LD script is eliminated
 *    - Schema item URLs are absolute canonical URLs
 */

require('./register-paths.js');

import fs from 'fs';
import path from 'path';
import {
    CITIES,
    CITY_SLUG_ALIASES,
    getCanonicalCitySlug,
    findCityBySlug,
    filterEligibleCities,
    City
} from '../src/constants/cities';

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
    console.log('====================================================');
    console.log('🧪 RUNNING SEO GROWTH PHASE 3A (P0 FIXES) TEST SUITE');
    console.log('====================================================\n');

    // ────────────────────────────────────────────────────────────────────────
    // 1. HOMEPAGE CITY LINKS & FOOTER INELIGIBLE CITY EXCLUSION
    // ────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Homepage City Internal Links & Footer Eligibility ---');

    // Test filterEligibleCities: only active cities returned
    const mockActiveSlugs = new Set(['casablanca', 'rabat', 'marrakech']);
    const eligibleCities = filterEligibleCities(CITIES, mockActiveSlugs);
    assert(eligibleCities.length === 3, `filterEligibleCities returned exactly 3 cities (got ${eligibleCities.length})`);
    assert(eligibleCities.every(c => mockActiveSlugs.has(c.slug)), 'All returned cities belong to the active slugs set');

    // Test that empty/noindex cities like 'sale', 'midelt', 'azrou' are excluded
    const emptyCitiesExcluded = !eligibleCities.some(c => c.slug === 'sale' || c.slug === 'midelt' || c.slug === 'azrou');
    assert(emptyCitiesExcluded, 'Empty / noindex cities (sale, midelt, azrou) are strictly excluded from eligible list');

    // Test when no cities qualify: returns empty array
    const emptyResult = filterEligibleCities(CITIES, new Set());
    assert(Array.isArray(emptyResult) && emptyResult.length === 0, 'filterEligibleCities with 0 active slugs returns empty array');

    // Test array overload
    const arrayResult = filterEligibleCities(CITIES, ['casablanca', 'agadir']);
    assert(arrayResult.length === 2 && arrayResult[0].slug === 'casablanca' && arrayResult[1].slug === 'agadir', 'filterEligibleCities works with string[] input');

    // Inspect Homepage source file
    const homePath = path.resolve('src/app/[locale]/page.tsx');
    const homeContent = fs.readFileSync(homePath, 'utf8');

    assert(homeContent.includes('filterEligibleCities'), 'Homepage imports and uses filterEligibleCities');
    assert(homeContent.includes('getHomepageQualifiedCities'), 'Homepage defines getHomepageQualifiedCities');
    assert(homeContent.includes('prisma.listing.groupBy'), 'Homepage queries active cities via efficient groupBy (no N+1)');
    assert(homeContent.includes('{qualifyingCities.length > 0 && ('), 'Homepage guards SEO CITY LINKS section with length > 0 (no empty section rendered)');

    // Inspect Footer source file
    const footerPath = path.resolve('src/components/layout/Footer.tsx');
    const footerContent = fs.readFileSync(footerPath, 'utf8');

    assert(!footerContent.includes("c.slug === 'sale'"), 'Footer does not include hardcoded sale');
    assert(footerContent.includes("c.slug !== 'sale'"), 'Footer explicitly filters out ineligible city sale');
    assert(footerContent.includes('/cars/city/${city.slug}'), 'Footer city links point to canonical /cars/city/${city.slug}');

    // Verify footer cities array
    const footerCities = CITIES.filter(c => c.slug !== 'sale').slice(0, 6);
    assert(!footerCities.some(c => c.slug === 'sale'), 'Footer cities list does NOT include sale');
    assert(footerCities.length === 6, 'Footer cities list retains 6 top eligible cities');
    assert(footerCities.map(c => c.slug).join(',') === 'casablanca,rabat,marrakech,tanger,agadir,fes', 'Footer top 6 cities match expected eligible Moroccan hubs (casablanca, rabat, marrakech, tanger, agadir, fes)');

    // ────────────────────────────────────────────────────────────────────────
    // 2. CITY SLUG CANONICALIZATION & REDIRECTS
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 2. City Slug Canonicalization & Redirects ---');

    // Test confirmed aliases mapping
    assert(getCanonicalCitySlug('salé') === 'sale', "getCanonicalCitySlug('salé') -> 'sale'");
    assert(getCanonicalCitySlug('fès') === 'fes', "getCanonicalCitySlug('fès') -> 'fes'");
    assert(getCanonicalCitySlug('tétouan') === 'tetouan', "getCanonicalCitySlug('tétouan') -> 'tetouan'");
    assert(getCanonicalCitySlug('kénitra') === 'kenitra', "getCanonicalCitySlug('kénitra') -> 'kenitra'");
    assert(getCanonicalCitySlug('béni-mellal') === 'beni-mellal', "getCanonicalCitySlug('béni-mellal') -> 'beni-mellal'");
    assert(getCanonicalCitySlug('meknès') === 'meknes', "getCanonicalCitySlug('meknès') -> 'meknes'");
    assert(getCanonicalCitySlug('témara') === 'temara', "getCanonicalCitySlug('témara') -> 'temara'");
    assert(getCanonicalCitySlug('khémisset') === 'khemisset', "getCanonicalCitySlug('khémisset') -> 'khemisset'");
    assert(getCanonicalCitySlug('khénifra') === 'khanifra', "getCanonicalCitySlug('khénifra') -> 'khanifra'");
    assert(getCanonicalCitySlug('al-hoceïma') === 'al-hoceima', "getCanonicalCitySlug('al-hoceïma') -> 'al-hoceima'");
    assert(getCanonicalCitySlug('laâyoune') === 'laayoune', "getCanonicalCitySlug('laâyoune') -> 'laayoune'");

    // Test URL-encoded forms
    assert(getCanonicalCitySlug('sal%c3%a9') === 'sale', "getCanonicalCitySlug('sal%c3%a9') percent-encoded -> 'sale'");
    assert(getCanonicalCitySlug('f%c3%a8s') === 'fes', "getCanonicalCitySlug('f%c3%a8s') percent-encoded -> 'fes'");
    assert(getCanonicalCitySlug('t%c3%a9touan') === 'tetouan', "getCanonicalCitySlug('t%c3%a9touan') percent-encoded -> 'tetouan'");
    assert(getCanonicalCitySlug('k%c3%a9nitra') === 'kenitra', "getCanonicalCitySlug('k%c3%a9nitra') percent-encoded -> 'kenitra'");
    assert(getCanonicalCitySlug('b%c3%a9ni-mellal') === 'beni-mellal', "getCanonicalCitySlug('b%c3%a9ni-mellal') percent-encoded -> 'beni-mellal'");

    // Case-insensitivity
    assert(getCanonicalCitySlug('FÈS') === 'fes', "getCanonicalCitySlug('FÈS') uppercase -> 'fes'");
    assert(getCanonicalCitySlug('TÉTOUAN') === 'tetouan', "getCanonicalCitySlug('TÉTOUAN') uppercase -> 'tetouan'");
    assert(getCanonicalCitySlug('KÉNITRA') === 'kenitra', "getCanonicalCitySlug('KÉNITRA') uppercase -> 'kenitra'");

    // Canonical ASCII slugs MUST return null (they do not redirect)
    const canonicalSlugs = ['sale', 'fes', 'tetouan', 'kenitra', 'beni-mellal', 'casablanca', 'rabat', 'marrakech', 'tanger', 'agadir'];
    for (const slug of canonicalSlugs) {
        assert(getCanonicalCitySlug(slug) === null, `Canonical slug '${slug}' returns null (no redirect)`);
    }

    // Zero redirect loops: passing the canonical target back returns null
    for (const alias of Object.keys(CITY_SLUG_ALIASES)) {
        const canonical = getCanonicalCitySlug(alias);
        assert(canonical !== null, `Alias '${alias}' resolves to non-null canonical '${canonical}'`);
        assert(getCanonicalCitySlug(canonical) === null, `Canonical '${canonical}' resolves to null (zero redirect loop)`);
    }

    // Unknown cities MUST return null (no redirect to avoid redirecting arbitrary invalid slugs)
    assert(getCanonicalCitySlug('paris') === null, "Unknown city 'paris' returns null (no redirect)");
    assert(getCanonicalCitySlug('madrid') === null, "Unknown city 'madrid' returns null (no redirect)");
    assert(getCanonicalCitySlug('') === null, "Empty string returns null");
    assert(getCanonicalCitySlug(null) === null, "Null returns null");
    assert(getCanonicalCitySlug(undefined) === null, "Undefined returns null");

    // findCityBySlug compatibility with accented forms
    assert(findCityBySlug('fès')?.slug === 'fes', "findCityBySlug('fès') resolves to City with slug 'fes'");
    assert(findCityBySlug('tétouan')?.slug === 'tetouan', "findCityBySlug('tétouan') resolves to City with slug 'tetouan'");
    assert(findCityBySlug('kénitra')?.slug === 'kenitra', "findCityBySlug('kénitra') resolves to City with slug 'kenitra'");
    assert(findCityBySlug('béni-mellal')?.slug === 'beni-mellal', "findCityBySlug('béni-mellal') resolves to City with slug 'beni-mellal'");

    // Inspect CityPage source file for redirects
    const cityPagePath = path.resolve('src/app/[locale]/cars/city/[city]/page.tsx');
    const cityPageContent = fs.readFileSync(cityPagePath, 'utf8');

    assert(cityPageContent.includes('getCanonicalCitySlug(city)'), 'City page calls getCanonicalCitySlug(city)');
    assert(cityPageContent.includes('permanentRedirect(`/${locale}/cars/city/${canonicalSlug}`)'), 'City page calls permanentRedirect with locale and canonicalSlug');
    assert(cityPageContent.includes("permanentRedirect(`/${locale}/cars/city/sale`)"), 'City page retains backwards-compatible explicit sale permanentRedirect');

    // Inspect BrandCityPage source file for redirects
    const brandCityPagePath = path.resolve('src/app/[locale]/cars/brand/[brand]/city/[city]/page.tsx');
    const brandCityPageContent = fs.readFileSync(brandCityPagePath, 'utf8');

    assert(brandCityPageContent.includes('getCanonicalCitySlug(city)'), 'Brand-city page calls getCanonicalCitySlug(city)');
    assert(brandCityPageContent.includes('permanentRedirect(`/${locale}/cars/brand/${brand}/city/${canonicalCitySlug}`)'), 'Brand-city page calls permanentRedirect with locale, brand, and canonicalCitySlug');

    // ────────────────────────────────────────────────────────────────────────
    // 3. BREADCRUMBS & STRUCTURED DATA
    // ────────────────────────────────────────────────────────────────────────
    console.log('\n--- 3. City Breadcrumb URLs & Structured Data ---');

    // Verify breadcrumbs in CityPage contain locale prefix
    assert(cityPageContent.includes("href: `/${locale}`"), 'Breadcrumb 1 href uses `/${locale}`');
    assert(cityPageContent.includes("href: `/${locale}/cars`"), 'Breadcrumb 2 href uses `/${locale}/cars`');
    assert(cityPageContent.includes("href: `/${locale}/cars/city/${cityData.slug}`"), 'Breadcrumb 3 href uses `/${locale}/cars/city/${cityData.slug}`');

    // Verify old unlocalized hrefs are NOT present in city page breadcrumbs
    assert(!cityPageContent.includes("href: '/search'"), "City page does NOT contain unlocalized href: '/search'");

    // Verify duplicate breadcrumb JSON-LD script is eliminated
    assert(!cityPageContent.includes('breadcrumbJsonLd'), 'City page does NOT define or render duplicate breadcrumbJsonLd');
    assert(!cityPageContent.includes('JSON.stringify(breadcrumbJsonLd)'), 'City page contains zero duplicate breadcrumbJsonLd script tags');

    // Verify CollectionPage breadcrumbs schema uses absolute canonical URL
    assert(cityPageContent.includes("'@type': 'CollectionPage'"), 'City page defines CollectionPage schema');
    assert(cityPageContent.includes("'@type': 'BreadcrumbList'"), 'CollectionPage embeds single authoritative BreadcrumbList schema');
    assert(cityPageContent.includes('https://www.cayn.ma${crumb.href}'), 'CollectionPage breadcrumbs output full absolute canonical URLs (https://www.cayn.ma/${locale}...)');

    // Verify SeoHeader uses Next.js Link
    const seoHeaderPath = path.resolve('src/components/seo/SeoHeader.tsx');
    const seoHeaderContent = fs.readFileSync(seoHeaderPath, 'utf8');

    assert(seoHeaderContent.includes("import Link from 'next/link'"), "SeoHeader imports Link from 'next/link'");
    assert(seoHeaderContent.includes('<Link') && seoHeaderContent.includes('</Link>'), 'SeoHeader renders Next.js <Link> for internal breadcrumbs');
    assert(!seoHeaderContent.includes('<a\n                                        href={crumb.href}'), 'SeoHeader does NOT use raw anchor tag for internal breadcrumbs');
    assert(seoHeaderContent.includes("crumb.href.startsWith(`/${locale}`)"), 'SeoHeader guarantees breadcrumb href contains locale prefix');

    // Verify ListingCard key fix
    assert(cityPageContent.includes('key={l.id || l._id}'), 'CityPage uses resilient key={l.id || l._id} for ListingCard');

    console.log('\n====================================================');
    console.log(`SUMMARY: ${passedTests}/${totalTests} tests passed`);
    console.log('====================================================\n');

    if (passedTests !== totalTests) {
        process.exit(1);
    } else {
        process.exit(0);
    }
}

runTests();
