/**
 * test-seo-growth-phase3d2.ts
 *
 * Phase 3D.2 Targeted Remediation Test Suite
 *
 * Verifies:
 * 1. Listing Detail Breadcrumb Canonicalization (FIND-01)
 * 2. Model Landing Page City Link Qualification (FIND-02)
 * 3. Static Page Canonical and Hreflang Alternates (FIND-03)
 * 4. Integration of /cars/direct in Footer & Sitemap (FIND-04)
 * 5. Search Canonical Resolution (FIND-05)
 * 6. Pagination Metadata Differentiation (FIND-07)
 * 7. Global metadataBase Definition (FIND-08)
 * 8. JSON-LD Canonical Domain Consistency (FIND-10, FIND-12, FIND-13)
 */

import * as fs from 'fs';
import * as path from 'path';

let passed = 0;
let failed = 0;

function assert(condition: boolean, description: string) {
    if (condition) {
        console.log(`  ✅ PASS: ${description}`);
        passed++;
    } else {
        console.error(`  ❌ FAIL: ${description}`);
        failed++;
    }
}

const root = path.resolve(__dirname, '..');
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf8');

console.log('=============================================================');
console.log('🧪 SEO GROWTH PHASE 3D.2 — TARGETED REMEDIATION TEST SUITE');
console.log('=============================================================\n');

// --- 1. Task 1: Listing Detail Breadcrumbs (FIND-01) ---
console.log('--- 1. Listing Detail Breadcrumbs (FIND-01) ---');
{
    const listingDetail = read('src/components/listings/ListingDetail.tsx');
    assert(listingDetail.includes("href={`/cars/brand/${brandSlug}`}"), 'Brand breadcrumb points to canonical /cars/brand/[brand]');
    assert(!listingDetail.includes("href={`/cars/${brandSlug}`}"), 'Zero legacy /cars/[brand] links in breadcrumb');
    assert(listingDetail.includes("SUPPORTED_MODEL_SLUGS"), 'Imports SUPPORTED_MODEL_SLUGS to route whitelisted models');
    assert(listingDetail.includes("href={`/cars/city/${citySlug}`}"), 'City link in specs/header points to canonical /cars/city/[city]');
    assert(!listingDetail.includes("href={`/cars/${citySlug}`}"), 'Zero legacy /cars/[city] links in ListingDetail');
    assert(listingDetail.includes("https://www.cayn.ma/${locale}/cars/${id}"), 'Share button URL uses canonical www domain and locale');

    const similarListings = read('src/components/listings/SimilarListings.tsx');
    assert(similarListings.includes("brandSlug ? `/cars/brand/${brandSlug}` : '/cars'"), 'SimilarListings View More links to /cars/brand/[brand] or /cars');
    assert(!similarListings.includes("brandSlug || 'sedan'"), 'Zero legacy sedan fallback links in SimilarListings');
}

// --- 2. Task 2: Model Landing City Links (FIND-02) ---
console.log('\n--- 2. Model Landing City Links (FIND-02) ---');
{
    const modelPage = read('src/app/[locale]/cars/brand/[brand]/[model]/page.tsx');
    assert(modelPage.includes("isBrandCityIndexable"), 'Imports centralized isBrandCityIndexable helper');
    assert(modelPage.includes("getQualifyingBrandCities"), 'Defines getQualifyingBrandCities query');
    assert(modelPage.includes("qualifyingCities.length > 0"), 'City links section conditionally hidden when 0 cities qualify');
    assert(!modelPage.includes("MODEL_PAGE_CITIES.map"), 'Does not map unconditionally over MODEL_PAGE_CITIES in JSX');
    assert(modelPage.includes("qualifyingCities.map"), 'Maps only over qualified cities in JSX');
    assert(modelPage.includes("href={`/${locale}/cars/brand/${brandData.slug}/city/${citySlug}`}"), 'Links to canonical brand-city route');
}

// --- 3. Task 3: Static Page Canonical and Hreflang (FIND-03) ---
console.log('\n--- 3. Static Page Canonical and Hreflang (FIND-03) ---');
{
    const staticPages = ['about', 'contact', 'privacy', 'terms'];
    for (const p of staticPages) {
        const content = read(`src/app/[locale]/${p}/page.tsx`);
        assert(content.includes(`canonical: canonicalUrl`), `${p} page defines canonicalUrl in alternates`);
        assert(content.includes(`https://www.cayn.ma/\${locale}/${p}`), `${p} page builds canonical with www and locale`);
        assert(content.includes(`https://www.cayn.ma/ar/${p}`), `${p} page defines ar-MA alternate`);
        assert(content.includes(`https://www.cayn.ma/fr/${p}`), `${p} page defines fr-MA alternate`);
        assert(content.includes(`'x-default': 'https://www.cayn.ma/ar/${p}'`), `${p} page defines x-default alternate`);
    }

    const directPage = read('src/app/[locale]/cars/direct/page.tsx');
    assert(directPage.includes("canonical: canonicalUrl"), 'direct page defines canonicalUrl in alternates');
    assert(directPage.includes("https://www.cayn.ma/${locale}/cars/direct"), 'direct page builds canonical with www and locale');
    assert(directPage.includes("https://www.cayn.ma/ar/cars/direct"), 'direct page defines ar-MA alternate');
    assert(directPage.includes("https://www.cayn.ma/fr/cars/direct"), 'direct page defines fr-MA alternate');
    assert(directPage.includes("'x-default': 'https://www.cayn.ma/ar/cars/direct'"), 'direct page defines x-default alternate');
    assert(directPage.includes("openGraph:"), 'direct page provides OpenGraph metadata');
}

// --- 4. Task 4: Integrate /cars/direct (FIND-04) ---
console.log('\n--- 4. Integrate /cars/direct (FIND-04) ---');
{
    const footer = read('src/components/layout/Footer.tsx');
    assert(footer.includes('href="/cars/direct"'), 'Footer links to /cars/direct under categories');

    const sitemap = read('src/app/sitemap.ts');
    assert(sitemap.includes('url: `${BASE_URL}/${locale}/cars/direct`'), 'sitemap.ts registers /cars/direct for all locales');
    assert(sitemap.includes('priority: 0.85'), 'sitemap.ts sets landing priority for /cars/direct');
}

// --- 5. Task 5: Search Canonical (Confirmed Risk) ---
console.log('\n--- 5. Search Canonical (Confirmed Risk) ---');
{
    const searchPage = read('src/app/[locale]/search/page.tsx');
    assert(searchPage.includes("index: false") && searchPage.includes("follow: true"), 'Search page preserves noindex, follow directive');
    assert(searchPage.includes("canonical: `https://www.cayn.ma/${locale}/search`"), 'Search page canonical is self-referencing to eliminate cross-URL conflict');
    assert(!searchPage.includes("canonical: `https://www.cayn.ma/${locale}/cars`"), 'Search page no longer points cross-URL canonical to /cars');
}

// --- 6. Task 6: Pagination Metadata ---
console.log('\n--- 6. Pagination Metadata ---');
{
    const carsPage = read('src/app/[locale]/cars/page.tsx');
    assert(carsPage.includes("const title = page > 1"), 'Cars page checks page > 1 for title generation');
    assert(carsPage.includes("صفحة ${page}"), 'Cars page appends page number in Arabic');
    assert(carsPage.includes("Page ${page}"), 'Cars page appends page number in French');
    assert(carsPage.includes("baseTitle"), 'Cars page preserves base title for page 1');
}

// --- 7. Task 7: Global Metadata Base ---
console.log('\n--- 7. Global Metadata Base ---');
{
    const rootLayout = read('src/app/layout.tsx');
    assert(rootLayout.includes("metadataBase: new URL('https://www.cayn.ma')"), 'Root app/layout.tsx defines metadataBase');

    const localeLayout = read('src/app/[locale]/layout.tsx');
    assert(localeLayout.includes("metadataBase: new URL('https://www.cayn.ma')"), 'Locale app/[locale]/layout.tsx defines metadataBase');
    assert(localeLayout.includes("Classifieds in Morocco"), 'Fixed spelling typo in English fallback description');
}

// --- 8. Task 8: JSON-LD Domain Consistency ---
console.log('\n--- 8. JSON-LD Domain Consistency ---');
{
    const homePage = read('src/app/[locale]/page.tsx');
    assert(homePage.includes('"url": "https://www.cayn.ma"'), 'Homepage WebSite schema uses www.cayn.ma');
    assert(homePage.includes('https://www.cayn.ma/${locale}/cars?q='), 'Homepage SearchAction target uses www.cayn.ma');
    assert(homePage.includes('"logo": "https://www.cayn.ma/logo.png"'), 'Homepage Organization logo uses www.cayn.ma');

    const carsPage = read('src/app/[locale]/cars/page.tsx');
    assert(carsPage.includes('item: `https://www.cayn.ma${crumb.href}`'), 'Cars page breadcrumb schema uses www.cayn.ma');

    const brandPage = read('src/app/[locale]/cars/brand/[brand]/page.tsx');
    assert(brandPage.includes("crumb.href === '/' ? '' : crumb.href"), 'Brand page breadcrumb schema cleans trailing slash on root item');

    const modelPage = read('src/app/[locale]/cars/brand/[brand]/[model]/page.tsx');
    assert(modelPage.includes("crumb.href === '/' ? '' : crumb.href"), 'Model page breadcrumb schema cleans trailing slash on root item');

    const brandCityPage = read('src/app/[locale]/cars/brand/[brand]/city/[city]/page.tsx');
    assert(brandCityPage.includes("crumb.href === '/' ? '' : crumb.href"), 'Brand-City page breadcrumb schema cleans trailing slash on root item');
}

console.log('\n=============================================================');
console.log(`📊 RESULTS: ${passed} / ${passed + failed} tests passed`);
console.log('=============================================================');

if (failed > 0) {
    console.error(`\n❌ ${failed} tests failed!`);
    process.exit(1);
} else {
    console.log('\n✅ ALL PHASE 3D.2 TESTS PASSED SUCCESSFULLY!');
    process.exit(0);
}
