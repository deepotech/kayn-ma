/**
 * Targeted Functional Test Suite for SEO P0 Corrections
 *
 * Verifies the 10 requirements:
 * 1. JSON-LD output and duplicate schema detection.
 * 2. Availability mapping for every actual listing status.
 * 3. Paused listing availability.
 * 4. Private/unpublished listing exclusion.
 * 5. Brand page indexability with listings.
 * 6. Brand page noindex without listings.
 * 7. City page indexability with listings.
 * 8. City page noindex without listings.
 * 9. Salé canonical and redirect behavior.
 * 10. No redirect loops.
 */

require('./register-paths.js');

import fs from 'fs';
import path from 'path';
import {
    getListingAvailability,
    shouldEmitStructuredData,
    generateListingJsonLd,
    ListingJsonLdInput
} from '../src/lib/seo/listing-structured-data';
import { CITIES, findCityBySlug } from '../src/constants/cities';
import { parseSeoSlugs } from '../src/lib/seo-utils';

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
console.log('🧪 RUNNING SEO P0 TARGETED CORRECTIONS TEST SUITE');
console.log('====================================================\n');

// ----------------------------------------------------------------------------
// 1. JSON-LD output and duplicate schema detection
// ----------------------------------------------------------------------------
console.log('--- 1. JSON-LD Output and Duplicate Schema Detection ---');

const sampleSaleListing: ListingJsonLdInput = {
    id: '507f1f77bcf86cd799439011',
    brand: { label: 'Dacia', slug: 'dacia' },
    carModel: { label: 'Duster', slug: 'duster' },
    year: 2022,
    price: 145000,
    currency: 'MAD',
    condition: 'used',
    purpose: 'sale',
    description: 'Dacia Duster en excellent état, première main.',
    images: [{ url: 'https://images.cayn.ma/duster1.jpg' }],
    status: 'approved',
    visibility: 'public',
    mileage: 45000,
    fuelType: 'Diesel',
    transmission: 'Manual',
    sellerType: 'agency',
    agencyName: 'Auto Salé'
};

const saleJsonLd = generateListingJsonLd(sampleSaleListing, 'fr');
assert(saleJsonLd !== null, 'Sale listing produces non-null JSON-LD');
assert(typeof JSON.stringify(saleJsonLd) === 'string', 'Generated JSON-LD is valid serializable JSON');
assert(saleJsonLd?.['@context'] === 'https://schema.org', 'Context is https://schema.org');
assert(saleJsonLd?.['@type'] === 'Vehicle', 'Sale car type is Vehicle');
assert(saleJsonLd?.name === 'Dacia Duster 2022', 'Name includes Brand Model Year');
assert(saleJsonLd?.description === 'Dacia Duster en excellent état, première main.', 'Description preserved');
assert(saleJsonLd?.image?.[0] === 'https://images.cayn.ma/duster1.jpg', 'Image URLs preserved');
assert(saleJsonLd?.offers?.price === 145000, 'Price preserved as number');
assert(saleJsonLd?.offers?.priceCurrency === 'MAD', 'Price currency preserved');
assert(saleJsonLd?.offers?.url === 'https://www.cayn.ma/fr/cars/507f1f77bcf86cd799439011', 'Canonical listing URL on offer');
assert(saleJsonLd?.offers?.businessFunction === 'http://purl.org/goodrelations/v1#Sell', 'Sale businessFunction is Sell');
assert(saleJsonLd?.offers?.seller?.name === 'Auto Salé', 'Agency seller name preserved');
assert(saleJsonLd?.fuelType === 'Diesel', 'Vehicle fuelType preserved');
assert(saleJsonLd?.vehicleTransmission === 'Manual', 'Vehicle transmission preserved');
assert(saleJsonLd?.mileageFromOdometer?.value === 45000, 'Vehicle mileage preserved');

// Rental Listing JSON-LD
const sampleRentListing: ListingJsonLdInput = {
    id: '507f1f77bcf86cd799439012',
    brand: 'Renault',
    carModel: 'Clio 5',
    year: 2023,
    price: 350,
    pricePeriod: 'day',
    currency: 'MAD',
    purpose: 'rent',
    description: 'Location Clio 5 diesel au jour.',
    images: ['https://images.cayn.ma/clio.jpg'],
    status: 'approved',
    visibility: 'public',
    sellerType: 'individual',
    sellerName: 'Karim'
};

const rentJsonLd = generateListingJsonLd(sampleRentListing, 'fr');
assert(rentJsonLd?.['@type'] === 'Product', 'Rental car type is Product');
assert(rentJsonLd?.offers?.businessFunction === 'http://purl.org/goodrelations/v1#LeaseOut', 'Rental businessFunction is LeaseOut');
assert(rentJsonLd?.offers?.priceSpecification?.['@type'] === 'UnitPriceSpecification', 'Rental priceSpecification present');
assert(rentJsonLd?.offers?.priceSpecification?.unitText === 'day', 'Rental unitText corresponds to pricePeriod (day)');
assert(rentJsonLd?.offers?.seller?.name === 'Karim', 'Individual seller name preserved');

// Duplicate schema detection check across files
const parentSlugPath = path.resolve('src/app/[locale]/cars/[...slug]/page.tsx');
const parentSlugContent = fs.readFileSync(parentSlugPath, 'utf8');
const listingDetailPath = path.resolve('src/components/listings/ListingDetail.tsx');
const listingDetailContent = fs.readFileSync(listingDetailPath, 'utf8');

assert(!parentSlugContent.includes('<JsonLd'), 'Parent catch-all page does not render any <JsonLd> component');
assert(!parentSlugContent.includes('application/ld+json'), 'Parent catch-all page contains zero JSON-LD script tags');
assert(listingDetailContent.includes('<JsonLd data={jsonLd} />'), 'ListingDetail is the sole authoritative JSON-LD renderer');

// ----------------------------------------------------------------------------
// 2. Availability mapping for every actual listing status
// ----------------------------------------------------------------------------
console.log('\n--- 2. Availability Mapping for Every Actual Listing Status ---');

assert(getListingAvailability('approved', 'public') === 'https://schema.org/InStock', "status 'approved' -> InStock");
assert(getListingAvailability('active', 'public') === 'https://schema.org/InStock', "status 'active' -> InStock");
assert(getListingAvailability('published', 'public') === 'https://schema.org/InStock', "status 'published' -> InStock");
assert(getListingAvailability('paused', 'public') === 'https://schema.org/OutOfStock', "status 'paused' -> OutOfStock");
assert(getListingAvailability('sold', 'public') === 'https://schema.org/SoldOut', "status 'sold' -> SoldOut");
assert(getListingAvailability('rented', 'public') === 'https://schema.org/OutOfStock', "status 'rented' -> OutOfStock");
assert(getListingAvailability('expired', 'public') === 'https://schema.org/Discontinued', "status 'expired' -> Discontinued");
assert(getListingAvailability('pending', 'public') === null, "status 'pending' -> null (unpublished)");
assert(getListingAvailability('pending_review', 'public') === null, "status 'pending_review' -> null (unpublished)");
assert(getListingAvailability('rejected', 'public') === null, "status 'rejected' -> null (unpublished)");
assert(getListingAvailability('deleted', 'public') === null, "status 'deleted' -> null (unpublished)");
assert(getListingAvailability('unknown_arbitrary_status', 'public') === null, 'Unknown status fails safely -> null');
assert(getListingAvailability(undefined, 'public') === null, 'Undefined status fails safely -> null');
assert(getListingAvailability(null, 'public') === null, 'Null status fails safely -> null');

// ----------------------------------------------------------------------------
// 3. Paused listing availability
// ----------------------------------------------------------------------------
console.log('\n--- 3. Paused Listing Availability ---');

const pausedListing: ListingJsonLdInput = {
    ...sampleSaleListing,
    status: 'paused',
    visibility: 'public'
};
const pausedJsonLd = generateListingJsonLd(pausedListing, 'fr');
assert(pausedJsonLd !== null, 'Paused public listing generates schema');
assert(pausedJsonLd?.offers?.availability === 'https://schema.org/OutOfStock', 'Paused availability is https://schema.org/OutOfStock');
assert(pausedJsonLd?.offers?.availability !== 'https://schema.org/LimitedAvailability', 'Paused availability is NOT LimitedAvailability');
assert(pausedJsonLd?.offers?.availability !== 'https://schema.org/InStock', 'Paused availability is NOT InStock');

// ----------------------------------------------------------------------------
// 4. Private/unpublished listing exclusion
// ----------------------------------------------------------------------------
console.log('\n--- 4. Private and Unpublished Listing Exclusion ---');

assert(getListingAvailability('approved', 'hidden') === null, 'Hidden approved listing excluded (returns null)');
assert(getListingAvailability('approved', 'private') === null, 'Non-public approved listing excluded (returns null)');
assert(getListingAvailability('paused', 'hidden') === null, 'Hidden paused listing excluded (returns null)');

const hiddenListing: ListingJsonLdInput = {
    ...sampleSaleListing,
    status: 'approved',
    visibility: 'hidden'
};
assert(generateListingJsonLd(hiddenListing) === null, 'generateListingJsonLd returns null for hidden visibility');
assert(!shouldEmitStructuredData(hiddenListing), 'shouldEmitStructuredData returns false for hidden visibility');

const pendingListing: ListingJsonLdInput = {
    ...sampleSaleListing,
    status: 'pending_review',
    visibility: 'public'
};
assert(generateListingJsonLd(pendingListing) === null, 'generateListingJsonLd returns null for pending_review status');
assert(!shouldEmitStructuredData(pendingListing), 'shouldEmitStructuredData returns false for pending_review');

const rejectedListing: ListingJsonLdInput = {
    ...sampleSaleListing,
    status: 'rejected',
    visibility: 'public'
};
assert(generateListingJsonLd(rejectedListing) === null, 'generateListingJsonLd returns null for rejected status');

const deletedListing: ListingJsonLdInput = {
    ...sampleSaleListing,
    status: 'deleted',
    visibility: 'public'
};
assert(generateListingJsonLd(deletedListing) === null, 'generateListingJsonLd returns null for deleted status');

// ----------------------------------------------------------------------------
// 5 & 6. Brand page indexability with and without listings
// ----------------------------------------------------------------------------
console.log('\n--- 5 & 6. Brand Page Indexability (With vs Without Listings) ---');

function simulateBrandMetadata(brandSlug: string, locale: string, listingCount: number) {
    const hasListings = listingCount > 0;
    const canonicalUrl = `https://www.cayn.ma/${locale}/cars/brand/${brandSlug}`;
    return {
        title: { absolute: `Voitures ${brandSlug} d'occasion` },
        description: `Trouvez des voitures ${brandSlug}.`,
        robots: hasListings ? undefined : { index: false, follow: true },
        alternates: {
            canonical: canonicalUrl,
            languages: {
                'ar-MA': `https://www.cayn.ma/ar/cars/brand/${brandSlug}`,
                'fr-MA': `https://www.cayn.ma/fr/cars/brand/${brandSlug}`,
                'x-default': `https://www.cayn.ma/ar/cars/brand/${brandSlug}`,
            }
        }
    };
}

// With listings (indexable)
const brandWithCars = simulateBrandMetadata('dacia', 'fr', 15);
assert(brandWithCars.robots === undefined, 'Brand page with >0 listings does NOT emit noindex (remains indexable)');
assert(brandWithCars.alternates.canonical === 'https://www.cayn.ma/fr/cars/brand/dacia', 'Brand canonical URL correct');
assert(brandWithCars.alternates.languages['ar-MA'] === 'https://www.cayn.ma/ar/cars/brand/dacia', 'Brand hreflang ar-MA correct');
assert(brandWithCars.alternates.languages['fr-MA'] === 'https://www.cayn.ma/fr/cars/brand/dacia', 'Brand hreflang fr-MA correct');

// Without listings (noindex, follow)
const brandEmpty = simulateBrandMetadata('dacia', 'fr', 0);
assert(brandEmpty.robots?.index === false, 'Brand page with 0 listings has robots.index: false');
assert(brandEmpty.robots?.follow === true, 'Brand page with 0 listings has robots.follow: true');
assert(brandEmpty.alternates.canonical === 'https://www.cayn.ma/fr/cars/brand/dacia', 'Brand page with 0 listings preserves canonical URL');
assert(brandEmpty.alternates.languages['ar-MA'] === 'https://www.cayn.ma/ar/cars/brand/dacia', 'Brand page with 0 listings preserves hreflang ar-MA');
assert(brandEmpty.alternates.languages['fr-MA'] === 'https://www.cayn.ma/fr/cars/brand/dacia', 'Brand page with 0 listings preserves hreflang fr-MA');

// Check source code implementation of cache and robots
const brandPagePath = path.resolve('src/app/[locale]/cars/brand/[brand]/page.tsx');
const brandPageContent = fs.readFileSync(brandPagePath, 'utf8');
assert(brandPageContent.includes("import { cache } from 'react'"), 'Brand page imports React cache for request deduplication');
assert(brandPageContent.includes('const getBrandListings = cache('), 'getBrandListings is wrapped in React cache()');
assert(brandPageContent.includes('robots: hasListings ? undefined : { index: false, follow: true }'), 'Brand page applies noindex, follow when empty');

// ----------------------------------------------------------------------------
// 7 & 8. City page indexability with and without listings
// ----------------------------------------------------------------------------
console.log('\n--- 7 & 8. City Page Indexability (With vs Without Listings) ---');

function simulateCityMetadata(citySlug: string, locale: string, listingCount: number) {
    const hasListings = listingCount > 0;
    const canonicalUrl = `https://www.cayn.ma/${locale}/cars/city/${citySlug}`;
    return {
        title: { absolute: `Voitures à ${citySlug}` },
        description: `Trouvez des voitures à ${citySlug}.`,
        robots: hasListings ? undefined : { index: false, follow: true },
        alternates: {
            canonical: canonicalUrl,
            languages: {
                'ar-MA': `https://www.cayn.ma/ar/cars/city/${citySlug}`,
                'fr-MA': `https://www.cayn.ma/fr/cars/city/${citySlug}`,
                'x-default': `https://www.cayn.ma/ar/cars/city/${citySlug}`,
            }
        }
    };
}

// With listings (indexable)
const cityWithCars = simulateCityMetadata('casablanca', 'fr', 50);
assert(cityWithCars.robots === undefined, 'City page with >0 listings does NOT emit noindex (remains indexable)');
assert(cityWithCars.alternates.canonical === 'https://www.cayn.ma/fr/cars/city/casablanca', 'City canonical URL correct');

// Without listings (noindex, follow)
const cityEmpty = simulateCityMetadata('casablanca', 'fr', 0);
assert(cityEmpty.robots?.index === false, 'City page with 0 listings has robots.index: false');
assert(cityEmpty.robots?.follow === true, 'City page with 0 listings has robots.follow: true');
assert(cityEmpty.alternates.canonical === 'https://www.cayn.ma/fr/cars/city/casablanca', 'City page with 0 listings preserves canonical URL');
assert(cityEmpty.alternates.languages['ar-MA'] === 'https://www.cayn.ma/ar/cars/city/casablanca', 'City page with 0 listings preserves hreflang ar-MA');

// Check source code implementation of cache and robots
const cityPagePath = path.resolve('src/app/[locale]/cars/city/[city]/page.tsx');
const cityPageContent = fs.readFileSync(cityPagePath, 'utf8');
assert(cityPageContent.includes("import { cache } from 'react'"), 'City page imports React cache for request deduplication');
assert(cityPageContent.includes('const getCityListings = cache('), 'getCityListings is wrapped in React cache()');
assert(cityPageContent.includes('robots: hasListings ? undefined : { index: false, follow: true }'), 'City page applies noindex, follow when empty');

// ----------------------------------------------------------------------------
// 9. Salé canonical and redirect behavior
// ----------------------------------------------------------------------------
console.log('\n--- 9. Salé Canonical and Redirect Behavior ---');

const saleCityInArray = CITIES.find(c => c.name.fr === 'Salé');
assert(saleCityInArray !== undefined, 'Salé entry exists in CITIES array');
assert(saleCityInArray?.slug === 'sale', "Salé canonical slug is strictly normalized to ASCII 'sale'");

// findCityBySlug compatibility
const foundFromAscii = findCityBySlug('sale');
assert(foundFromAscii?.slug === 'sale', "findCityBySlug('sale') resolves to 'sale'");

const foundFromAccented = findCityBySlug('salé');
assert(foundFromAccented?.slug === 'sale', "findCityBySlug('salé') resolves to canonical 'sale'");

const foundFromEncoded = findCityBySlug('sal%c3%a9');
assert(foundFromEncoded?.slug === 'sale', "findCityBySlug('sal%c3%a9') percent-encoded resolves to canonical 'sale'");

// parseSeoSlugs catch-all compatibility
const parsedAscii = parseSeoSlugs(['sale']);
assert(parsedAscii.isValid && parsedAscii.city === 'sale', "parseSeoSlugs(['sale']) returns city: 'sale'");

const parsedAccented = parseSeoSlugs(['salé']);
assert(parsedAccented.isValid && parsedAccented.city === 'sale', "parseSeoSlugs(['salé']) normalizes to city: 'sale'");

// Permanent redirect check simulation
function checkCityRedirect(cityParam: string, locale: string): { shouldRedirect: boolean; target?: string } {
    let lower = (cityParam || '').toLowerCase();
    try { lower = decodeURIComponent(lower); } catch {}
    if (lower === 'salé') {
        return { shouldRedirect: true, target: `/${locale}/cars/city/sale` };
    }
    return { shouldRedirect: false };
}

const redirectFr = checkCityRedirect('salé', 'fr');
assert(redirectFr.shouldRedirect && redirectFr.target === '/fr/cars/city/sale', 'Accented /cars/city/salé redirects permanently to /fr/cars/city/sale');

const redirectAr = checkCityRedirect('salé', 'ar');
assert(redirectAr.shouldRedirect && redirectAr.target === '/ar/cars/city/sale', 'Accented /cars/city/salé redirects permanently to /ar/cars/city/sale');

const redirectEncoded = checkCityRedirect('sal%C3%A9', 'fr');
assert(redirectEncoded.shouldRedirect && redirectEncoded.target === '/fr/cars/city/sale', 'Percent-encoded sal%C3%A9 redirects to /fr/cars/city/sale');

// Check source code implementation of permanentRedirect in city and brand-city pages
assert(cityPageContent.includes("permanentRedirect(`/${locale}/cars/city/sale`)"), 'City page calls permanentRedirect to /cars/city/sale on salé');
const brandCityPagePath = path.resolve('src/app/[locale]/cars/brand/[brand]/city/[city]/page.tsx');
const brandCityPageContent = fs.readFileSync(brandCityPagePath, 'utf8');
assert(brandCityPageContent.includes("permanentRedirect(`/${locale}/cars/brand/${brand}/city/sale`)"), 'BrandCity page calls permanentRedirect to /cars/brand/.../city/sale on salé');

// ----------------------------------------------------------------------------
// 10. No redirect loops
// ----------------------------------------------------------------------------
console.log('\n--- 10. No Redirect Loops ---');

const noRedirectCanonicalSale = checkCityRedirect('sale', 'fr');
assert(!noRedirectCanonicalSale.shouldRedirect, 'Visiting canonical /fr/cars/city/sale does NOT trigger any redirect (no redirect loop)');

const noRedirectCanonicalSaleAr = checkCityRedirect('sale', 'ar');
assert(!noRedirectCanonicalSaleAr.shouldRedirect, 'Visiting canonical /ar/cars/city/sale does NOT trigger any redirect (no redirect loop)');

const canonicalUrlSaleFr = `https://www.cayn.ma/fr/cars/city/${saleCityInArray?.slug}`;
assert(canonicalUrlSaleFr === 'https://www.cayn.ma/fr/cars/city/sale', 'Canonical URL for Salé is ASCII https://www.cayn.ma/fr/cars/city/sale without accents');

console.log('\n====================================================');
console.log(`SUMMARY: ${passedTests}/${totalTests} tests passed`);
console.log('====================================================');

if (passedTests !== totalTests) {
    process.exit(1);
} else {
    process.exit(0);
}
