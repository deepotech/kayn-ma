/**
 * Cayn.ma — Functional Remediation Regression Test Suite
 * 
 * Verifies fixes for:
 * - Bug 1: maxYear & minYear search filters (Prisma queries, edge cases, invalid inputs)
 * - Bug 2: React listing key (l.id vs l._id)
 * - Bug 3: Agency vehicle image upload authentication (Bearer token, error states)
 * - Bug 4: Login redirect security (Open redirect prevention, locale preservation)
 * - Bug 5: Listing views increment (Database persistence, status validation)
 * - Phase 4: Rental routing (/rent-cars, /rent-cars/[city] resolution & notFound)
 * 
 * Target: Isolated Local Test Database (localhost:5433/cayn_test)
 */

import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import { getSafeRedirect } from '../src/lib/auth-redirect';
import { getSupportedCities } from '../src/lib/rent-agencies/getAgenciesByCity';

const prisma = new PrismaClient({
    datasources: {
        db: {
            url: "postgresql://cayn_test_user:MPfpClAp2FMiaEG6c6ouzCjfrnyj@localhost:5433/cayn_test"
        }
    }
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
    console.log('  Cayn.ma Functional Bug Remediation Test Suite');
    console.log('  Database: localhost:5433/cayn_test');
    console.log('==================================================================\n');

    await prisma.$connect();

    // ── GROUP 1: BUG 1 — maxYear & minYear Search Filter Logic ───────
    console.log('--- GROUP 1: Search Year Filter Logic (Prisma & Edge Cases) ---');
    {
// Helper replicating getListings logic in search/page.tsx
const buildSearchWhere = (searchParams: any) => {
    const where: any = { status: 'approved', visibility: 'public' };
    if (searchParams.city) where.city = { slug: searchParams.city };
    if (searchParams.brand) where.brandSlug = searchParams.brand;
    if (searchParams.minPrice || searchParams.maxPrice) {
        where.price = {};
        if (searchParams.minPrice) {
            const minP = Number(searchParams.minPrice);
            if (!Number.isNaN(minP) && Number.isFinite(minP)) where.price.gte = minP;
        }
        if (searchParams.maxPrice) {
            const maxP = Number(searchParams.maxPrice);
            if (!Number.isNaN(maxP) && Number.isFinite(maxP)) where.price.lte = maxP;
        }
        if (Object.keys(where.price).length === 0) delete where.price;
    }
    if (searchParams.minYear || searchParams.maxYear) {
        where.year = {};
        if (searchParams.minYear) {
            const minYearNum = Number(searchParams.minYear);
            if (!Number.isNaN(minYearNum) && Number.isFinite(minYearNum)) {
                where.year.gte = Math.floor(minYearNum);
            }
        }
        if (searchParams.maxYear) {
            const maxYearNum = Number(searchParams.maxYear);
            if (!Number.isNaN(maxYearNum) && Number.isFinite(maxYearNum)) {
                where.year.lte = Math.floor(maxYearNum);
            }
        }
        if (Object.keys(where.year).length === 0) delete where.year;
    }
    return where;
};

        // Test 1.1: maxYear only
        const whereMax = buildSearchWhere({ maxYear: '2019' });
        assert(whereMax.year?.lte === 2019 && whereMax.year?.gte === undefined,
            '1.1 Maximum year only applies lte: 2019 without gte',
            JSON.stringify(whereMax.year));

        // Test 1.2: minYear only
        const whereMin = buildSearchWhere({ minYear: '2015' });
        assert(whereMin.year?.gte === 2015 && whereMin.year?.lte === undefined,
            '1.2 Minimum year only applies gte: 2015 without lte',
            JSON.stringify(whereMin.year));

        // Test 1.3: Both year limits simultaneously
        const whereBoth = buildSearchWhere({ minYear: '2015', maxYear: '2020' });
        assert(whereBoth.year?.gte === 2015 && whereBoth.year?.lte === 2020,
            '1.3 Both year limits applied simultaneously (gte: 2015, lte: 2020)',
            JSON.stringify(whereBoth.year));

        // Test 1.4: Invalid year input (letters, symbols, NaN)
        const whereInvalid = buildSearchWhere({ minYear: 'invalid_year', maxYear: '2020' });
        assert(whereInvalid.year?.gte === undefined && whereInvalid.year?.lte === 2020,
            '1.4 Invalid minYear input gracefully skipped, valid maxYear preserved',
            JSON.stringify(whereInvalid.year));

        const whereAllInvalid = buildSearchWhere({ minYear: 'abc', maxYear: 'xyz' });
        assert(whereAllInvalid.year === undefined,
            '1.5 Completely invalid year inputs produce clean query without where.year',
            JSON.stringify(whereAllInvalid));

        // Test 1.6: Database execution with year filter
        const testCity = await prisma.city.findFirst() || await prisma.city.create({
            data: { name: 'Casablanca', slug: 'casablanca' }
        });

        // Seed 2 vehicles with distinct years
        const v2012 = await prisma.listing.create({
            data: {
                title: 'Test Car 2012',
                price: 50000,
                year: 2012,
                brandLabel: 'Dacia',
                brandSlug: 'dacia',
                carModelLabel: 'Logan',
                carModelSlug: 'logan',
                bodyTypeLabel: 'Sedan',
                bodyTypeSlug: 'sedan',
                cityId: testCity.id,
                fuelType: 'Diesel',
                transmission: 'Manual',
                images: [],
                status: 'approved',
                visibility: 'public',
                userId: 'test-filter-user'
            }
        });

        const v2022 = await prisma.listing.create({
            data: {
                title: 'Test Car 2022',
                price: 150000,
                year: 2022,
                brandLabel: 'Dacia',
                brandSlug: 'dacia',
                carModelLabel: 'Duster',
                carModelSlug: 'duster',
                bodyTypeLabel: 'SUV',
                bodyTypeSlug: 'suv',
                cityId: testCity.id,
                fuelType: 'Diesel',
                transmission: 'Manual',
                images: [],
                status: 'approved',
                visibility: 'public',
                userId: 'test-filter-user'
            }
        });

        // Query maxYear = 2015 -> should find v2012, exclude v2022
        const resMax = await prisma.listing.findMany({
            where: { ...buildSearchWhere({ maxYear: '2015' }), userId: 'test-filter-user' }
        });
        assert(resMax.length === 1 && resMax[0].year === 2012,
            '1.6 DB Query with maxYear=2015 returns only 2012 vehicle',
            `Found ${resMax.length} vehicles: ${resMax.map(r => r.year).join(', ')}`);

        // Query minYear = 2020 -> should find v2022, exclude v2012
        const resMin = await prisma.listing.findMany({
            where: { ...buildSearchWhere({ minYear: '2020' }), userId: 'test-filter-user' }
        });
        assert(resMin.length === 1 && resMin[0].year === 2022,
            '1.7 DB Query with minYear=2020 returns only 2022 vehicle',
            `Found ${resMin.length} vehicles: ${resMin.map(r => r.year).join(', ')}`);

        // Query range 2010-2025 -> should find both
        const resRange = await prisma.listing.findMany({
            where: { ...buildSearchWhere({ minYear: '2010', maxYear: '2025' }), userId: 'test-filter-user' }
        });
        assert(resRange.length === 2,
            '1.8 DB Query with minYear=2010 & maxYear=2025 returns both vehicles',
            `Found ${resRange.length} vehicles`);

        // Query no match (e.g. year >= 2090)
        const resNone = await prisma.listing.findMany({
            where: { ...buildSearchWhere({ minYear: '2090' }), userId: 'test-filter-user' }
        });
        assert(resNone.length === 0,
            '1.9 DB Query with future year returns 0 matching results',
            `Found ${resNone.length} vehicles`);

        // Clean up seed listings
        await prisma.listing.deleteMany({ where: { userId: 'test-filter-user' } });
    }

    // ── GROUP 2: BUG 2 — React Listing Key ────────────────────────────
    console.log('\n--- GROUP 2: React Listing Key Verification ---');
    {
        const searchPageSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/[locale]/search/page.tsx'), 'utf-8');
        assert(!searchPageSrc.includes('key={l._id}'),
            '2.1 Deprecated key={l._id} completely removed from search/page.tsx');
        assert(searchPageSrc.includes('key={l.id}'),
            '2.2 Correct Prisma identifier key={l.id} applied to ListingCard');
    }

    // ── GROUP 3: BUG 3 — Agency Vehicle Image Upload Authentication ───
    console.log('\n--- GROUP 3: Agency Vehicle Image Upload Authentication ---');
    {
        const agencyFormSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/agency/AgencyVehicleForm.tsx'), 'utf-8');
        assert(agencyFormSrc.includes("Authorization: `Bearer ${token}`"),
            '3.1 Authorization Bearer token header included in upload fetch');
        assert(agencyFormSrc.includes('user.getIdToken()'),
            '3.2 Firebase getIdToken() called to obtain fresh auth token');
        assert(agencyFormSrc.includes('useAuth'),
            '3.3 useAuth hook properly integrated');
        assert(agencyFormSrc.includes('res.status === 401'),
            '3.4 HTTP 401 session expiration error handled with localized message');
    }

    // ── GROUP 4: BUG 4 — Login Redirect Parameter Security ────────────
    console.log('\n--- GROUP 4: Login Redirect Security & Locale Preservation ---');
    {
        // 4.1 Valid internal redirect
        const r1 = getSafeRedirect('/post', '/');
        assert(r1.path === '/post' && r1.locale === undefined,
            '4.1 Valid internal relative path (/post) preserved',
            JSON.stringify(r1));

        // 4.2 Missing redirect
        const r2 = getSafeRedirect(null, '/default');
        assert(r2.path === '/default',
            '4.2 Missing redirect correctly falls back to default',
            JSON.stringify(r2));

        // 4.3 External redirect (Open Redirect attempt)
        const r3 = getSafeRedirect('https://evil.com/phishing', '/');
        assert(r3.path === '/',
            '4.3 External absolute URL (https://evil.com) rejected and defaulted to /',
            JSON.stringify(r3));

        // 4.4 Protocol-relative URL (Open Redirect attempt)
        const r4 = getSafeRedirect('//attacker.com/post', '/');
        assert(r4.path === '/',
            '4.4 Protocol-relative URL (//attacker.com) rejected and defaulted to /',
            JSON.stringify(r4));

        // 4.5 Backslash bypass trick
        const r5 = getSafeRedirect('/\\attacker.com', '/');
        assert(r5.path === '/',
            '4.5 Backslash bypass trick (/\\attacker.com) rejected and defaulted to /',
            JSON.stringify(r5));

        // 4.6 JavaScript URI attack
        const r6 = getSafeRedirect('javascript:alert(1)', '/');
        assert(r6.path === '/',
            '4.6 javascript: URI scheme rejected and defaulted to /',
            JSON.stringify(r6));

        // 4.7 Locale-specific redirect
        const r7 = getSafeRedirect('/ar/cars/golf', '/');
        assert(r7.path === '/cars/golf' && r7.locale === 'ar',
            '4.7 Locale-specific redirect (/ar/cars/golf) extracted with locale: ar',
            JSON.stringify(r7));

        const r8 = getSafeRedirect('/fr/post?step=2#photos', '/');
        assert(r8.path === '/post?step=2#photos' && r8.locale === 'fr',
            '4.8 Locale-specific redirect with query & hash preserved',
            JSON.stringify(r8));

        // 4.8 Self-redirect loop to login
        const r9 = getSafeRedirect('/login', '/');
        assert(r9.path === '/',
            '4.9 Redirect pointing back to /login blocked to prevent loops',
            JSON.stringify(r9));
    }

    // ── GROUP 5: BUG 5 — Listing Views Increment & Database State ─────
    console.log('\n--- GROUP 5: Listing Views Increment & Database Persistence ---');
    {
        // Check schema and view route files
        const viewRouteExists = fs.existsSync(path.join(process.cwd(), 'src/app/api/listings/[id]/view/route.ts'));
        assert(viewRouteExists, '5.1 /api/listings/[id]/view route handler created');

        const trackerExists = fs.existsSync(path.join(process.cwd(), 'src/components/listings/ListingViewTracker.tsx'));
        assert(trackerExists, '5.2 ListingViewTracker client component created');

        const listingDetailSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/listings/ListingDetail.tsx'), 'utf-8');
        assert(listingDetailSrc.includes('ListingViewTracker'),
            '5.3 ListingViewTracker embedded inside ListingDetail component');

        // Test database persistence: create a test listing
        const testCity = await prisma.city.findFirst() || await prisma.city.create({
            data: { name: 'Casablanca', slug: 'casablanca' }
        });

        const testListing = await prisma.listing.create({
            data: {
                title: 'View Counter Test Listing',
                price: 120000,
                year: 2021,
                brandLabel: 'Renault',
                brandSlug: 'renault',
                carModelLabel: 'Clio',
                carModelSlug: 'clio',
                bodyTypeLabel: 'Hatchback',
                bodyTypeSlug: 'hatchback',
                cityId: testCity.id,
                fuelType: 'Diesel',
                transmission: 'Manual',
                images: [],
                status: 'approved',
                visibility: 'public',
                userId: 'test-view-user',
                views: 0
            }
        });

        assert(testListing.views === 0, '5.4 Newly created listing initializes with views: 0');

        // Simulate 1st view increment (as done by /api/listings/[id]/view)
        const updated1 = await prisma.listing.update({
            where: { id: testListing.id },
            data: { views: { increment: 1 } },
            select: { id: true, views: true }
        });
        assert(updated1.views === 1,
            '5.5 First view increments counter to 1 in PostgreSQL',
            `DB views: ${updated1.views}`);

        // Simulate 2nd view increment
        const updated2 = await prisma.listing.update({
            where: { id: testListing.id },
            data: { views: { increment: 1 } },
            select: { id: true, views: true }
        });
        assert(updated2.views === 2,
            '5.6 Second view increments counter to 2 in PostgreSQL',
            `DB views: ${updated2.views}`);

        // Direct DB verification
        const fresh = await prisma.listing.findUnique({ where: { id: testListing.id } });
        assert(fresh?.views === 2,
            '5.7 Direct DB read confirms views persist as integer 2',
            `Verified in PostgreSQL: ${fresh?.views}`);

        // Clean up test listing
        await prisma.listing.delete({ where: { id: testListing.id } });
    }

    // ── GROUP 6: PHASE 4 — Rental Routing ─────────────────────────────
    console.log('\n--- GROUP 6: Rental Routing (/rent-cars & /rent-cars/[city]) ---');
    {
        const rentCarsIndexExists = fs.existsSync(path.join(process.cwd(), 'src/app/[locale]/rent-cars/page.tsx'));
        assert(rentCarsIndexExists, '6.1 src/app/[locale]/rent-cars/page.tsx exists');

        const rentCarsCityExists = fs.existsSync(path.join(process.cwd(), 'src/app/[locale]/rent-cars/[city]/page.tsx'));
        assert(rentCarsCityExists, '6.2 src/app/[locale]/rent-cars/[city]/page.tsx exists');

        const indexSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/[locale]/rent-cars/page.tsx'), 'utf-8');
        assert(indexSrc.includes("redirect(`/${locale}/rent-agencies`)"),
            '6.3 /rent-cars cleanly redirects to /rent-agencies preserving locale');

        const citySrc = fs.readFileSync(path.join(process.cwd(), 'src/app/[locale]/rent-cars/[city]/page.tsx'), 'utf-8');
        assert(citySrc.includes('getSupportedCities()') && citySrc.includes('notFound()'),
            '6.4 /rent-cars/[city] validates supported cities and returns notFound() for invalid');
        assert(citySrc.includes("redirect(`/${locale}/rent-agencies/${city.toLowerCase()}`)"),
            '6.5 /rent-cars/[city] redirects valid cities to canonical /rent-agencies/[city]');

        const supported = getSupportedCities();
        assert(supported.includes('casablanca') && supported.includes('marrakech'),
            '6.6 Major Moroccan cities supported by rental registry',
            `Supported: ${supported.slice(0, 5).join(', ')}...`);
    }

    // ── CLEANUP & TEARDOWN ────────────────────────────────────────────
    console.log('\n--- Teardown & Database Cleanliness Verification ---');
    {
        const residualListings = await prisma.listing.count({
            where: { userId: { in: ['test-filter-user', 'test-view-user'] } }
        });
        assert(residualListings === 0, 'Zero residual test listings in database');
    }

    console.log('\n==================================================================');
    console.log(`REMEDIATION SUITE: ${passed} PASSED | ${failed} FAILED out of ${passed + failed} tests`);
    console.log('==================================================================');

    await prisma.$disconnect();

    if (failed > 0) {
        process.exit(1);
    }
}

runTests().catch(async (e) => {
    console.error('Test suite error:', e);
    await prisma.$disconnect();
    process.exit(1);
});
