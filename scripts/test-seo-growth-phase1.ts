/**
 * Functional Test Suite for SEO Growth Phase 1: Technical Foundations
 *
 * Verifies:
 * 1. Sitemap / Robots consistency:
 *    - Robots explicitly disallows /post and wildcards, /admin/, /dashboard/, /api/
 *    - Sitemap does NOT include /post or any disallowed routes
 *    - All sitemap URLs are canonical (https://www.cayn.ma/...) and not blocked
 *    - Sitemap entries are unique (no duplicates)
 * 2. Budget Landing Pages SEO:
 *    - VALID_BUDGET_RANGES definitions
 *    - parseBudgetRange for all 4 valid ranges and invalid ranges
 *    - Localized titles and descriptions in Arabic and French
 *    - Canonical URL generation
 *    - Hreflang alternates generation (ar-MA, fr-MA, x-default)
 *    - Invalid range handling (fails safely, no canonical, not found)
 *    - Noindex safety when count === 0
 * 3. Hreflang Consistency:
 *    - getAlternateLanguages utility
 *    - Reciprocal ar-MA, fr-MA, x-default targeting
 *    - Verification of all routes in src/app for zero un-suffixed 'ar' or 'fr'
 *    - Rental agencies index metadata verification
 */

require('./register-paths.js');

import fs from 'fs';
import path from 'path';
import robotsFunc from '../src/app/robots';
import sitemapFunc from '../src/app/sitemap';
import {
    VALID_BUDGET_RANGES,
    isValidBudgetRange,
    parseBudgetRange,
    getBudgetTitle,
    getBudgetDescription,
    getBudgetCanonicalUrl,
    getBudgetHreflang
} from '../src/lib/seo/budget-seo';
import { getAlternateLanguages } from '../src/lib/seo-utils';
import { generateMetadata as generateAgenciesMetadata } from '../src/app/[locale]/rent-agencies/page';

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

async function runTests() {
    console.log('====================================================');
    console.log('🧪 RUNNING SEO GROWTH PHASE 1 VERIFICATION SUITE');
    console.log('====================================================\n');

    // ----------------------------------------------------------------------------
    // 1. Sitemap / Robots consistency
    // ----------------------------------------------------------------------------
    console.log('--- 1. Sitemap / Robots Consistency ---');

    const robotsResult = robotsFunc();
    const disallowRules = (Array.isArray(robotsResult.rules)
        ? robotsResult.rules.flatMap(r => r.disallow || [])
        : robotsResult.rules?.disallow || []) as string[];

    assert(disallowRules.includes('/post'), "Robots disallows '/post'");
    assert(disallowRules.includes('/*/post'), "Robots disallows '/*/post'");
    assert(disallowRules.includes('/admin/'), "Robots disallows '/admin/'");
    assert(disallowRules.includes('/*/admin/'), "Robots disallows '/*/admin/'");
    assert(disallowRules.includes('/dashboard/'), "Robots disallows '/dashboard/'");
    assert(disallowRules.includes('/*/dashboard/'), "Robots disallows '/*/dashboard/'");
    assert(disallowRules.includes('/api/'), "Robots disallows '/api/'");

    const sitemapEntries = await sitemapFunc();
    assert(sitemapEntries.length > 0, `Sitemap generated ${sitemapEntries.length} entries`);

    // Verify /post is NOT in sitemap
    const postInSitemap = sitemapEntries.some(e => e.url.includes('/post'));
    assert(!postInSitemap, "Sitemap does NOT include '/post' or any variant");

    // Verify admin, dashboard, api are NOT in sitemap
    const adminInSitemap = sitemapEntries.some(e => e.url.includes('/admin'));
    const dashboardInSitemap = sitemapEntries.some(e => e.url.includes('/dashboard'));
    const apiInSitemap = sitemapEntries.some(e => e.url.includes('/api/'));
    assert(!adminInSitemap, "Sitemap does NOT include '/admin'");
    assert(!dashboardInSitemap, "Sitemap does NOT include '/dashboard'");
    assert(!apiInSitemap, "Sitemap does NOT include '/api/'");

    // Check if any sitemap entry matches robots disallow rules
    function isDisallowedByRobots(urlPath: string, rules: string[]): boolean {
        for (const rule of rules) {
            if (rule.startsWith('/*/')) {
                const sub = rule.slice(2); // e.g. '/post'
                if (urlPath.includes(sub)) return true;
            } else if (rule.endsWith('*')) {
                const prefix = rule.slice(0, -1);
                if (urlPath.startsWith(prefix)) return true;
            } else if (urlPath.startsWith(rule)) {
                return true;
            }
        }
        return false;
    }

    let blockedSitemapCount = 0;
    for (const entry of sitemapEntries) {
        const u = new URL(entry.url);
        if (isDisallowedByRobots(u.pathname, disallowRules)) {
            blockedSitemapCount++;
            console.error(`  Blocked entry found in sitemap: ${entry.url}`);
        }
    }
    assert(blockedSitemapCount === 0, `Zero sitemap URLs are blocked by robots.txt (checked ${sitemapEntries.length} entries)`);

    // Verify all sitemap URLs are canonical and valid https://www.cayn.ma
    const nonCanonicalSitemap = sitemapEntries.filter(e => !e.url.startsWith('https://www.cayn.ma/'));
    assert(nonCanonicalSitemap.length === 0, "All sitemap URLs start with https://www.cayn.ma/");

    // Verify no duplicate URLs exist
    const urlSet = new Set<string>();
    let duplicateCount = 0;
    for (const entry of sitemapEntries) {
        if (urlSet.has(entry.url)) {
            duplicateCount++;
        }
        urlSet.add(entry.url);
    }
    assert(duplicateCount === 0, `Sitemap contains zero duplicate URLs (checked ${sitemapEntries.length} entries)`);

    // ----------------------------------------------------------------------------
    // 2. Budget Landing Pages SEO
    // ----------------------------------------------------------------------------
    console.log('\n--- 2. Budget Landing Pages SEO ---');

    assert(VALID_BUDGET_RANGES.length === 4, 'VALID_BUDGET_RANGES has exactly 4 ranges');
    assert(isValidBudgetRange('under-50000'), "isValidBudgetRange('under-50000') is true");
    assert(isValidBudgetRange('50000-100000'), "isValidBudgetRange('50000-100000') is true");
    assert(isValidBudgetRange('100000-200000'), "isValidBudgetRange('100000-200000') is true");
    assert(isValidBudgetRange('over-200000'), "isValidBudgetRange('over-200000') is true");
    assert(!isValidBudgetRange('invalid-budget'), "isValidBudgetRange('invalid-budget') is false");
    assert(!isValidBudgetRange(''), "isValidBudgetRange('') is false");

    // Range parsing
    assert(JSON.stringify(parseBudgetRange('under-50000')) === JSON.stringify({ lt: 50000 }), "parseBudgetRange('under-50000') -> { lt: 50000 }");
    assert(JSON.stringify(parseBudgetRange('50000-100000')) === JSON.stringify({ gte: 50000, lte: 100000 }), "parseBudgetRange('50000-100000') -> { gte: 50000, lte: 100000 }");
    assert(JSON.stringify(parseBudgetRange('100000-200000')) === JSON.stringify({ gte: 100000, lte: 200000 }), "parseBudgetRange('100000-200000') -> { gte: 100000, lte: 200000 }");
    assert(JSON.stringify(parseBudgetRange('over-200000')) === JSON.stringify({ gt: 200000 }), "parseBudgetRange('over-200000') -> { gt: 200000 }");
    assert(parseBudgetRange('invalid-range') === null, "parseBudgetRange('invalid-range') -> null");
    assert(parseBudgetRange('under-10000') === null, "parseBudgetRange('under-10000') -> null");

    // Localized Titles
    const arTitleUnder50k = getBudgetTitle('under-50000', 'ar');
    const frTitleUnder50k = getBudgetTitle('under-50000', 'fr');
    assert(arTitleUnder50k.includes('50,000 درهم') && arTitleUnder50k.includes('Cayn.ma'), `AR title for under-50k correct: "${arTitleUnder50k}"`);
    assert(frTitleUnder50k.includes('50 000 DH') && frTitleUnder50k.includes('Cayn.ma'), `FR title for under-50k correct: "${frTitleUnder50k}"`);

    const arTitle50to100k = getBudgetTitle('50000-100000', 'ar');
    const frTitle50to100k = getBudgetTitle('50000-100000', 'fr');
    assert(arTitle50to100k.includes('50,000') && arTitle50to100k.includes('100,000'), `AR title for 50-100k correct: "${arTitle50to100k}"`);
    assert(frTitle50to100k.includes('50 000') && frTitle50to100k.includes('100 000'), `FR title for 50-100k correct: "${frTitle50to100k}"`);

    const arTitle100to200k = getBudgetTitle('100000-200000', 'ar');
    const frTitle100to200k = getBudgetTitle('100000-200000', 'fr');
    assert(arTitle100to200k.includes('100,000') && arTitle100to200k.includes('200,000'), `AR title for 100-200k correct: "${arTitle100to200k}"`);
    assert(frTitle100to200k.includes('100 000') && frTitle100to200k.includes('200 000'), `FR title for 100-200k correct: "${frTitle100to200k}"`);

    const arTitleOver200k = getBudgetTitle('over-200000', 'ar');
    const frTitleOver200k = getBudgetTitle('over-200000', 'fr');
    assert(arTitleOver200k.includes('200,000 درهم') && arTitleOver200k.includes('فاخرة'), `AR title for over-200k correct: "${arTitleOver200k}"`);
    assert(frTitleOver200k.includes('200 000 DH') && frTitleOver200k.includes('haut de gamme'), `FR title for over-200k correct: "${frTitleOver200k}"`);

    // Descriptions
    const arDesc = getBudgetDescription('under-50000', 'ar');
    const frDesc = getBudgetDescription('under-50000', 'fr');
    assert(arDesc.length > 20 && arDesc.includes('50,000'), 'AR description provides rich localized text');
    assert(frDesc.length > 20 && frDesc.includes('50 000'), 'FR description provides rich localized text');

    // Canonical & Hreflang URLs
    const canonFr = getBudgetCanonicalUrl('under-50000', 'fr');
    const canonAr = getBudgetCanonicalUrl('under-50000', 'ar');
    assert(canonFr === 'https://www.cayn.ma/fr/cars/budget/under-50000', 'FR canonical URL is exact');
    assert(canonAr === 'https://www.cayn.ma/ar/cars/budget/under-50000', 'AR canonical URL is exact');

    const budgetHreflang = getBudgetHreflang('under-50000');
    assert(budgetHreflang['ar-MA'] === 'https://www.cayn.ma/ar/cars/budget/under-50000', 'Budget ar-MA hreflang correct');
    assert(budgetHreflang['fr-MA'] === 'https://www.cayn.ma/fr/cars/budget/under-50000', 'Budget fr-MA hreflang correct');
    assert(budgetHreflang['x-default'] === 'https://www.cayn.ma/ar/cars/budget/under-50000', 'Budget x-default hreflang correct');

    // Simulate page metadata function behavior
    function simulateBudgetMetadata(range: string, locale: string, listingCount: number) {
        if (!isValidBudgetRange(range)) return {};
        const hasListings = listingCount > 0;
        return {
            title: { absolute: getBudgetTitle(range, locale) },
            description: getBudgetDescription(range, locale).substring(0, 160),
            robots: hasListings ? undefined : { index: false, follow: true },
            alternates: {
                canonical: getBudgetCanonicalUrl(range, locale),
                languages: getBudgetHreflang(range),
            }
        };
    }

    const invalidRangeMeta = simulateBudgetMetadata('fake-range', 'fr', 5);
    assert(Object.keys(invalidRangeMeta).length === 0, 'Invalid range produces empty metadata (safe 404, no canonical)');

    const emptyBudgetMeta = simulateBudgetMetadata('under-50000', 'fr', 0);
    assert(emptyBudgetMeta.robots?.index === false, 'Empty budget page has robots.index: false');
    assert(emptyBudgetMeta.robots?.follow === true, 'Empty budget page has robots.follow: true');
    assert(emptyBudgetMeta.alternates?.canonical === 'https://www.cayn.ma/fr/cars/budget/under-50000', 'Empty budget page preserves canonical');

    const populatedBudgetMeta = simulateBudgetMetadata('under-50000', 'fr', 10);
    assert(populatedBudgetMeta.robots === undefined, 'Populated budget page is indexable (robots undefined)');
    assert(populatedBudgetMeta.alternates?.canonical === 'https://www.cayn.ma/fr/cars/budget/under-50000', 'Populated budget page has canonical');

    // Verify budget page file structure and cache usage
    const budgetPagePath = path.resolve('src/app/[locale]/cars/budget/[range]/page.tsx');
    const budgetPageContent = fs.readFileSync(budgetPagePath, 'utf8');
    assert(budgetPageContent.includes("import { cache } from 'react'"), 'Budget page imports React cache for request deduplication');
    assert(budgetPageContent.includes('const getBudgetListings = cache('), 'getBudgetListings is wrapped in React cache()');
    assert(budgetPageContent.includes('robots: hasListings ? undefined : { index: false, follow: true }'), 'Budget page applies noindex, follow when empty');

    // ----------------------------------------------------------------------------
    // 3. Hreflang Consistency
    // ----------------------------------------------------------------------------
    console.log('\n--- 3. Hreflang Consistency ---');

    // Test getAlternateLanguages utility
    const altLangsHome = getAlternateLanguages('');
    assert(altLangsHome['ar-MA'] === 'https://www.cayn.ma/ar', "getAlternateLanguages('') ar-MA -> /ar");
    assert(altLangsHome['fr-MA'] === 'https://www.cayn.ma/fr', "getAlternateLanguages('') fr-MA -> /fr");
    assert(altLangsHome['x-default'] === 'https://www.cayn.ma/ar', "getAlternateLanguages('') x-default -> /ar");

    const altLangsCars = getAlternateLanguages('/cars');
    assert(altLangsCars['ar-MA'] === 'https://www.cayn.ma/ar/cars', "getAlternateLanguages('/cars') ar-MA -> /ar/cars");
    assert(altLangsCars['fr-MA'] === 'https://www.cayn.ma/fr/cars', "getAlternateLanguages('/cars') fr-MA -> /fr/cars");
    assert(altLangsCars['x-default'] === 'https://www.cayn.ma/ar/cars', "getAlternateLanguages('/cars') x-default -> /ar/cars");

    // Homepage file content check for hreflang
    const homePagePath = path.resolve('src/app/[locale]/page.tsx');
    const homePageContent = fs.readFileSync(homePagePath, 'utf8');
    assert(homePageContent.includes("'ar-MA': 'https://www.cayn.ma/ar'"), "Homepage metadata defines 'ar-MA'");
    assert(homePageContent.includes("'fr-MA': 'https://www.cayn.ma/fr'"), "Homepage metadata defines 'fr-MA'");
    assert(homePageContent.includes("'x-default': 'https://www.cayn.ma/ar'"), "Homepage metadata defines 'x-default'");
    assert(!homePageContent.includes("'ar': 'https://www.cayn.ma/ar'"), "Homepage metadata does NOT contain un-suffixed 'ar'");
    assert(!homePageContent.includes("'fr': 'https://www.cayn.ma/fr'"), "Homepage metadata does NOT contain un-suffixed 'fr'");

    // Rent Agencies Index metadata
    const rentAgenciesMetaAr = await generateAgenciesMetadata({ params: { locale: 'ar' } });
    const rentAgenciesMetaFr = await generateAgenciesMetadata({ params: { locale: 'fr' } });
    assert(rentAgenciesMetaAr.alternates?.canonical === 'https://www.cayn.ma/ar/rent-agencies', 'Rent agencies AR canonical correct');
    assert(rentAgenciesMetaFr.alternates?.canonical === 'https://www.cayn.ma/fr/rent-agencies', 'Rent agencies FR canonical correct');
    assert(rentAgenciesMetaAr.alternates?.languages?.['ar-MA'] === 'https://www.cayn.ma/ar/rent-agencies', 'Rent agencies AR uses ar-MA');
    assert(rentAgenciesMetaAr.alternates?.languages?.['fr-MA'] === 'https://www.cayn.ma/fr/rent-agencies', 'Rent agencies AR uses fr-MA');
    assert(rentAgenciesMetaFr.alternates?.languages?.['ar-MA'] === 'https://www.cayn.ma/ar/rent-agencies', 'Rent agencies FR uses ar-MA');
    assert(rentAgenciesMetaFr.alternates?.languages?.['fr-MA'] === 'https://www.cayn.ma/fr/rent-agencies', 'Rent agencies FR uses fr-MA');

    // Verify static code across all pages does not have raw 'ar': or 'fr': in languages objects
    const appDir = path.resolve(__dirname, '../src/app');
    function scanFiles(dir: string): string[] {
        let results: string[] = [];
        const list = fs.readdirSync(dir);
        for (const file of list) {
            const filePath = path.join(dir, file);
            const stat = fs.statSync(filePath);
            if (stat && stat.isDirectory()) {
                results = results.concat(scanFiles(filePath));
            } else if (file.endsWith('.tsx') || file.endsWith('.ts')) {
                results.push(filePath);
            }
        }
        return results;
    }

    const allSourceFiles = scanFiles(appDir);
    let rawLangMatches = 0;
    for (const file of allSourceFiles) {
        const content = fs.readFileSync(file, 'utf8');
        const langBlockMatch = content.match(/languages\s*:\s*\{([^}]+)\}/g);
        if (langBlockMatch) {
            for (const block of langBlockMatch) {
                if (block.includes("'ar':") || block.includes('"ar":') || block.match(/\bar\s*:/)) {
                    rawLangMatches++;
                    console.error(`  Found unsuffixed 'ar' in ${file}: ${block}`);
                }
                if (block.includes("'fr':") || block.includes('"fr":') || block.match(/\bfr\s*:/)) {
                    rawLangMatches++;
                    console.error(`  Found unsuffixed 'fr' in ${file}: ${block}`);
                }
            }
        }
    }
    assert(rawLangMatches === 0, `Zero occurrences of un-suffixed 'ar' or 'fr' in languages alternates across all app routes`);

    console.log('\n====================================================');
    console.log(`SUMMARY: ${passedTests}/${totalTests} tests passed`);
    console.log('====================================================\n');

    if (passedTests === totalTests) {
        process.exit(0);
    } else {
        process.exit(1);
    }
}

runTests().catch(err => {
    console.error('Test suite failed with unhandled error:', err);
    process.exit(1);
});
