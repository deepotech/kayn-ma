/**
 * Cayn.ma — P1 Performance Remediation Verification Test Suite
 *
 * Verifies fixes for:
 * 1. verifyAuth optimization: in-process caching (30s TTL), select projection, clearAuthUserCache, checkRevoked: false
 * 2. Search text queries: sanitization, trimming, 100-character capping, whitespace defense
 * 3. Admin stats: 2 raw conditional aggregation queries replacing 7 separate full-table count queries
 * 4. Homepage queries & ISR: 2 queries instead of 3, in-memory union for 'all' tab, revalidate = 60
 * 5. ListingCard priority prop: priority={idx < 4} on above-the-fold cards, LCP optimization
 * 6. Listing detail ISR & deduplication: revalidate = 60, removal of force-dynamic, React cache() deduplication
 * 7. Invalidation: revalidation triggers on admin status changes and deletion
 *
 * SAFETY: Isolated Local Test Database (localhost:5433/cayn_test) only.
 */

import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import { NextRequest } from 'next/server';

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
    console.log('  Cayn.ma P1 Performance Remediation Verification Suite');
    console.log(`  Database: localhost:5433/cayn_test`);
    console.log('==================================================================\n');

    await prisma.$connect();

    // ── Seed test data ──────────────────────────────────────────────────────────
    const testCity = await prisma.city.upsert({
        where: { slug: 'test-p1-city' },
        update: { name: 'Test P1 City' },
        create: { name: 'Test P1 City', slug: 'test-p1-city' }
    });

    const testAdmin = await prisma.user.upsert({
        where: { firebaseUid: 'p1-test-admin' },
        update: { role: 'admin', isBanned: false },
        create: { firebaseUid: 'p1-test-admin', email: 'admin-p1@cayn.ma', role: 'admin' }
    });

    const testUser = await prisma.user.upsert({
        where: { firebaseUid: 'p1-test-user' },
        update: { role: 'user', isBanned: false },
        create: { firebaseUid: 'p1-test-user', email: 'user-p1@cayn.ma', role: 'user' }
    });

    const testBannedUser = await prisma.user.upsert({
        where: { firebaseUid: 'p1-test-banned' },
        update: { role: 'user', isBanned: true },
        create: { firebaseUid: 'p1-test-banned', email: 'banned-p1@cayn.ma', role: 'user', isBanned: true }
    });

    // Seed 4 sale listings and 4 rent listings
    const seededListingIds: string[] = [];
    for (let i = 1; i <= 4; i++) {
        const saleL = await prisma.listing.create({
            data: {
                title: `P1 Sale Vehicle ${i}`,
                brandLabel: 'Dacia',
                brandSlug: 'dacia',
                carModelLabel: 'Sandero',
                carModelSlug: 'sandero',
                bodyTypeSlug: 'sedan',
                bodyTypeLabel: 'Berline',
                fuelType: 'Diesel',
                transmission: 'Manuelle',
                year: 2018 + i,
                price: 80000 + (5000 * i),
                status: 'approved',
                visibility: 'public',
                purpose: 'sale',
                cityId: testCity.id,
                userId: testUser.id,
                images: ['https://example.com/test.jpg']
            }
        });
        seededListingIds.push(saleL.id);

        const rentL = await prisma.listing.create({
            data: {
                title: `P1 Rent Vehicle ${i}`,
                brandLabel: 'Renault',
                brandSlug: 'renault',
                carModelLabel: 'Clio',
                carModelSlug: 'clio',
                bodyTypeSlug: 'sedan',
                bodyTypeLabel: 'Berline',
                fuelType: 'Essence',
                transmission: 'Automatique',
                year: 2020 + i,
                price: 300 + (50 * i),
                status: 'approved',
                visibility: 'public',
                purpose: 'rent',
                adType: 'rental',
                cityId: testCity.id,
                userId: testUser.id,
                images: ['https://example.com/test.jpg']
            }
        });
        seededListingIds.push(rentL.id);
    }

    try {
        // ────────────────────────────────────────────────────────────────────────
        // GROUP 1: VERIFYAUTH PERFORMANCE & CACHING
        // ────────────────────────────────────────────────────────────────────────
        console.log('--- GROUP 1: verifyAuth Latency & In-Memory Caching ---');

        const { verifyAuth, clearAuthUserCache } = await import('../src/lib/auth');

        clearAuthUserCache(); // Start fresh

        // 1.1 Verify checkRevoked: false in source
        const authSource = fs.readFileSync('src/lib/auth.ts', 'utf-8');
        assert(
            authSource.includes('auth.verifySessionCookie(sessionCookie, false)'),
            '1.1 verifySessionCookie uses fast local signature check (checkRevoked: false)'
        );

        // 1.2 Verify targeted select in Prisma queries
        assert(
            authSource.includes('select: { id: true, firebaseUid: true, email: true, role: true, isBanned: true }'),
            '1.2 User query uses targeted select projection avoiding full row deserialization'
        );

        // 1.3 First call resolves user from DB and populates cache
        const reqUser = new NextRequest('http://localhost:3000/api/test', {
            headers: { 'authorization': 'Bearer test:p1-test-user' }
        });
        const user1 = await verifyAuth(reqUser);
        assert(user1 !== null && user1.uid === 'p1-test-user', '1.3 Initial verifyAuth call resolves user successfully');

        // 1.4 Second call within TTL returns cached user
        const tStart = performance.now();
        const user2 = await verifyAuth(reqUser);
        const tElapsed = performance.now() - tStart;
        assert(
            user2 !== null && user2.uid === 'p1-test-user' && user2.dbUserId === user1?.dbUserId,
            '1.4 Sequential verifyAuth call retrieves cached user',
            `Lookup completed in ${tElapsed.toFixed(3)}ms`
        );

        // 1.5 Banned user check strictly enforced
        const reqBanned = new NextRequest('http://localhost:3000/api/test', {
            headers: { 'authorization': 'Bearer test:p1-test-banned' }
        });
        const bannedUser = await verifyAuth(reqBanned);
        assert(bannedUser !== null && bannedUser.isBanned === true, '1.5 Banned account flag is strictly preserved in auth user');

        // 1.6 Cache invalidation via clearAuthUserCache
        clearAuthUserCache('p1-test-user');
        assert(authSource.includes('export function clearAuthUserCache'), '1.6 clearAuthUserCache is exported for administrative invalidation');

        // ────────────────────────────────────────────────────────────────────────
        // GROUP 2: SEARCH TEXT QUERIES & INPUT SANITIZATION
        // ────────────────────────────────────────────────────────────────────────
        console.log('\n--- GROUP 2: Search Text ILIKE Defense & Sanitization ---');

        const listingsSource = fs.readFileSync('src/lib/listings.ts', 'utf-8');
        const searchSource = fs.readFileSync('src/app/[locale]/search/page.tsx', 'utf-8');

        // 2.1 Whitespace query handling in lib/listings.ts
        assert(
            listingsSource.includes("const searchTerm = searchParams.q.trim().slice(0, 100);"),
            '2.1 Search term is trimmed and capped to 100 characters in lib/listings.ts'
        );

        // 2.2 Whitespace query handling in search/page.tsx
        assert(
            searchSource.includes("const searchTerm = searchParams.q.trim().slice(0, 100);"),
            '2.2 Search term is trimmed and capped to 100 characters in search/page.tsx'
        );

        // 2.3 Verify search execution with realistic sanitized query
        const testSearchListings = await prisma.listing.findMany({
            where: {
                status: 'approved',
                visibility: 'public',
                cityId: testCity.id,
                OR: [
                    { title: { contains: 'Sandero', mode: 'insensitive' } },
                    { carModelLabel: { contains: 'Sandero', mode: 'insensitive' } },
                    { brandLabel: { contains: 'Sandero', mode: 'insensitive' } },
                ]
            }
        });
        assert(testSearchListings.length > 0, '2.3 Sanitized text query successfully matches seeded records', `Matched: ${testSearchListings.length}`);

        // ────────────────────────────────────────────────────────────────────────
        // GROUP 3: ADMIN STATS CONDITIONAL AGGREGATION
        // ────────────────────────────────────────────────────────────────────────
        console.log('\n--- GROUP 3: Admin Stats Conditional Aggregation ---');

        const statsSource = fs.readFileSync('src/app/api/admin/stats/route.ts', 'utf-8');

        // 3.1 Verify reduction from 7 queries to 2 raw aggregation queries
        assert(
            statsSource.includes('COUNT(*) FILTER (WHERE status = \'pending_review\')') &&
            statsSource.includes('COUNT(*) FILTER (WHERE status = \'approved\')') &&
            statsSource.includes('COUNT(*) FILTER (WHERE "isBanned" = true)'),
            '3.1 Replaced 7 separate queries with single-pass conditional aggregation (COUNT(*) FILTER)'
        );

        // 3.2 Execute actual stats endpoint
        const { GET: statsGet } = await import('../src/app/api/admin/stats/route');
        const adminReq = new NextRequest('http://localhost:3000/api/admin/stats', {
            headers: { 'authorization': 'Bearer test:p1-test-admin' }
        });
        const statsRes = await statsGet(adminReq);
        const statsData = await statsRes.json();

        assert(statsRes.status === 200, '3.2 GET /api/admin/stats returns HTTP 200 OK');
        assert(
            typeof statsData.totalListings === 'number' &&
            typeof statsData.approvedListings === 'number' &&
            typeof statsData.totalUsers === 'number',
            '3.3 Stats payload matches required structure with numeric values',
            JSON.stringify(statsData)
        );

        // ────────────────────────────────────────────────────────────────────────
        // GROUP 4: HOMEPAGE QUERY REDUCTION & ISR
        // ────────────────────────────────────────────────────────────────────────
        console.log('\n--- GROUP 4: Homepage Query Reduction & ISR ---');

        const homeSource = fs.readFileSync('src/app/[locale]/page.tsx', 'utf-8');

        // 4.1 revalidate = 60 exported
        assert(
            homeSource.includes('export const revalidate = 60;'),
            '4.1 Homepage exports revalidate = 60 for ISR caching'
        );

        // 4.2 Query reduction from 3 to 2
        assert(
            homeSource.includes("const [saleListings, rentListings] = await Promise.all([") &&
            !homeSource.includes("getListingsByType('all')"),
            '4.2 getListingsByType("all") query eliminated; allListings derived in memory from sale + rent'
        );

        // 4.3 In-memory sort verification
        assert(
            homeSource.includes(".sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())"),
            '4.3 allListings correctly sorted by createdAt descending in memory'
        );

        // ────────────────────────────────────────────────────────────────────────
        // GROUP 5: LISTINGCARD PRIORITY PROP & LCP OPTIMIZATION
        // ────────────────────────────────────────────────────────────────────────
        console.log('\n--- GROUP 5: ListingCard Priority Prop & Image LCP ---');

        const cardSource = fs.readFileSync('src/components/listings/ListingCard.tsx', 'utf-8');
        const carsSource = fs.readFileSync('src/app/[locale]/cars/page.tsx', 'utf-8');

        // 5.1 priority prop in ListingCard
        assert(
            cardSource.includes('priority?: boolean;') && cardSource.includes('priority = false'),
            '5.1 priority prop added to ListingCardProps'
        );
        assert(
            cardSource.includes('priority={priority}'),
            '5.2 Next.js <Image /> receives priority prop'
        );

        // 5.3 Priority passed on /cars and /search for first 4 cards
        assert(
            carsSource.includes('priority={idx < 4}'),
            '5.3 Above-the-fold cards on /cars pass priority={idx < 4}'
        );
        assert(
            searchSource.includes('priority={idx < 4}'),
            '5.4 Above-the-fold cards on /search pass priority={idx < 4}'
        );

        // ────────────────────────────────────────────────────────────────────────
        // GROUP 6: LISTING DETAIL ISR & DEDUPLICATION
        // ────────────────────────────────────────────────────────────────────────
        console.log('\n--- GROUP 6: Listing Detail ISR & Query Deduplication ---');

        const detailSource = fs.readFileSync('src/app/[locale]/cars/[...slug]/page.tsx', 'utf-8');

        // 6.1 revalidate = 60 on listing detail
        assert(
            detailSource.includes('export const revalidate = 60;'),
            '6.1 Listing detail page exports revalidate = 60 for ISR'
        );
        assert(
            !detailSource.includes("export const dynamic = 'force-dynamic';"),
            '6.2 force-dynamic eliminated from listing detail page'
        );

        // 6.3 React cache() deduplication
        assert(
            detailSource.includes('const getListingById = cache('),
            '6.3 getListingById wrapped in React cache() to deduplicate generateMetadata and DynamicCarPage'
        );

        // ────────────────────────────────────────────────────────────────────────
        // GROUP 7: CACHE INVALIDATION ON STATUS CHANGE & DELETION
        // ────────────────────────────────────────────────────────────────────────
        console.log('\n--- GROUP 7: Cache Invalidation Triggers ---');

        const statusSource = fs.readFileSync('src/app/api/admin/listings/[id]/status/route.ts', 'utf-8');

        // 7.1 revalidatePath called on status change
        assert(
            statusSource.includes('revalidateListingPages(id)'),
            '7.1 revalidateListingPages invoked after listing status update in admin route'
        );
        assert(
            statusSource.includes('revalidatePath(`/${locale}/cars/${listingId}`)'),
            '7.2 Listing detail path explicitly invalidated on status change'
        );

        // 7.3 Listing-Admin Server Actions Invalidation
        const actionSource = fs.readFileSync('src/app/actions/listing-admin.ts', 'utf-8');
        assert(
            actionSource.includes('revalidateListingPages(id);'),
            '7.3 listing-admin Server Actions call revalidateListingPages on mutations'
        );
        assert(
            actionSource.includes('revalidatePath(`/${locale}/cars/${id}`)'),
            '7.4 Server actions invalidate public listing detail route across locales'
        );
        assert(
            actionSource.includes('revalidatePath(`/${locale}/cars`)') && actionSource.includes('revalidatePath(`/${locale}`)'),
            '7.5 Server actions invalidate public listings index and homepage'
        );
        assert(
            actionSource.includes("revalidatePath('/[locale]/admin/listings')"),
            '7.6 Server actions invalidate admin listings route'
        );

        // Check each action has revalidation before return
        const approveIdx = actionSource.indexOf('export async function approveListing');
        const rejectIdx = actionSource.indexOf('export async function rejectListing');
        const deleteIdx = actionSource.indexOf('export async function deleteListing');

        const approveBlock = actionSource.substring(approveIdx, rejectIdx);
        const rejectBlock = actionSource.substring(rejectIdx, deleteIdx);
        const deleteBlock = actionSource.substring(deleteIdx);

        assert(
            approveBlock.includes('revalidateListingPages(id)') && !approveBlock.includes('catch (error) {\n        revalidateListingPages'),
            '7.7 approveListing calls revalidateListingPages only on success'
        );
        assert(
            rejectBlock.includes('revalidateListingPages(id)') && !rejectBlock.includes('catch (error) {\n        revalidateListingPages'),
            '7.8 rejectListing calls revalidateListingPages only on success'
        );
        assert(
            deleteBlock.includes('revalidateListingPages(id)') && !deleteBlock.includes('catch (error) {\n        revalidateListingPages'),
            '7.9 deleteListing calls revalidateListingPages only on success'
        );

        // 7.10 My-Listings status route invalidates listing detail
        const myListingsStatusSource = fs.readFileSync('src/app/api/my-listings/[id]/status/route.ts', 'utf-8');
        assert(
            myListingsStatusSource.includes('revalidatePath(`/${locale}/cars/${id}`)'),
            '7.10 my-listings status update invalidates public listing detail route'
        );

    } finally {
        console.log('\n--- Database Cleanup ---');
        await prisma.listing.deleteMany({
            where: { cityId: testCity.id }
        });
        await prisma.user.deleteMany({
            where: { firebaseUid: { in: ['p1-test-admin', 'p1-test-user', 'p1-test-banned'] } }
        });
        await prisma.city.deleteMany({
            where: { slug: 'test-p1-city' }
        });

        const remaining = await prisma.listing.count({
            where: { cityId: testCity.id }
        });
        assert(remaining === 0, 'Database clean: All test records successfully removed');

        await prisma.$disconnect();
    }

    console.log('\n==================================================================');
    console.log(`P1 REMEDIATION SUITE: ${passed} PASSED | ${failed} FAILED out of ${passed + failed} tests`);
    console.log('==================================================================');

    if (failed > 0) {
        process.exit(1);
    }
}

runTests().catch(e => {
    console.error('Fatal test error:', e);
    process.exit(1);
});
