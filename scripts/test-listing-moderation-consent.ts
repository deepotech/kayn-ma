/**
 * Cayn.ma — Batch C.1 & C.2 Regression Tests:
 * Listing Moderation Bypass Prevention & VehicleImport Consent Lock Enforcement
 */

import assert from 'assert';
import Module from 'module';
import { NextRequest } from 'next/server';

process.env.ALLOW_TEST_AUTH = '1';
(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

const now = new Date();
const mockUsers = new Map<string, any>([
    ['owner-uid', { id: 'db-owner', firebaseUid: 'owner-uid', email: 'owner@cayn.ma', role: 'user', isBanned: false, createdAt: now, updatedAt: now }],
    ['admin-uid', { id: 'db-admin', firebaseUid: 'admin-uid', email: 'admin@cayn.ma', role: 'admin', isBanned: false, createdAt: now, updatedAt: now }],
]);

const baseListing = {
    userId: 'owner-uid',
    title: 'Dacia Logan 2022',
    price: 110000,
    year: 2022,
    description: 'Clean car',
    images: [],
    brandLabel: 'Dacia',
    brandSlug: 'dacia',
    carModelLabel: 'Logan',
    carModelSlug: 'logan',
    cityId: 'city-1',
    city: { name: 'Casablanca', slug: 'casablanca' },
    isReported: false,
    reportsCount: 0,
    rejectionReason: null,
    moderatedBy: null,
};

const mockListings = new Map<string, any>([
    ['l-rejected', { ...baseListing, id: 'l-rejected', status: 'rejected', visibility: 'hidden' }],
    ['l-pending', { ...baseListing, id: 'l-pending', status: 'pending_review', visibility: 'hidden' }],
    ['l-reported', { ...baseListing, id: 'l-reported', status: 'approved', visibility: 'public', isReported: true, reportsCount: 2 }],
    ['l-admin-hidden', { ...baseListing, id: 'l-admin-hidden', status: 'approved', visibility: 'hidden', moderatedBy: 'admin@cayn.ma' }],
    ['l-approved', { ...baseListing, id: 'l-approved', status: 'approved', visibility: 'public' }],
    ['l-paused-clean', { ...baseListing, id: 'l-paused-clean', status: 'paused', visibility: 'hidden', moderatedBy: 'admin@cayn.ma' }],
    ['l-race', { ...baseListing, id: 'l-race', status: 'paused', visibility: 'hidden' }],
    ['l-imported', { ...baseListing, id: 'l-imported', status: 'approved', visibility: 'public' }],
    ['l-normal', { ...baseListing, id: 'l-normal', status: 'approved', visibility: 'public' }],
]);

const mockVehicleImports = new Map<string, any>([
    ['imp-1', { id: 'imp-1', publishedListingId: 'l-imported' }],
]);

// Hook to simulate a concurrent admin moderation change between findUnique and updateMany
let simulateConcurrentModerationOnId: string | null = null;

function matchesWhere(row: any, where: any): boolean {
    if (!where) return true;
    if (where.id && row.id !== where.id) return false;
    if (where.isReported !== undefined && row.isReported !== where.isReported) return false;
    if (where.status !== undefined) {
        if (typeof where.status === 'string' && row.status !== where.status) return false;
        if (typeof where.status === 'object' && Array.isArray(where.status.notIn) && where.status.notIn.includes(row.status)) return false;
    }
    if (where.visibility !== undefined && row.visibility !== where.visibility) return false;
    if (Array.isArray(where.OR)) {
        if (!where.OR.some((sub: any) => matchesWhere(row, sub))) return false;
    }
    return true;
}

const mockPrisma: any = {
    user: {
        findUnique: async ({ where }: any) => {
            if (where.id) return Array.from(mockUsers.values()).find(u => u.id === where.id) || null;
            if (where.firebaseUid) return mockUsers.get(where.firebaseUid) || null;
            return null;
        },
    },
    listing: {
        findUnique: async ({ where }: any) => {
            const row = mockListings.get(where.id);
            return row ? { ...row } : null;
        },
        update: async ({ where, data }: any) => {
            if (data.description !== undefined && data.description !== null && typeof data.description !== 'string') {
                throw new Error('Prisma String? validation failed for description');
            }
            const existing = mockListings.get(where.id);
            if (!existing) throw new Error('Listing not found');
            const updated = { ...existing, ...data };
            mockListings.set(where.id, updated);
            return { ...updated };
        },
        updateMany: async ({ where, data }: any) => {
            const existing = mockListings.get(where.id);
            if (!existing) return { count: 0 };

            // Simulate concurrent admin moderation changing status to pending_review/hidden
            if (simulateConcurrentModerationOnId === where.id) {
                existing.status = 'pending_review';
                existing.visibility = 'hidden';
                existing.moderatedBy = 'admin@cayn.ma';
                simulateConcurrentModerationOnId = null;
            }

            if (!matchesWhere(existing, where)) {
                return { count: 0 };
            }
            const updated = { ...existing, ...data };
            mockListings.set(where.id, updated);
            return { count: 1 };
        },
    },
    vehicleImport: {
        findUnique: async ({ where }: any) => {
            if (where.publishedListingId) {
                return Array.from(mockVehicleImports.values()).find(v => v.publishedListingId === where.publishedListingId) || null;
            }
            return null;
        },
    },
};

const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
    if (request === '@/lib/db' || request.endsWith('/lib/db')) {
        return { __esModule: true, default: mockPrisma, prisma: mockPrisma };
    }
    if (request === '@/lib/firebase-admin' || request.endsWith('/lib/firebase-admin')) {
        return { __esModule: true, auth: {} };
    }
    if (request === 'next/cache') {
        return { __esModule: true, revalidatePath: () => {} };
    }
    return origLoad.apply(this, arguments);
};

function makeReq(method: string, url: string, uid: string, body: any) {
    return new NextRequest(url, {
        method,
        headers: {
            'content-type': 'application/json',
            authorization: `Bearer test:${uid}`,
        },
        body: JSON.stringify(body),
    });
}

async function run() {
    const statusRoute = require('@/app/api/my-listings/[id]/status/route');
    const listingIdRoute = require('@/app/api/listings/[id]/route');
    const myListingIdRoute = require('@/app/api/my-listings/[id]/route');

    // === C1: Owner cannot republish/unhide moderated listings ===
    for (const id of ['l-rejected', 'l-pending', 'l-reported', 'l-admin-hidden']) {
        const resStatus = await statusRoute.PATCH(
            makeReq('PATCH', `https://www.cayn.ma/api/my-listings/${id}/status`, 'owner-uid', { status: 'approved', visibility: 'public' }),
            { params: { id } }
        );
        assert.strictEqual(resStatus.status, 403, `PATCH status should reject ${id} with 403, got ${resStatus.status}`);

        const resPut = await listingIdRoute.PUT(
            makeReq('PUT', `https://www.cayn.ma/api/listings/${id}`, 'owner-uid', { status: 'approved' }),
            { params: { id } }
        );
        assert.strictEqual(resPut.status, 403, `PUT listing should reject ${id} with 403, got ${resPut.status}`);
    }

    // Owner cannot unhide admin-hidden listing via visibility-only payload either
    const resUnhideOnly = await statusRoute.PATCH(
        makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-admin-hidden/status', 'owner-uid', { visibility: 'public' }),
        { params: { id: 'l-admin-hidden' } }
    );
    assert.strictEqual(resUnhideOnly.status, 403);

    // === C1: Legitimate pause & unpause (including moderatedBy set from prior approval) ===
    const pauseStatus = await statusRoute.PATCH(
        makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-approved/status', 'owner-uid', { status: 'paused', visibility: 'hidden' }),
        { params: { id: 'l-approved' } }
    );
    assert.strictEqual(pauseStatus.status, 200);
    assert.strictEqual(mockListings.get('l-approved').status, 'paused');

    const unpauseStatus = await statusRoute.PATCH(
        makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-paused-clean/status', 'owner-uid', { status: 'approved', visibility: 'public' }),
        { params: { id: 'l-paused-clean' } }
    );
    assert.strictEqual(unpauseStatus.status, 200);
    assert.strictEqual(mockListings.get('l-paused-clean').status, 'approved');
    assert.strictEqual(mockListings.get('l-paused-clean').visibility, 'public');

    // Also test PUT /api/listings/[id] pause & unpause
    const pausePut = await listingIdRoute.PUT(
        makeReq('PUT', 'https://www.cayn.ma/api/listings/l-paused-clean', 'owner-uid', { status: 'paused' }),
        { params: { id: 'l-paused-clean' } }
    );
    assert.strictEqual(pausePut.status, 200);
    const unpausePut = await listingIdRoute.PUT(
        makeReq('PUT', 'https://www.cayn.ma/api/listings/l-paused-clean', 'owner-uid', { status: 'approved' }),
        { params: { id: 'l-paused-clean' } }
    );
    assert.strictEqual(unpausePut.status, 200);

    // === C1: Admin moderation remains unchanged ===
    const adminApprove = await statusRoute.PATCH(
        makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-pending/status', 'admin-uid', { status: 'approved', visibility: 'public' }),
        { params: { id: 'l-pending' } }
    );
    assert.strictEqual(adminApprove.status, 200);
    assert.strictEqual(mockListings.get('l-pending').status, 'approved');

    // === C1: Concurrent moderation race condition prevented (409) ===
    simulateConcurrentModerationOnId = 'l-race';
    const racePatch = await statusRoute.PATCH(
        makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-race/status', 'owner-uid', { status: 'approved', visibility: 'public' }),
        { params: { id: 'l-race' } }
    );
    assert.strictEqual(racePatch.status, 409);
    assert.strictEqual(mockListings.get('l-race').status, 'pending_review');

    // Reset l-race to clean paused and test PUT race condition
    mockListings.set('l-race', { ...baseListing, id: 'l-race', status: 'paused', visibility: 'hidden' });
    simulateConcurrentModerationOnId = 'l-race';
    const racePut = await listingIdRoute.PUT(
        makeReq('PUT', 'https://www.cayn.ma/api/listings/l-race', 'owner-uid', { status: 'approved' }),
        { params: { id: 'l-race' } }
    );
    assert.strictEqual(racePut.status, 409);
    assert.strictEqual(mockListings.get('l-race').status, 'pending_review');

    // === C2: VehicleImport consent lock when ENABLE_VEHICLE_IMPORT=true ===
    process.env.ENABLE_VEHICLE_IMPORT = 'true';
    const lockedPatch = await myListingIdRoute.PATCH(
        makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-imported', 'owner-uid', { price: 50000 }),
        { params: { id: 'l-imported' } }
    );
    assert.strictEqual(lockedPatch.status, 400);
    assert.strictEqual((await lockedPatch.json()).code, 'IMPORTED_LISTING_LOCKED');

    const lockedStatus = await statusRoute.PATCH(
        makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-imported/status', 'owner-uid', { status: 'paused' }),
        { params: { id: 'l-imported' } }
    );
    assert.strictEqual(lockedStatus.status, 400);
    assert.strictEqual((await lockedStatus.json()).code, 'IMPORTED_LISTING_LOCKED');

    // Non-import listing still works when ENABLE_VEHICLE_IMPORT=true
    const nonImportPatch = await myListingIdRoute.PATCH(
        makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-normal', 'owner-uid', { price: 120000 }),
        { params: { id: 'l-normal' } }
    );
    assert.strictEqual(nonImportPatch.status, 200);

    // === C2: Feature disabled -> ordinary updates work ===
    delete process.env.ENABLE_VEHICLE_IMPORT;
    const disabledPatch = await myListingIdRoute.PATCH(
        makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-imported', 'owner-uid', { price: 115000 }),
        { params: { id: 'l-imported' } }
    );
    assert.strictEqual(disabledPatch.status, 200);

    const disabledStatus = await statusRoute.PATCH(
        makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-imported/status', 'owner-uid', { status: 'paused' }),
        { params: { id: 'l-imported' } }
    );
    assert.strictEqual(disabledStatus.status, 200);

    // === C2: Price, year, and description validation edge cases ===
    for (const badPrice of [50, -100, 500_000_001, 'not-a-number', '', '   ', [150000], {}, true, false, null]) {
        const res = await myListingIdRoute.PATCH(
            makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-normal', 'owner-uid', { price: badPrice }),
            { params: { id: 'l-normal' } }
        );
        assert.strictEqual(res.status, 400, `Expected 400 for price=${JSON.stringify(badPrice)}, got ${res.status}`);
    }
    for (const goodPrice of [150000, '150000']) {
        const res = await myListingIdRoute.PATCH(
            makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-normal', 'owner-uid', { price: goodPrice }),
            { params: { id: 'l-normal' } }
        );
        assert.strictEqual(res.status, 200, `Expected 200 for price=${JSON.stringify(goodPrice)}, got ${res.status}`);
    }

    for (const badYear of [1949, new Date().getFullYear() + 2, 2020.5, 'bad', '', '   ', [2020], {}, true, false, null]) {
        const res = await myListingIdRoute.PATCH(
            makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-normal', 'owner-uid', { year: badYear }),
            { params: { id: 'l-normal' } }
        );
        assert.strictEqual(res.status, 400, `Expected 400 for year=${JSON.stringify(badYear)}, got ${res.status}`);
    }
    for (const goodYear of [2021, '2021']) {
        const res = await myListingIdRoute.PATCH(
            makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-normal', 'owner-uid', { year: goodYear }),
            { params: { id: 'l-normal' } }
        );
        assert.strictEqual(res.status, 200, `Expected 200 for year=${JSON.stringify(goodYear)}, got ${res.status}`);
    }

    for (const badDesc of [{ foo: 'bar' }, 12345, ['a'], true, false]) {
        const res = await myListingIdRoute.PATCH(
            makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-normal', 'owner-uid', { description: badDesc }),
            { params: { id: 'l-normal' } }
        );
        assert.strictEqual(res.status, 400, `Expected 400 for description=${JSON.stringify(badDesc)}, got ${res.status}`);
    }

    const nullDescRes = await myListingIdRoute.PATCH(
        makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-normal', 'owner-uid', { description: null }),
        { params: { id: 'l-normal' } }
    );
    assert.strictEqual(nullDescRes.status, 200);
    assert.strictEqual(mockListings.get('l-normal').description, null);

    const sanitizedRes = await myListingIdRoute.PATCH(
        makeReq('PATCH', 'https://www.cayn.ma/api/my-listings/l-normal', 'owner-uid', {
            description: 'Dacia Logan bon état 0612345678 test@example.com https://wa.me/212612345678',
        }),
        { params: { id: 'l-normal' } }
    );
    assert.strictEqual(sanitizedRes.status, 200);
    const updatedDesc = mockListings.get('l-normal').description;
    assert.ok(!updatedDesc.includes('0612345678'), 'Phone should be sanitized');
    assert.ok(!updatedDesc.includes('test@example.com'), 'Email should be sanitized');
    assert.ok(!updatedDesc.includes('wa.me'), 'WhatsApp link should be sanitized');
    assert.ok(updatedDesc.includes('Dacia Logan'), 'Vehicle details should be preserved');

    console.log('ALL C1 MODERATION & C2 IMPORT CONSENT TESTS PASSED!');
}

run().catch((err) => {
    console.error(err);
    process.exit(1);
});
