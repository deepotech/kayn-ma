/**
 * rent-agencies-route.test.ts
 *
 * Focused regression tests for GET /api/rent-agencies (Batch C3).
 * Uses Node.js built-in module hooks to mock '@/lib/db' with an in-memory dataset
 * so the real route handler executes without a live database.
 *
 * Run with:
 *   node --experimental-strip-types src/tests/rent-agencies-route.test.ts
 */

import * as assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MOCK_DB_SPECIFIER = 'mock://rent-agencies-db';

const SENSITIVE_FIELDS = [
    'ownerId',
    'claimPhone',
    'claimNotes',
    'verificationMethod',
    'verificationStatus',
    'claimed',
    'claimedAt',
    'verifiedAt',
    'source',
    'status',
    'views',
    'whatsappClicks',
    'callClicks',
    'createdAt',
    'updatedAt',
    'cityId',
] as const;

const REQUIRED_PUBLIC_FIELDS = [
    'id',
    'name',
    'slug',
    'address',
    'phone',
    'whatsapp',
    'email',
    'website',
    'description',
    'logo',
    'coverPhoto',
    'lat',
    'lng',
    'rating',
    'reviewsCount',
    'photos',
    'mixedServices',
    'noDeposit',
    'priceLevel',
    'openingHours',
    'city',
    'categories',
] as const;

const SAMPLE_BUSINESSES = [
    {
        id: 'ag-active-1',
        name: 'Atlas Rent Car',
        slug: 'atlas-rent-car',
        cityId: 'city-1',
        address: '123 Avenue Mohammed V',
        phone: '+212600000001',
        whatsapp: '+212600000001',
        email: 'contact@atlasrent.ma',
        website: 'https://atlasrent.ma',
        description: 'Top agency in Marrakech',
        logo: 'https://cdn.example.com/logo1.png',
        coverPhoto: 'https://cdn.example.com/cover1.png',
        lat: 31.6295,
        lng: -7.9811,
        rating: 4.8,
        reviewsCount: 120,
        photos: ['https://cdn.example.com/p1.png'],
        mixedServices: false,
        noDeposit: true,
        priceLevel: 'standard',
        openingHours: [{ day: 'Mon', hours: '09:00-18:00' }],
        // Sensitive / internal fields
        source: 'manual',
        status: 'active',
        claimed: true,
        ownerId: 'user-owner-1',
        verificationStatus: 'VERIFIED',
        claimedAt: new Date('2025-01-01T00:00:00Z'),
        verifiedAt: new Date('2025-01-02T00:00:00Z'),
        verificationMethod: 'phone',
        claimPhone: '+212699999999',
        claimNotes: 'Internal admin verification note',
        views: 500,
        whatsappClicks: 40,
        callClicks: 25,
        createdAt: new Date('2025-01-01T00:00:00Z'),
        updatedAt: new Date('2025-01-03T00:00:00Z'),
        city: { id: 'city-1', name: 'Marrakech', slug: 'marrakech', lat: 31.6, lng: -7.9 },
        categories: [
            {
                businessId: 'ag-active-1',
                categoryId: 'cat-1',
                category: { id: 'cat-1', name: 'Car Rental', slug: 'car-rental' },
            },
        ],
    },
    {
        id: 'ag-active-2',
        name: 'Casa Luxury Cars',
        slug: 'casa-luxury-cars',
        cityId: 'city-2',
        address: '45 Boulevard Anfa',
        phone: '+212600000002',
        whatsapp: null,
        email: null,
        website: null,
        description: null,
        logo: null,
        coverPhoto: null,
        lat: 33.5731,
        lng: -7.5898,
        rating: 4.2,
        reviewsCount: 30,
        photos: [],
        mixedServices: false,
        noDeposit: false,
        priceLevel: 'luxury',
        openingHours: null,
        source: 'apify',
        status: 'active',
        claimed: false,
        ownerId: null,
        verificationStatus: 'UNVERIFIED',
        claimedAt: null,
        verifiedAt: null,
        verificationMethod: null,
        claimPhone: null,
        claimNotes: null,
        views: 100,
        whatsappClicks: 5,
        callClicks: 2,
        createdAt: new Date('2025-01-01T00:00:00Z'),
        updatedAt: new Date('2025-01-01T00:00:00Z'),
        city: { id: 'city-2', name: 'Casablanca', slug: 'casablanca', lat: 33.5, lng: -7.5 },
        categories: [],
    },
    {
        id: 'ag-pending',
        name: 'Pending Agency',
        slug: 'pending-agency',
        cityId: 'city-1',
        address: 'Pending St',
        phone: '+212600000003',
        whatsapp: null,
        email: null,
        website: null,
        description: null,
        logo: null,
        coverPhoto: null,
        lat: null,
        lng: null,
        rating: 5.0,
        reviewsCount: 10,
        photos: [],
        mixedServices: false,
        noDeposit: false,
        priceLevel: null,
        openingHours: null,
        source: 'manual',
        status: 'pending',
        claimed: true,
        ownerId: 'user-pending',
        verificationStatus: 'PENDING',
        claimedAt: new Date(),
        verifiedAt: null,
        verificationMethod: 'admin_manual',
        claimPhone: '+212688888888',
        claimNotes: 'Awaiting review',
        views: 0,
        whatsappClicks: 0,
        callClicks: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
        city: { id: 'city-1', name: 'Marrakech', slug: 'marrakech', lat: 31.6, lng: -7.9 },
        categories: [],
    },
    {
        id: 'ag-suspended',
        name: 'Suspended Agency',
        slug: 'suspended-agency',
        cityId: 'city-1',
        address: 'Suspended St',
        phone: null,
        whatsapp: null,
        email: null,
        website: null,
        description: null,
        logo: null,
        coverPhoto: null,
        lat: null,
        lng: null,
        rating: 4.9,
        reviewsCount: 50,
        photos: [],
        mixedServices: false,
        noDeposit: false,
        priceLevel: null,
        openingHours: null,
        source: 'apify',
        status: 'suspended',
        claimed: false,
        ownerId: null,
        verificationStatus: 'UNVERIFIED',
        claimedAt: null,
        verifiedAt: null,
        verificationMethod: null,
        claimPhone: null,
        claimNotes: 'Suspended for policy violation',
        views: 10,
        whatsappClicks: 0,
        callClicks: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
        city: { id: 'city-1', name: 'Marrakech', slug: 'marrakech', lat: 31.6, lng: -7.9 },
        categories: [],
    },
    {
        id: 'ag-rejected',
        name: 'Rejected Agency',
        slug: 'rejected-agency',
        cityId: 'city-1',
        address: 'Rejected St',
        phone: null,
        whatsapp: null,
        email: null,
        website: null,
        description: null,
        logo: null,
        coverPhoto: null,
        lat: null,
        lng: null,
        rating: 4.5,
        reviewsCount: 5,
        photos: [],
        mixedServices: false,
        noDeposit: false,
        priceLevel: null,
        openingHours: null,
        source: 'manual',
        status: 'rejected',
        claimed: true,
        ownerId: 'user-rejected',
        verificationStatus: 'REJECTED',
        claimedAt: new Date(),
        verifiedAt: null,
        verificationMethod: 'admin_manual',
        claimPhone: '+212677777777',
        claimNotes: 'Rejected duplicate',
        views: 0,
        whatsappClicks: 0,
        callClicks: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
        city: { id: 'city-1', name: 'Marrakech', slug: 'marrakech', lat: 31.6, lng: -7.9 },
        categories: [],
    },
];

let lastFindManyArgs: any = null;
let mockDataset: any[] = SAMPLE_BUSINESSES;

function applySelect(row: any, select: Record<string, any>): any {
    if (!select) return { ...row };
    const out: Record<string, any> = {};
    for (const [key, spec] of Object.entries(select)) {
        if (!spec) continue;
        if (spec === true) {
            out[key] = row[key];
        } else if (typeof spec === 'object' && spec.select) {
            if (Array.isArray(row[key])) {
                out[key] = row[key].map((item: any) => applySelect(item, spec.select));
            } else if (row[key] && typeof row[key] === 'object') {
                out[key] = applySelect(row[key], spec.select);
            } else {
                out[key] = row[key];
            }
        }
    }
    return out;
}

(globalThis as any).__mockPrismaRentAgencies = {
    business: {
        findMany: async (args: any) => {
            lastFindManyArgs = args;
            const where = args?.where || {};
            let results = mockDataset.filter((b) => {
                if (where.status !== undefined && b.status !== where.status) {
                    return false;
                }
                if (where.city?.slug !== undefined && b.city?.slug !== where.city.slug) {
                    return false;
                }
                if (where.rating?.gte !== undefined && (b.rating ?? -1) < where.rating.gte) {
                    return false;
                }
                if (where.name?.contains !== undefined) {
                    const needle = String(where.name.contains).toLowerCase();
                    if (!String(b.name).toLowerCase().includes(needle)) {
                        return false;
                    }
                }
                return true;
            });

            if (typeof args?.take === 'number') {
                results = results.slice(0, args.take);
            }

            if (args?.select) {
                return results.map((r) => applySelect(r, args.select));
            }
            return results;
        },
    },
};

(nodeModule as any).registerHooks({
    resolve(specifier: string, context: any, nextResolve: any) {
        if (specifier === '@/lib/db') {
            return { url: MOCK_DB_SPECIFIER, shortCircuit: true };
        }
        if (specifier === 'next/server') {
            const nextServerPath = path.resolve(process.cwd(), 'node_modules/next/server.js');
            return { url: pathToFileURL(nextServerPath).href, shortCircuit: true };
        }
        return nextResolve(specifier, context);
    },
    load(url: string, context: any, nextLoad: any) {
        if (url === MOCK_DB_SPECIFIER) {
            return {
                format: 'module',
                shortCircuit: true,
                source: 'export default globalThis.__mockPrismaRentAgencies;',
            };
        }
        return nextLoad(url, context);
    },
});

async function main() {
    const { NextRequest } = await import('next/server');
    const routeModulePath = '../app/api/rent-agencies/route.ts';
    const { GET } = await import(routeModulePath);

    function makeReq(query = '') {
        const url = query
            ? `http://localhost:3000/api/rent-agencies?${query}`
            : 'http://localhost:3000/api/rent-agencies';
        return new NextRequest(url);
    }

    let passed = 0;
    let failed = 0;

    async function test(name: string, fn: () => Promise<void> | void) {
        mockDataset = SAMPLE_BUSINESSES;
        lastFindManyArgs = null;
        try {
            await fn();
            console.log(`  ✓ ${name}`);
            passed++;
        } catch (err) {
            console.error(`  ✗ ${name}`);
            console.error(err);
            failed++;
        }
    }

    console.log('\nRunning C3 Rent Agencies API tests...');

    await test('1 & 2. Only active agencies are returned; pending, suspended, and rejected are excluded', async () => {
        const res = await GET(makeReq());
        assert.equal(res.status, 200);
        assert.equal(lastFindManyArgs.where.status, 'active');

        const body = await res.json();
        assert.equal(body.length, 2);
        assert.deepEqual(
            body.map((a: any) => a.id),
            ['ag-active-1', 'ag-active-2']
        );
    });

    await test('3. Sensitive fields are absent from select and every public result', async () => {
        const res = await GET(makeReq());
        assert.equal(res.status, 200);
        assert.ok(lastFindManyArgs.select, 'Expected explicit select');
        assert.equal(lastFindManyArgs.include, undefined, 'Expected no include');

        const body = await res.json();
        assert.ok(body.length > 0);
        for (const agency of body) {
            for (const field of SENSITIVE_FIELDS) {
                assert.equal(
                    Object.prototype.hasOwnProperty.call(agency, field),
                    false,
                    `Sensitive field "${field}" must not be present`
                );
            }
        }
    });

    await test('4. All required public fields and relation shapes remain available', async () => {
        const res = await GET(makeReq('city=marrakech'));
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.length, 1);
        const agency = body[0];

        for (const field of REQUIRED_PUBLIC_FIELDS) {
            assert.equal(
                Object.prototype.hasOwnProperty.call(agency, field),
                true,
                `Required public field "${field}" must be present`
            );
        }

        assert.deepEqual(agency.city, { name: 'Marrakech', slug: 'marrakech' });
        assert.deepEqual(agency.categories, [
            { category: { name: 'Car Rental', slug: 'car-rental' } },
        ]);
    });

    await test('5. Missing limit defaults to 50', async () => {
        const res = await GET(makeReq());
        assert.equal(res.status, 200);
        assert.equal(lastFindManyArgs.take, 50);
    });

    await test('6. Limits 1 and 100 work', async () => {
        const res1 = await GET(makeReq('limit=1'));
        assert.equal(res1.status, 200);
        assert.equal(lastFindManyArgs.take, 1);
        const body1 = await res1.json();
        assert.equal(body1.length, 1);

        const res100 = await GET(makeReq('limit=100'));
        assert.equal(res100.status, 200);
        assert.equal(lastFindManyArgs.take, 100);
    });

    await test('7. Invalid limits (0, -1, 1.5, abc, 10abc) are rejected with HTTP 400', async () => {
        for (const badLimit of ['0', '-1', '1.5', 'abc', '10abc']) {
            const res = await GET(makeReq(`limit=${encodeURIComponent(badLimit)}`));
            assert.equal(res.status, 400, `Expected 400 for limit=${badLimit}`);
            assert.equal(lastFindManyArgs, null, `DB should not be queried for limit=${badLimit}`);
        }
    });

    await test('8. Very large limits are capped at 100 records', async () => {
        mockDataset = Array.from({ length: 150 }, (_, i) => ({
            ...SAMPLE_BUSINESSES[0],
            id: `ag-${i}`,
            slug: `ag-${i}`,
        }));

        const res = await GET(makeReq('limit=999999'));
        assert.equal(res.status, 200);
        assert.equal(lastFindManyArgs.take, 100);
        const body = await res.json();
        assert.equal(body.length, 100);
    });

    await test('9. Invalid ratings and ratings outside 0-5 are rejected with HTTP 400', async () => {
        for (const badRating of ['abc', '10abc', 'NaN', 'Infinity', '-0.1', '5.1', '10']) {
            const res = await GET(makeReq(`rating=${encodeURIComponent(badRating)}`));
            assert.equal(res.status, 400, `Expected 400 for rating=${badRating}`);
            assert.equal(lastFindManyArgs, null, `DB should not be queried for rating=${badRating}`);
        }
    });

    await test('10. Search whitespace is trimmed/ignored and >100 chars is rejected with HTTP 400', async () => {
        const resEmpty = await GET(makeReq('search=%20%20%20'));
        assert.equal(resEmpty.status, 200);
        assert.equal(lastFindManyArgs.where.name, undefined);

        const resTrimmed = await GET(makeReq('search=%20%20atlas%20%20'));
        assert.equal(resTrimmed.status, 200);
        assert.deepEqual(lastFindManyArgs.where.name, {
            contains: 'atlas',
            mode: 'insensitive',
        });

        lastFindManyArgs = null;
        const longSearch = 'a'.repeat(101);
        const resTooLong = await GET(makeReq(`search=${longSearch}`));
        assert.equal(resTooLong.status, 400);
        assert.equal(lastFindManyArgs, null);
    });

    await test('11. Existing city, search, and rating filtering works together', async () => {
        const res = await GET(makeReq('city=%20Marrakech%20&rating=4.5&search=Atlas'));
        assert.equal(res.status, 200);
        assert.deepEqual(lastFindManyArgs.where, {
            status: 'active',
            city: { slug: 'marrakech' },
            rating: { gte: 4.5 },
            name: { contains: 'Atlas', mode: 'insensitive' },
        });

        const body = await res.json();
        assert.equal(body.length, 1);
        assert.equal(body[0].id, 'ag-active-1');
    });

    console.log(`\nResults: ${passed} passed, ${failed} failed\n`);
    if (failed > 0) {
        process.exit(1);
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
