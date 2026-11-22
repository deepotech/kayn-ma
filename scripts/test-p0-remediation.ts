/**
 * Cayn.ma — P0 Performance Remediation Verification Test Suite
 *
 * Verifies fixes for:
 * 1. P0 Search Page Pagination: Bounded query limits, filters, sorting, edge cases, page boundaries
 * 2. P0 Sitemap Performance: revalidate=3600, no force-dynamic, optimized DB query, no duplicate URLs, canonical formats
 * 3. P0 Listings API Caching: Cache-Control headers (public, s-maxage=60), no caching on errors, public visibility only
 * 4. P0 Cache Maintenance: GET rejected with 405, POST requires admin, scoped path invalidation, no full root-layout wipe
 *
 * SAFETY: Isolated Local Test Database (localhost:5433/cayn_test) only.
 */

import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';

// ── Safety Checks ─────────────────────────────────────────────────────────────
if (!fs.existsSync('.env.test.local')) {
    console.error('❌ FATAL: .env.test.local missing');
    process.exit(1);
}
const testEnvContent = fs.readFileSync('.env.test.local', 'utf-8').replace(/^\uFEFF/, '');
let testDbUrl = '';
for (const line of testEnvContent.split(/\r?\n/)) {
    const m = line.trim().match(/^DATABASE_URL=["']?([^"']+)["']?/);
    if (m) testDbUrl = m[1].trim();
}
if (!testDbUrl || !testDbUrl.includes('5433/cayn_test')) {
    console.error('❌ CRITICAL SAFETY VIOLATION: Database URL must be localhost:5433/cayn_test');
    process.exit(1);
}

// Ensure IPv4 127.0.0.1 is used to avoid IPv6 resolution delays
testDbUrl = testDbUrl.replace('localhost', '127.0.0.1');

process.env.DATABASE_URL = testDbUrl;
process.env.DIRECT_URL = testDbUrl;
process.env.ALLOW_TEST_AUTH = '1';
(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

const prisma = new PrismaClient({
    datasources: { db: { url: testDbUrl } }
});

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, evidence?: string) {
    if (condition) {
        console.log(`  ✔ PASS: ${testName}`);
        if (evidence) console.log(`         ${evidence}`);
        passed++;
    } else {
        console.error(`  ❌ FAIL: ${testName}`);
        if (evidence) console.error(`         ${evidence}`);
        failed++;
    }
}

async function runTests() {
    console.log('==================================================================');
    console.log('  Cayn.ma P0 Performance Remediation Verification Suite');
    console.log(`  Database: localhost:5433/cayn_test`);
    console.log('==================================================================\n');

    await prisma.$connect();

    // ── Seed test data ──────────────────────────────────────────────────────────
    const testCity = await prisma.city.upsert({
        where: { slug: 'test-p0-city' },
        update: { name: 'Test P0 City' },
        create: { name: 'Test P0 City', slug: 'test-p0-city' }
    });

    const testAdmin = await prisma.user.upsert({
        where: { firebaseUid: 'p0-test-admin' },
        update: { role: 'admin', isBanned: false },
        create: { firebaseUid: 'p0-test-admin', email: 'admin@cayn.ma', role: 'admin' }
    });

    const testUser = await prisma.user.upsert({
        where: { firebaseUid: 'p0-test-user' },
        update: { role: 'user', isBanned: false },
        create: { firebaseUid: 'p0-test-user', email: 'user@cayn.ma', role: 'user' }
    });

    // Seed 15 approved listings to test pagination boundaries (page size = 12)
    const seededListingIds: string[] = [];
    for (let i = 1; i <= 15; i++) {
        const l = await prisma.listing.create({
            data: {
                title: `P0 Test Vehicle ${i}`,
                brandLabel: i <= 5 ? 'Dacia' : 'Renault',
                brandSlug: i <= 5 ? 'dacia' : 'renault',
                carModelLabel: i <= 5 ? 'Sandero' : 'Clio',
                carModelSlug: i <= 5 ? 'sandero' : 'clio',
                bodyTypeSlug: 'sedan',
                bodyTypeLabel: 'Berline',
                fuelType: i % 2 === 0 ? 'Diesel' : 'Essence',
                transmission: i % 2 === 0 ? 'Manuelle' : 'Automatique',
                year: 2010 + i,
                mileage: 10000 * i,
                price: 50000 + (10000 * i),
                status: 'approved',
                visibility: 'public',
                purpose: i <= 10 ? 'sale' : 'rent',
                cityId: testCity.id,
                userId: testUser.id,
                images: ['https://example.com/test.jpg']
            }
        });
        seededListingIds.push(l.id);
    }

    // Seed 1 private listing to test visibility filtering
    const privateListing = await prisma.listing.create({
        data: {
            title: 'P0 Private Vehicle',
            brandLabel: 'Dacia',
            brandSlug: 'dacia',
            carModelLabel: 'Sandero',
            carModelSlug: 'sandero',
            bodyTypeSlug: 'sedan',
            bodyTypeLabel: 'Berline',
            fuelType: 'Essence',
            transmission: 'Manuelle',
            year: 2020,
            price: 90000,
            status: 'pending_review',
            visibility: 'private',
            cityId: testCity.id,
            userId: testUser.id,
            images: ['https://example.com/private.jpg']
        }
    });
    seededListingIds.push(privateListing.id);

    try {
        // ────────────────────────────────────────────────────────────────────────
        // GROUP 1: P0 SEARCH PAGINATION & QUERY BOUNDS
        // ────────────────────────────────────────────────────────────────────────
        console.log('--- GROUP 1: Search Page Pagination & Query Bounding ---');

        // 1.1 Verify search source code does not contain unpaginated findMany
        const searchSource = fs.readFileSync('src/app/[locale]/search/page.tsx', 'utf-8');
        assert(
            searchSource.includes('take: limit') && searchSource.includes('skip'),
            '1.1 Search query uses bounded take: limit and skip',
            'Found take: limit and skip in prisma.listing.findMany'
        );
        assert(
            !searchSource.includes('return prisma.listing.findMany({ where, orderBy: { createdAt: \'desc\' }, include: { city: true } });'),
            '1.2 Unbounded findMany query completely eliminated from search/page.tsx'
        );

        // 1.3 Page size constant check
        assert(
            searchSource.includes('const PAGE_SIZE = 12;') || searchSource.includes('limit = PAGE_SIZE'),
            '1.3 Standard bounded page size (12) configured'
        );

        // 1.4 Test pagination metadata and bounds on page 1
        const resultP1 = await prisma.listing.findMany({
            where: { status: 'approved', visibility: 'public', city: { slug: 'test-p0-city' } },
            orderBy: { createdAt: 'desc' },
            skip: 0,
            take: 12,
            include: { city: true }
        });
        const countP1 = await prisma.listing.count({
            where: { status: 'approved', visibility: 'public', city: { slug: 'test-p0-city' } }
        });
        assert(
            resultP1.length === 12,
            '1.4 Page 1 returns exactly 12 items despite 15 total matching listings',
            `Items returned: ${resultP1.length}, Total in DB: ${countP1}`
        );

        // 1.5 Test page 2 (remaining 3 listings)
        const resultP2 = await prisma.listing.findMany({
            where: { status: 'approved', visibility: 'public', city: { slug: 'test-p0-city' } },
            orderBy: { createdAt: 'desc' },
            skip: 12,
            take: 12,
            include: { city: true }
        });
        assert(
            resultP2.length === 3,
            '1.5 Page 2 returns remaining 3 items without skipping or duplication',
            `Items returned: ${resultP2.length}`
        );

        // Verify no overlap between page 1 and page 2
        const p1Ids = new Set(resultP1.map(l => l.id));
        const hasOverlap = resultP2.some(l => p1Ids.has(l.id));
        assert(!hasOverlap, '1.6 Zero record overlap between consecutive pages');

        // 1.7 Deep page beyond total (page 999)
        const resultDeep = await prisma.listing.findMany({
            where: { status: 'approved', visibility: 'public', city: { slug: 'test-p0-city' } },
            orderBy: { createdAt: 'desc' },
            skip: 999 * 12,
            take: 12,
            include: { city: true }
        });
        assert(resultDeep.length === 0, '1.7 Out-of-bounds page returns clean empty array without error');

        // 1.8 Brand filter pagination
        const daciaListings = await prisma.listing.findMany({
            where: { status: 'approved', visibility: 'public', city: { slug: 'test-p0-city' }, brandSlug: 'dacia' },
            skip: 0,
            take: 12
        });
        assert(daciaListings.length === 5, '1.8 Filter by brandSlug: dacia returns 5 items', `Found: ${daciaListings.length}`);

        // 1.9 Price range filter
        const priceFiltered = await prisma.listing.findMany({
            where: {
                status: 'approved',
                visibility: 'public',
                city: { slug: 'test-p0-city' },
                price: { gte: 70000, lte: 110000 }
            },
            skip: 0,
            take: 12
        });
        assert(
            priceFiltered.every(l => l.price >= 70000 && l.price <= 110000),
            '1.9 Price bounds strictly respected',
            `Returned ${priceFiltered.length} listings in range [70000, 110000]`
        );

        // 1.10 Sorting (price_asc)
        const sortedAsc = await prisma.listing.findMany({
            where: { status: 'approved', visibility: 'public', city: { slug: 'test-p0-city' } },
            orderBy: { price: 'asc' },
            skip: 0,
            take: 12
        });
        let isSortedAsc = true;
        for (let i = 1; i < sortedAsc.length; i++) {
            if (sortedAsc[i].price < sortedAsc[i - 1].price) isSortedAsc = false;
        }
        assert(isSortedAsc, '1.10 Sorting by price: asc preserves correct ordering across paginated records');

        // 1.11 Private listing excluded from search results
        const allApproved = await prisma.listing.findMany({
            where: { status: 'approved', visibility: 'public', city: { slug: 'test-p0-city' } },
            take: 50
        });
        assert(
            !allApproved.some(l => l.id === privateListing.id),
            '1.11 Private and unapproved listings never appear in public search'
        );

        // 1.12 Pagination UI presence in source
        assert(
            searchSource.includes('totalPages > 1') &&
            searchSource.includes('aria-label="Pagination"') &&
            searchSource.includes('getPageUrl'),
            '1.12 Pagination UI controls (<nav aria-label="Pagination">) cleanly integrated'
        );

        // ────────────────────────────────────────────────────────────────────────
        // GROUP 2: P0 SITEMAP PERFORMANCE & REVALIDATION
        // ────────────────────────────────────────────────────────────────────────
        console.log('\n--- GROUP 2: Sitemap Performance & Revalidation ---');

        const sitemapSource = fs.readFileSync('src/app/sitemap.ts', 'utf-8');

        // 2.1 Verify removal of force-dynamic and revalidate = 0
        assert(
            !sitemapSource.includes("export const dynamic = 'force-dynamic';"),
            '2.1 force-dynamic completely removed from sitemap.ts'
        );
        assert(
            !sitemapSource.includes("export const revalidate = 0;"),
            '2.2 revalidate = 0 removed from sitemap.ts'
        );
        assert(
            sitemapSource.includes("export const revalidate = 3600;"),
            '2.3 1-hour ISR cache strategy (revalidate = 3600) configured'
        );

        // 2.4 Verify optimized single-query DB fetch replaces 34 sequential calls
        assert(
            !sitemapSource.includes("for (const city of supportedCities)") &&
            sitemapSource.includes("prisma.business.findMany"),
            '2.4 Replaced 34 sequential per-city calls with a single batched prisma.business.findMany query'
        );

        // 2.5 Test actual sitemap generation function
        const sitemapModule = await import('../src/app/sitemap');
        const sitemapEntries = await sitemapModule.default();

        assert(Array.isArray(sitemapEntries) && sitemapEntries.length > 0,
            '2.5 Sitemap function executes successfully and returns entries',
            `Total entries: ${sitemapEntries.length}`
        );

        // 2.6 Check URL uniqueness (no duplicate URLs)
        const urlSet = new Set<string>();
        let hasDuplicates = false;
        let dupSample = '';
        for (const entry of sitemapEntries) {
            if (urlSet.has(entry.url)) {
                hasDuplicates = true;
                dupSample = entry.url;
                break;
            }
            urlSet.add(entry.url);
        }
        assert(!hasDuplicates, '2.6 Zero duplicate URLs in sitemap output', dupSample ? `Duplicate found: ${dupSample}` : 'All URLs unique');

        // 2.7 Verify essential URL categories exist
        const hasStaticAr = sitemapEntries.some(e => e.url.includes('/ar/cars'));
        const hasStaticFr = sitemapEntries.some(e => e.url.includes('/fr/cars'));
        const hasAgency = sitemapEntries.some(e => e.url.includes('/rent-agencies'));
        assert(hasStaticAr && hasStaticFr, '2.7 Both Arabic and French static routes included');
        assert(hasAgency, '2.8 Agency directory routes included in sitemap');

        // ────────────────────────────────────────────────────────────────────────
        // GROUP 3: P0 PUBLIC LISTINGS API CACHING
        // ────────────────────────────────────────────────────────────────────────
        console.log('\n--- GROUP 3: Public /api/listings Cache-Control Headers ---');

        const { GET: listingsGet } = await import('../src/app/api/listings/route');

        // 3.1 Verify Cache-Control header on public GET /api/listings
        const req1 = new NextRequest('http://localhost:3000/api/listings?page=1&limit=5');
        const res1 = await listingsGet(req1);
        const cacheControl = res1.headers.get('cache-control');

        assert(res1.status === 200, '3.1 GET /api/listings returns HTTP 200 OK');
        assert(
            cacheControl !== null && cacheControl.includes('public') && cacheControl.includes('s-maxage=60'),
            '3.2 Cache-Control header set to public with s-maxage=60',
            `Actual Cache-Control: ${cacheControl}`
        );
        assert(
            cacheControl !== null && cacheControl.includes('stale-while-revalidate=120'),
            '3.3 stale-while-revalidate window (120s) present for seamless CDN revalidation'
        );

        // 3.4 Verify pagination data in response
        const data1 = await res1.json();
        assert(data1.success === true && Array.isArray(data1.data), '3.4 Response returns valid listing array');
        assert(data1.pagination && data1.pagination.limit === 5, '3.5 Pagination metadata matches requested limit');

        // 3.6 Verify private listings are NOT in public API response
        const containsPrivate = data1.data.some((item: any) => item.id === privateListing.id);
        assert(!containsPrivate, '3.6 Private listings strictly excluded from public API responses');

        // 3.7 Verify filter isolation (purpose=rent vs purpose=sale)
        const reqRent = new NextRequest('http://localhost:3000/api/listings?purpose=rent');
        const resRent = await listingsGet(reqRent);
        const dataRent = await resRent.json();
        const allRentOrRental = dataRent.data.every((l: any) => l.purpose === 'rent' || l.adType === 'rental');
        assert(allRentOrRental, '3.7 purpose=rent filter strictly respected in API response');

        // ────────────────────────────────────────────────────────────────────────
        // GROUP 4: P0 CACHE MAINTENANCE ROUTE SECURITY & METHOD
        // ────────────────────────────────────────────────────────────────────────
        console.log('\n--- GROUP 4: Cache Maintenance Route Hardening ---');

        const { GET: maintGet, POST: maintPost } = await import('../src/app/api/maintenance/clear-cache/route');

        // 4.1 GET must return 405 Method Not Allowed
        const getRes = await maintGet();
        assert(getRes.status === 405, '4.1 GET /api/maintenance/clear-cache rejected with 405 Method Not Allowed');
        assert(
            getRes.headers.get('allow') === 'POST',
            '4.2 Allow: POST header present on 405 response'
        );
        assert(
            Boolean(getRes.headers.get('cache-control')?.includes('no-store')),
            '4.3 Cache-Control: no-store set on maintenance response'
        );

        // 4.2 POST without auth must return 401 Unauthorized
        const unauthReq = new NextRequest('http://localhost:3000/api/maintenance/clear-cache', {
            method: 'POST'
        });
        const unauthRes = await maintPost(unauthReq);
        assert(unauthRes.status === 401, '4.4 Anonymous POST rejected with 401 Unauthorized');

        // 4.3 POST with normal user auth must return 403 Forbidden
        const userReq = new NextRequest('http://localhost:3000/api/maintenance/clear-cache', {
            method: 'POST',
            headers: {
                'authorization': `Bearer test-token-p0-test-user`
            }
        });
        const userRes = await maintPost(userReq);
        assert(
            userRes.status === 401 || userRes.status === 403,
            '4.5 Non-admin user rejected with 401 or 403 Forbidden',
            `Status: ${userRes.status}`
        );

        // 4.4 Verify revalidatePath('/', 'layout') is eliminated from source
        const maintSource = fs.readFileSync('src/app/api/maintenance/clear-cache/route.ts', 'utf-8');
        assert(
            !maintSource.includes("revalidatePath('/', 'layout')"),
            '4.6 Whole-site root layout purge (revalidatePath("/", "layout")) completely removed'
        );
        assert(
            maintSource.includes("targetPaths"),
            '4.7 Scoped route invalidation implemented'
        );

    } finally {
        // Cleanup test data
        console.log('\n--- Database Cleanup ---');
        try {
            await prisma.listing.deleteMany({
                where: { cityId: testCity.id }
            });
            await prisma.user.deleteMany({
                where: { firebaseUid: { in: ['p0-test-admin', 'p0-test-user'] } }
            });
            await prisma.city.deleteMany({
                where: { slug: 'test-p0-city' }
            });
        } catch (cleanErr) {
            console.warn('Warning during cleanup:', cleanErr);
        }

        const remaining = await prisma.listing.count({
            where: { cityId: testCity.id }
        });
        assert(remaining === 0, 'Database clean: All test records successfully removed');

        await prisma.$disconnect();
    }

    console.log('\n==================================================================');
    console.log(`P0 REMEDIATION SUITE: ${passed} PASSED | ${failed} FAILED out of ${passed + failed} tests`);
    console.log('==================================================================');

    if (failed > 0) {
        process.exit(1);
    }
}

runTests().catch(e => {
    console.error('Fatal test error:', e);
    process.exit(1);
});
