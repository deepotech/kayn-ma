require('./register-paths.js');

import fs from 'fs';
import path from 'path';
import { BRANDS } from '../src/constants/data';
import { CITIES } from '../src/constants/cities';
import { getListingAvailability, generateListingJsonLd } from '../src/lib/seo/listing-structured-data';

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

console.log('====================================================');
console.log('🧪 RUNNING SEO P0 REMEDIATION VERIFICATION SUITE');
console.log('====================================================\n');

// ----------------------------------------------------------------------------
// Test 1: SEO-CRIT-02 - Internal Brand Links
// ----------------------------------------------------------------------------
console.log('--- Test 1: SEO-CRIT-02 (Internal Brand Links) ---');
const internalLinksPath = path.resolve('src/components/seo/InternalLinks.tsx');
const internalLinksContent = fs.readFileSync(internalLinksPath, 'utf8');

assert(!internalLinksContent.includes('/search?brand='), 'No links point to /search?brand=');
assert(internalLinksContent.includes('/cars/brand/${brand.id}'), 'Brand links point to canonical /cars/brand/${brand.id}');

// Verify brand page route exists
const brandPageRoute = path.resolve('src/app/[locale]/cars/brand/[brand]/page.tsx');
assert(fs.existsSync(brandPageRoute), 'Canonical route /cars/brand/[brand]/page.tsx exists');

// Verify all top brands have valid non-empty id
const topBrands = BRANDS.slice(0, 8);
const allBrandsHaveValidId = topBrands.every(b => typeof b.id === 'string' && b.id.trim().length > 0);
assert(allBrandsHaveValidId, 'All top 8 brands have valid non-empty string IDs for routing');

// ----------------------------------------------------------------------------
// Test 2: SEO-CRIT-03 - Footer City Links
// ----------------------------------------------------------------------------
console.log('\n--- Test 2: SEO-CRIT-03 (Footer City Links) ---');
const footerPath = path.resolve('src/components/layout/Footer.tsx');
const footerContent = fs.readFileSync(footerPath, 'utf8');

assert(!footerContent.includes('/cars?city='), 'Footer does not contain query-param link /cars?city=');
assert(footerContent.includes('/cars/city/${city.slug}'), 'Footer city links point to canonical /cars/city/${city.slug}');

// Verify city page route exists
const cityPageRoute = path.resolve('src/app/[locale]/cars/city/[city]/page.tsx');
assert(fs.existsSync(cityPageRoute), 'Canonical route /cars/city/[city]/page.tsx exists');

// Verify top footer cities have valid slugs
const footerCities = CITIES.slice(0, 6);
const allCitiesHaveValidSlug = footerCities.every(c => typeof c.slug === 'string' && c.slug.trim().length > 0);
assert(allCitiesHaveValidSlug, 'All footer cities have valid slugs matching canonical routes');

// ----------------------------------------------------------------------------
// Test 3: SEO-CRIT-04 - Deprecated ID Route Protection
// ----------------------------------------------------------------------------
console.log('\n--- Test 3: SEO-CRIT-04 (Deprecated ID Route Protection) ---');
const deprecatedPath = path.resolve('src/app/[locale]/cars/_deprecated_id/page.tsx');
assert(fs.existsSync(deprecatedPath), '_deprecated_id/page.tsx file exists');
const deprecatedContent = fs.readFileSync(deprecatedPath, 'utf8');

assert(deprecatedContent.includes('robots: { index: false, follow: false }'), 'Metadata explicitly defines robots: { index: false, follow: false }');
assert(deprecatedContent.includes('export const metadata'), 'Static metadata export contains noindex robots');
assert(deprecatedContent.includes('...noindex'), 'generateMetadata attaches noindex directive to dynamic metadata');

// ----------------------------------------------------------------------------
// Test 4: SEO-HIGH-10 - Structured Data Availability Logic
// ----------------------------------------------------------------------------
console.log('\n--- Test 4: SEO-HIGH-10 (Listing Availability Mapping) ---');
const listingDetailPath = path.resolve('src/components/listings/ListingDetail.tsx');
const listingDetailContent = fs.readFileSync(listingDetailPath, 'utf8');
const parentSlugPath = path.resolve('src/app/[locale]/cars/[...slug]/page.tsx');
const parentSlugContent = fs.readFileSync(parentSlugPath, 'utf8');

assert(!parentSlugContent.includes('<JsonLd data={productJsonLd} />'), 'Parent route does not emit duplicate productJsonLd');
assert(listingDetailContent.includes('generateListingJsonLd'), 'ListingDetail uses centralized authoritative structured data generator');

// Functional testing of real availability logic from src/lib/seo/listing-structured-data.ts
assert(getListingAvailability('approved', 'public') === 'https://schema.org/InStock', 'Approved public listing -> InStock');
assert(getListingAvailability('active', 'public') === 'https://schema.org/InStock', 'Active public listing -> InStock');
assert(getListingAvailability('approved', 'hidden') === null, 'Approved but hidden listing -> null (no public structured data)');
assert(getListingAvailability('paused', 'public') === 'https://schema.org/OutOfStock', 'Paused single-unit vehicle -> OutOfStock (never LimitedAvailability)');
assert(getListingAvailability('sold', 'public') === 'https://schema.org/SoldOut', 'Sold listing -> SoldOut');
assert(getListingAvailability('rented', 'public') === 'https://schema.org/OutOfStock', 'Rented vehicle -> OutOfStock');
assert(getListingAvailability('expired', 'public') === 'https://schema.org/Discontinued', 'Expired listing -> Discontinued');
assert(getListingAvailability('pending_review', 'public') === null, 'Pending review listing -> null (no public structured data)');
assert(getListingAvailability('pending', 'public') === null, 'Pending listing -> null (no public structured data)');
assert(getListingAvailability('rejected', 'public') === null, 'Rejected listing -> null (no public structured data)');
assert(getListingAvailability('deleted', 'public') === null, 'Deleted listing -> null (no public structured data)');
assert(getListingAvailability('unknown_xyz', 'public') === null, 'Unknown status fails safely -> null');

console.log('\n====================================================');
console.log(`SUMMARY: ${passedTests}/${totalTests} tests passed`);
console.log('====================================================');

if (passedTests !== totalTests) {
    process.exit(1);
} else {
    process.exit(0);
}
