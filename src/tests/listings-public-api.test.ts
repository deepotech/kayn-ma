/**
 * listings-public-api.test.ts
 *
 * Focused regression tests for GET /api/listings and GET /api/listings/[id] (Batch C4).
 * Uses Node.js built-in module hooks to mock '@/lib/db' with an in-memory dataset
 * so the real route handlers execute without a live database.
 *
 * Run with:
 *   node --experimental-strip-types src/tests/listings-public-api.test.ts
 */

import * as assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MOCK_DB_SPECIFIER = 'mock://listings-public-db';
const MOCK_AUTH_SPECIFIER = 'mock://listings-public-auth';
const MOCK_CREATE_SERVICE_SPECIFIER = 'mock://listings-public-create-service';
const MOCK_FEATURE_GUARD_SPECIFIER = 'mock://listings-public-feature-guard';
const MOCK_NEXT_CACHE_SPECIFIER = 'mock://listings-public-next-cache';

const SENSITIVE_LISTING_FIELDS = [
    'moderatedBy',
    'rejectionReason',
    'isReported',
    'reportsCount',
    'lastModeratedAt',
    'userId',
    'status',
    'visibility',
    'whatsappClicks',
    'callClicks',
    'cityId',
    'updatedAt',
] as const;

const SENSITIVE_CITY_FIELDS = ['id', 'lat', 'lng', 'createdAt', 'updatedAt'] as const;

const REQUIRED_PUBLIC_FIELDS = [
    'id',
    'purpose',
    'adType',
    'condition',
    'sellerType',
    'title',
    'description',
    'price',
    'pricePeriod',
    'currency',
    'brandLabel',
    'brandSlug',
    'carModelLabel',
    'carModelSlug',
    'bodyTypeLabel',
    'bodyTypeSlug',
    'year',
    'mileage',
    'fuelType',
    'transmission',
    'images',
    'phone',
    'whatsapp',
    'sellerName',
    'agencyName',
    'isAgencyVerified',
    'isFeatured',
    'marketPrice',
    'views',
    'publishedAt',
    'createdAt',
    'city',
] as const;

const SAMPLE_LISTINGS = [
    {
        id: 'listing-approved-sale',
        purpose: 'sale',
        adType: 'sale',
        condition: 'used',
        sellerType: 'individual',
        title: 'Dacia Duster 2022',
        description: 'Clean car in Casablanca',
        price: 165000,
        pricePeriod: null,
        currency: 'MAD',
        brandLabel: 'Dacia',
        brandSlug: 'dacia',
        carModelLabel: 'Duster',
        carModelSlug: 'duster',
        cityId: 'city-casa',
        bodyTypeLabel: 'SUV',
        bodyTypeSlug: 'suv',
        year: 2022,
        mileage: 45000,
        fuelType: 'Diesel',
        transmission: 'Manual',
        images: [{ url: 'https://cdn.example.com/duster.jpg', publicId: 'duster-1' }],
        status: 'approved',
        visibility: 'public',
        isReported: false,
        reportsCount: 0,
        moderatedBy: 'admin@kayn.ma',
        lastModeratedAt: new Date('2025-02-01T10:00:00Z'),
        rejectionReason: null,
        phone: '+212600000010',
        whatsapp: '+212600000010',
        userId: 'firebase-uid-owner-1',
        sellerName: 'Karim',
        agencyName: null,
        isAgencyVerified: false,
        isFeatured: true,
        marketPrice: 170000,
        views: 120,
        whatsappClicks: 9,
        callClicks: 4,
        publishedAt: new Date('2025-02-01T10:05:00Z'),
        createdAt: new Date('2025-02-01T09:00:00Z'),
        updatedAt: new Date('2025-02-02T12:00:00Z'),
        city: {
            id: 'city-casa',
            name: 'Casablanca',
            slug: 'casablanca',
            lat: 33.5731,
            lng: -7.5898,
            createdAt: new Date('2025-01-01T00:00:00Z'),
            updatedAt: new Date('2025-01-01T00:00:00Z'),
        },
    },
    {
        id: 'listing-approved-rent',
        purpose: 'rent',
        adType: 'rental',
        condition: 'new',
        sellerType: 'agency',
        title: 'Renault Clio 5',
        description: 'Daily rental in Marrakech',
        price: 300,
        pricePeriod: 'day',
        currency: 'MAD',
        brandLabel: 'Renault',
        brandSlug: 'renault',
        carModelLabel: 'Clio',
        carModelSlug: 'clio',
        cityId: 'city-marrakech',
        bodyTypeLabel: 'Hatchback',
        bodyTypeSlug: 'hatchback',
        year: 2024,
        mileage: 12000,
        fuelType: 'Diesel',
        transmission: 'Automatic',
        images: [{ url: 'https://cdn.example.com/clio.jpg', publicId: 'clio-1' }],
        status: 'approved',
        visibility: 'public',
        isReported: true,
        reportsCount: 2,
        moderatedBy: 'mod@kayn.ma',
        lastModeratedAt: new Date('2025-02-03T10:00:00Z'),
        rejectionReason: 'Internal note',
        phone: '+212600000020',
        whatsapp: '+212600000020',
        userId: 'firebase-uid-owner-2',
        sellerName: null,
        agencyName: 'Atlas Rent',
        isAgencyVerified: true,
        isFeatured: false,
        marketPrice: null,
        views: 85,
        whatsappClicks: 15,
        callClicks: 7,
        publishedAt: new Date('2025-02-03T10:05:00Z'),
        createdAt: new Date('2025-02-03T09:00:00Z'),
        updatedAt: new Date('2025-02-03T12:00:00Z'),
        city: {
            id: 'city-marrakech',
            name: 'Marrakech',
            slug: 'marrakech',
            lat: 31.6295,
            lng: -7.9811,
            createdAt: new Date('2025-01-01T00:00:00Z'),
            updatedAt: new Date('2025-01-01T00:00:00Z'),
        },
    },
    {
        id: 'listing-pending',
        purpose: 'sale',
        adType: 'sale',
        condition: 'used',
        sellerType: 'individual',
        title: 'Pending Car',
        description: 'Should not be public',
        price: 90000,
        pricePeriod: null,
        currency: 'MAD',
        brandLabel: 'Peugeot',
        brandSlug: 'peugeot',
        carModelLabel: '208',
        carModelSlug: '208',
        cityId: 'city-casa',
        bodyTypeLabel: 'Hatchback',
        bodyTypeSlug: 'hatchback',
        year: 2020,
        mileage: 60000,
        fuelType: 'Petrol',
        transmission: 'Manual',
        images: [],
        status: 'pending_review',
        visibility: 'public',
        isReported: false,
        reportsCount: 0,
        moderatedBy: null,
        lastModeratedAt: null,
        rejectionReason: null,
        phone: '+212600000030',
        whatsapp: null,
        userId: 'firebase-uid-owner-3',
        sellerName: 'Test',
        agencyName: null,
        isAgencyVerified: false,
        isFeatured: false,
        marketPrice: null,
        views: 0,
        whatsappClicks: 0,
        callClicks: 0,
        publishedAt: null,
        createdAt: new Date('2025-02-04T09:00:00Z'),
        updatedAt: new Date('2025-02-04T09:00:00Z'),
        city: {
            id: 'city-casa',
            name: 'Casablanca',
            slug: 'casablanca',
            lat: 33.5731,
            lng: -7.5898,
            createdAt: new Date('2025-01-01T00:00:00Z'),
            updatedAt: new Date('2025-01-01T00:00:00Z'),
        },
    },
    {
        id: 'listing-hidden',
        purpose: 'sale',
        adType: 'sale',
        condition: 'used',
        sellerType: 'individual',
        title: 'Hidden Car',
        description: 'Hidden by moderation',
        price: 110000,
        pricePeriod: null,
        currency: 'MAD',
        brandLabel: 'Peugeot',
        brandSlug: 'peugeot',
        carModelLabel: '308',
        carModelSlug: '308',
        cityId: 'city-casa',
        bodyTypeLabel: 'Hatchback',
        bodyTypeSlug: 'hatchback',
        year: 2021,
        mileage: 50000,
        fuelType: 'Diesel',
        transmission: 'Manual',
        images: [],
        status: 'approved',
        visibility: 'hidden',
        isReported: true,
        reportsCount: 5,
        moderatedBy: 'admin@kayn.ma',
        lastModeratedAt: new Date('2025-02-04T10:00:00Z'),
        rejectionReason: 'Hidden for spam',
        phone: '+212600000040',
        whatsapp: null,
        userId: 'firebase-uid-owner-4',
        sellerName: 'Hidden',
        agencyName: null,
        isAgencyVerified: false,
        isFeatured: false,
        marketPrice: null,
        views: 10,
        whatsappClicks: 0,
        callClicks: 0,
        publishedAt: null,
        createdAt: new Date('2025-02-04T09:00:00Z'),
        updatedAt: new Date('2025-02-04T09:00:00Z'),
        city: {
            id: 'city-casa',
            name: 'Casablanca',
            slug: 'casablanca',
            lat: 33.5731,
            lng: -7.5898,
            createdAt: new Date('2025-01-01T00:00:00Z'),
            updatedAt: new Date('2025-01-01T00:00:00Z'),
        },
    },
    {
        id: 'listing-rejected',
        purpose: 'sale',
        adType: 'sale',
        condition: 'used',
        sellerType: 'individual',
        title: 'Rejected Car',
        description: 'Rejected',
        price: 80000,
        pricePeriod: null,
        currency: 'MAD',
        brandLabel: 'Fiat',
        brandSlug: 'fiat',
        carModelLabel: '500',
        carModelSlug: '500',
        cityId: 'city-casa',
        bodyTypeLabel: 'Hatchback',
        bodyTypeSlug: 'hatchback',
        year: 2019,
        mileage: 70000,
        fuelType: 'Petrol',
        transmission: 'Manual',
        images: [],
        status: 'rejected',
        visibility: 'hidden',
        isReported: false,
        reportsCount: 0,
        moderatedBy: 'admin@kayn.ma',
        lastModeratedAt: new Date('2025-02-04T11:00:00Z'),
        rejectionReason: 'Invalid photos',
        phone: '+212600000050',
        whatsapp: null,
        userId: 'firebase-uid-owner-5',
        sellerName: 'Rejected',
        agencyName: null,
        isAgencyVerified: false,
        isFeatured: false,
        marketPrice: null,
        views: 0,
        whatsappClicks: 0,
        callClicks: 0,
        publishedAt: null,
        createdAt: new Date('2025-02-04T09:00:00Z'),
        updatedAt: new Date('2025-02-04T09:00:00Z'),
        city: {
            id: 'city-casa',
            name: 'Casablanca',
            slug: 'casablanca',
            lat: 33.5731,
            lng: -7.5898,
            createdAt: new Date('2025-01-01T00:00:00Z'),
            updatedAt: new Date('2025-01-01T00:00:00Z'),
        },
    },
];

let lastFindManyArgs: any = null;
let lastFindFirstArgs: any = null;
let lastCountArgs: any = null;

function applySelect(row: any, select: Record<string, any>): any {
    if (!select) return { ...row };
    const out: Record<string, any> = {};
    for (const [key, spec] of Object.entries(select)) {
        if (!spec) continue;
        if (spec === true) {
            out[key] = row[key];
        } else if (typeof spec === 'object' && spec.select) {
            if (row[key] && typeof row[key] === 'object') {
                out[key] = applySelect(row[key], spec.select);
            } else {
                out[key] = row[key];
            }
        }
    }
    return out;
}

function filterListings(where: any = {}) {
    return SAMPLE_LISTINGS.filter((item) => {
        if (where.id !== undefined && item.id !== where.id) return false;
        if (where.status !== undefined && item.status !== where.status) return false;
        if (where.visibility !== undefined && item.visibility !== where.visibility) return false;
        if (Array.isArray(where.OR)) {
            const matched = where.OR.some((cond: any) => {
                if (cond.purpose !== undefined && item.purpose === cond.purpose) return true;
                if (cond.adType !== undefined && item.adType === cond.adType) return true;
                return false;
            });
            if (!matched) return false;
        }
        return true;
    });
}

(globalThis as any).__mockPrismaListingsPublic = {
    listing: {
        findMany: async (args: any) => {
            lastFindManyArgs = args;
            let rows = filterListings(args?.where);
            if (typeof args?.skip === 'number') {
                rows = rows.slice(args.skip);
            }
            if (typeof args?.take === 'number') {
                rows = rows.slice(0, args.take);
            }
            return args?.select ? rows.map((r) => applySelect(r, args.select)) : rows;
        },
        count: async (args: any) => {
            lastCountArgs = args;
            return filterListings(args?.where).length;
        },
        findFirst: async (args: any) => {
            lastFindFirstArgs = args;
            const rows = filterListings(args?.where);
            if (rows.length === 0) return null;
            return args?.select ? applySelect(rows[0], args.select) : rows[0];
        },
    },
};

function resolveTsFile(basePath: string): string {
    if (fs.existsSync(basePath) && fs.statSync(basePath).isFile()) return basePath;
    if (fs.existsSync(`${basePath}.ts`)) return `${basePath}.ts`;
    if (fs.existsSync(path.join(basePath, 'index.ts'))) return path.join(basePath, 'index.ts');
    return basePath;
}

(nodeModule as any).registerHooks({
    resolve(specifier: string, context: any, nextResolve: any) {
        if (specifier === '@/lib/db') return { url: MOCK_DB_SPECIFIER, shortCircuit: true };
        if (specifier === '@/lib/auth') return { url: MOCK_AUTH_SPECIFIER, shortCircuit: true };
        if (specifier === '@/lib/listings/create-listing-service') return { url: MOCK_CREATE_SERVICE_SPECIFIER, shortCircuit: true };
        if (specifier === '@/lib/import/feature-guard') return { url: MOCK_FEATURE_GUARD_SPECIFIER, shortCircuit: true };
        if (specifier === 'next/cache') return { url: MOCK_NEXT_CACHE_SPECIFIER, shortCircuit: true };
        if (specifier === 'next/server') {
            const nextServerPath = path.resolve(process.cwd(), 'node_modules/next/server.js');
            return { url: pathToFileURL(nextServerPath).href, shortCircuit: true };
        }
        if (specifier.startsWith('@/')) {
            const rel = specifier.slice(2);
            const target = resolveTsFile(path.resolve(process.cwd(), 'src', rel));
            return { url: pathToFileURL(target).href, shortCircuit: true };
        }
        return nextResolve(specifier, context);
    },
    load(url: string, context: any, nextLoad: any) {
        if (url === MOCK_DB_SPECIFIER) {
            return { format: 'module', shortCircuit: true, source: 'export default globalThis.__mockPrismaListingsPublic;' };
        }
        if (url === MOCK_AUTH_SPECIFIER) {
            return { format: 'module', shortCircuit: true, source: 'export async function verifyAuth(){return null;} export function getClientIp(){return "127.0.0.1";}' };
        }
        if (url === MOCK_CREATE_SERVICE_SPECIFIER) {
            return { format: 'module', shortCircuit: true, source: 'export async function validateAndCreateListing(){return {success:false};} export function checkRateLimit(){return true;}' };
        }
        if (url === MOCK_FEATURE_GUARD_SPECIFIER) {
            return { format: 'module', shortCircuit: true, source: 'export function isVehicleImportEnabled(){return false;} export async function checkImportedLock(){return {locked:false};}' };
        }
        if (url === MOCK_NEXT_CACHE_SPECIFIER) {
            return { format: 'module', shortCircuit: true, source: 'export function revalidatePath(){}' };
        }
        return nextLoad(url, context);
    },
});

async function main() {
    const { NextRequest } = await import('next/server');
    const collectionPath = '../app/api/listings/route.ts';
    const detailPath = '../app/api/listings/[id]/route.ts';
    const { GET: getCollection } = await import(collectionPath);
    const { GET: getDetail } = await import(detailPath);

    let passed = 0;
    let failed = 0;

    async function test(name: string, fn: () => Promise<void> | void) {
        lastFindManyArgs = null;
        lastFindFirstArgs = null;
        lastCountArgs = null;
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

    console.log('\nRunning C4 Public Listings API tests...');

    await test('1. Collection GET uses explicit select and never leaks sensitive/internal fields', async () => {
        const res = await getCollection(new NextRequest('http://localhost:3000/api/listings?purpose=all'));
        assert.equal(res.status, 200);
        assert.ok(lastFindManyArgs.select, 'Expected explicit select');
        assert.equal(lastFindManyArgs.include, undefined, 'Expected no include');

        const body = await res.json();
        assert.equal(body.success, true);
        assert.equal(body.data.length, 2);

        for (const item of body.data) {
            for (const field of SENSITIVE_LISTING_FIELDS) {
                assert.equal(
                    Object.prototype.hasOwnProperty.call(item, field),
                    false,
                    `Sensitive field "${field}" leaked in collection`
                );
            }
        }
    });

    await test('2. Collection GET preserves required public fields and formatted JSON shape', async () => {
        const res = await getCollection(new NextRequest('http://localhost:3000/api/listings?page=1&limit=8&purpose=all'));
        assert.equal(res.status, 200);
        const body = await res.json();

        assert.deepEqual(body.pagination, { total: 2, page: 1, limit: 8, pages: 1 });
        const item = body.data[0];

        for (const field of REQUIRED_PUBLIC_FIELDS) {
            assert.equal(
                Object.prototype.hasOwnProperty.call(item, field),
                true,
                `Required public field "${field}" missing in collection`
            );
        }

        assert.equal(item._id, 'listing-approved-sale');
        assert.equal(item.id, 'listing-approved-sale');
        assert.deepEqual(item.brand, { label: 'Dacia', slug: 'dacia' });
        assert.deepEqual(item.carModel, { label: 'Duster', slug: 'duster' });
        assert.deepEqual(item.city, { label: 'Casablanca', slug: 'casablanca' });
    });

    await test('3. Collection GET preserves existing purpose and status/visibility filters', async () => {
        const resRent = await getCollection(new NextRequest('http://localhost:3000/api/listings?purpose=rent'));
        assert.equal(resRent.status, 200);
        assert.equal(lastFindManyArgs.where.status, 'approved');
        assert.equal(lastFindManyArgs.where.visibility, 'public');
        assert.deepEqual(lastFindManyArgs.where.OR, [
            { purpose: 'rent' },
            { adType: 'rental' },
        ]);
        const rentBody = await resRent.json();
        assert.equal(rentBody.data.length, 1);
        assert.equal(rentBody.data[0].id, 'listing-approved-rent');
    });

    await test('4. Detail GET uses explicit select and never leaks sensitive listing or city fields', async () => {
        const res = await getDetail(
            new NextRequest('http://localhost:3000/api/listings/listing-approved-sale'),
            { params: { id: 'listing-approved-sale' } }
        );
        assert.equal(res.status, 200);
        assert.ok(lastFindFirstArgs.select, 'Expected explicit select');
        assert.equal(lastFindFirstArgs.include, undefined, 'Expected no include');

        const body = await res.json();
        assert.equal(body.success, true);
        const item = body.data;

        for (const field of SENSITIVE_LISTING_FIELDS) {
            assert.equal(
                Object.prototype.hasOwnProperty.call(item, field),
                false,
                `Sensitive field "${field}" leaked in detail`
            );
        }
        for (const cityField of SENSITIVE_CITY_FIELDS) {
            assert.equal(
                Object.prototype.hasOwnProperty.call(item.city, cityField),
                false,
                `Sensitive city field "${cityField}" leaked in detail`
            );
        }
    });

    await test('5. Detail GET preserves required public fields and { success: true, data } shape', async () => {
        const res = await getDetail(
            new NextRequest('http://localhost:3000/api/listings/listing-approved-rent'),
            { params: { id: 'listing-approved-rent' } }
        );
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.success, true);

        const item = body.data;
        for (const field of REQUIRED_PUBLIC_FIELDS) {
            assert.equal(
                Object.prototype.hasOwnProperty.call(item, field),
                true,
                `Required public field "${field}" missing in detail`
            );
        }
        assert.deepEqual(item.city, { name: 'Marrakech', slug: 'marrakech' });
    });

    await test('6. Detail GET returns 404 for non-existent, pending, hidden, or rejected listings', async () => {
        for (const blockedId of ['non-existent-id', 'listing-pending', 'listing-hidden', 'listing-rejected']) {
            const res = await getDetail(
                new NextRequest(`http://localhost:3000/api/listings/${blockedId}`),
                { params: { id: blockedId } }
            );
            assert.equal(res.status, 404, `Expected 404 for id=${blockedId}`);
            assert.equal(lastFindFirstArgs.where.status, 'approved');
            assert.equal(lastFindFirstArgs.where.visibility, 'public');
        }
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
