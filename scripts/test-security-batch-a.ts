/**
 * Cayn.ma — Security Batch A Focused Authorization Test Suite
 *
 * Tests actual authorization behavior for:
 * 1. Finding 1: Free self-featuring prevention (create-listing-service & POST /api/listings)
 * 2. Finding 2: Session-based verifyAdminRole (ignores spoofed email, rejects anonymous)
 * 3. Finding 3: Moderator privilege escalation prevention (PATCH /api/admin/users/[id])
 *
 * Uses mocked DB/auth layers so no production DB writes occur.
 */

import assert from 'assert';
import Module from 'module';
import { NextRequest } from 'next/server';

process.env.ALLOW_TEST_AUTH = '1';
(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

// ---------------------------------------------------------------------------
// Test State & Mocks
// ---------------------------------------------------------------------------
interface MockUser {
    id: string;
    firebaseUid: string;
    email: string;
    role: 'user' | 'moderator' | 'admin';
    isBanned: boolean;
    banReason?: string | null;
    bannedUntil?: Date | null;
}

const mockUsers = new Map<string, MockUser>([
    ['admin-db-1', { id: 'admin-db-1', firebaseUid: 'admin-uid-1', email: 'admin@cayn.ma', role: 'admin', isBanned: false }],
    ['mod-db-1', { id: 'mod-db-1', firebaseUid: 'mod-uid-1', email: 'mod@cayn.ma', role: 'moderator', isBanned: false }],
    ['user-db-1', { id: 'user-db-1', firebaseUid: 'user-uid-1', email: 'user@cayn.ma', role: 'user', isBanned: false }],
    ['banned-admin-db', { id: 'banned-admin-db', firebaseUid: 'banned-admin-uid', email: 'banned-admin@cayn.ma', role: 'admin', isBanned: true }],
]);

let activeSessionCookieUser: { uid: string; email: string } | null = null;
let lastUpdatedUserPayload: Record<string, unknown> | null = null;

const mockPrisma: any = {
    user: {
        findUnique: async ({ where }: any) => {
            if (where.id) return mockUsers.get(where.id) || null;
            if (where.firebaseUid) {
                for (const u of Array.from(mockUsers.values())) {
                    if (u.firebaseUid === where.firebaseUid) return u;
                }
            }
            if (where.email) {
                for (const u of Array.from(mockUsers.values())) {
                    if (u.email.toLowerCase() === where.email.toLowerCase()) return u;
                }
            }
            return null;
        },
        findFirst: async ({ where }: any) => {
            const targetEmail = where?.email?.equals || where?.email;
            if (targetEmail) {
                for (const u of Array.from(mockUsers.values())) {
                    if (u.email.toLowerCase() === String(targetEmail).toLowerCase()) return u;
                }
            }
            return null;
        },
        update: async ({ where, data }: any) => {
            const existing = mockUsers.get(where.id);
            if (!existing) throw new Error('User not found');
            lastUpdatedUserPayload = data;
            const updated = { ...existing, ...data };
            mockUsers.set(where.id, updated);
            return updated;
        },
    },
    city: {
        findUnique: async () => ({ id: 'city-casa-id', name: 'Casablanca', slug: 'casablanca' }),
        findFirst: async () => ({ id: 'city-casa-id', name: 'Casablanca', slug: 'casablanca' }),
        upsert: async () => ({ id: 'city-casa-id', name: 'Casablanca', slug: 'casablanca' }),
    },
    listing: {
        findFirst: async () => null,
        create: async ({ data }: any) => ({ id: 'listing-1', ...data }),
    },
};

// Intercept module resolution for @/lib/db, @/lib/server-auth, @/lib/firebase-admin
const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
    if (request === '@/lib/db' || request.endsWith('/lib/db')) {
        return { __esModule: true, default: mockPrisma, prisma: mockPrisma };
    }
    if (request === '@/lib/server-auth' || request.endsWith('/lib/server-auth')) {
        return {
            __esModule: true,
            getCurrentUser: async () => activeSessionCookieUser,
        };
    }
    if (request === '@/lib/firebase-admin' || request.endsWith('/lib/firebase-admin')) {
        return {
            __esModule: true,
            auth: {
                verifyIdToken: async () => { throw new Error('Not used in test'); },
                verifySessionCookie: async () => { throw new Error('Not used in test'); },
            },
        };
    }
    return origLoad.apply(this, arguments);
};

let passed = 0;
let failed = 0;

async function runTest(name: string, fn: () => Promise<void>) {
    try {
        await fn();
        passed++;
        console.log(`  ✅ PASS: ${name}`);
    } catch (err: any) {
        failed++;
        console.error(`  ❌ FAIL: ${name} -> ${err?.message || err}`);
    }
}

async function main() {
    console.log('==========================================================');
    console.log('🧪 SECURITY BATCH A — FOCUSED AUTHORIZATION TEST SUITE');
    console.log('==========================================================\n');

    const { validateAndCreateListing } = await import('../src/lib/listings/create-listing-service');
    const { POST: postListing } = await import('../src/app/api/listings/route');
    const { verifyAdminRole } = await import('../src/app/actions/admin');
    const { PATCH: patchAdminUser } = await import('../src/app/api/admin/users/[id]/route');

    const validListingBody = {
        purpose: 'sale',
        brand: 'dacia',
        carModel: 'logan',
        city: 'casablanca',
        bodyType: 'sedan',
        year: 2021,
        price: 95000,
        mileage: 45000,
        fuelType: 'Diesel',
        transmission: 'Manual',
        phone: '0612345678',
        description: 'Voiture en très bon état, entretien régulier.',
        images: [{ url: 'https://res.cloudinary.com/demo/image/upload/sample.jpg' }],
        isFeatured: true,
    };

    console.log('--- Finding 1: Free Self-Featuring Prevention ---');
    await runTest('Anonymous request attempting to create a featured listing returns 401', async () => {
        const req = new NextRequest('http://127.0.0.1:3000/api/listings', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.1' },
            body: JSON.stringify(validListingBody),
        });
        const res = await postListing(req);
        assert.strictEqual(res.status, 401);
    });

    await runTest('Authenticated ordinary user attempting to create a featured listing gets isFeatured: false', async () => {
        const req = new NextRequest('http://127.0.0.1:3000/api/listings', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'authorization': 'Bearer test:user-uid-1',
                'x-forwarded-for': '10.0.0.2',
            },
            body: JSON.stringify(validListingBody),
        });
        const res = await postListing(req);
        assert.strictEqual(res.status, 201);
        const json = await res.json();
        assert.strictEqual(json.data.isFeatured, false);
    });

    await runTest('Legitimate authorized admin featuring flow preserves isFeatured: true', async () => {
        const res = await validateAndCreateListing(
            validListingBody,
            { userId: 'admin-uid-1', isAdmin: true },
            mockPrisma
        );
        assert.strictEqual(res.success, true);
        assert(res.listing);
        assert.strictEqual(res.listing.isFeatured, true);
    });

    await runTest('Ordinary listing creation without isFeatured succeeds with isFeatured: false', async () => {
        const bodyWithoutFeatured = { ...validListingBody };
        delete (bodyWithoutFeatured as any).isFeatured;
        const res = await validateAndCreateListing(
            bodyWithoutFeatured,
            { userId: 'user-uid-1', isAdmin: false },
            mockPrisma
        );
        assert.strictEqual(res.success, true);
        assert(res.listing);
        assert.strictEqual(res.listing.isFeatured, false);
    });

    console.log('\n--- Finding 2: Secure verifyAdminRole ---');
    await runTest('Anonymous call to verifyAdminRole with admin email returns { isAdmin: false, role: null }', async () => {
        activeSessionCookieUser = null;
        const res = await verifyAdminRole('admin@cayn.ma');
        assert.deepStrictEqual(res, { isAdmin: false, role: null });
    });

    await runTest('Authenticated non-admin call to verifyAdminRole with spoofed admin email returns own non-admin role', async () => {
        activeSessionCookieUser = { uid: 'user-uid-1', email: 'user@cayn.ma' };
        const res = await verifyAdminRole('admin@cayn.ma');
        assert.strictEqual(res.isAdmin, false);
        assert.strictEqual(res.role, 'user');
    });

    await runTest('Authenticated banned admin call to verifyAdminRole returns { isAdmin: false, role: null }', async () => {
        activeSessionCookieUser = { uid: 'banned-admin-uid', email: 'banned-admin@cayn.ma' };
        const res = await verifyAdminRole('banned-admin@cayn.ma');
        assert.deepStrictEqual(res, { isAdmin: false, role: null });
    });

    await runTest('Authenticated active admin call to verifyAdminRole returns { isAdmin: true, role: "admin" }', async () => {
        activeSessionCookieUser = { uid: 'admin-uid-1', email: 'admin@cayn.ma' };
        const res = await verifyAdminRole('admin@cayn.ma');
        assert.deepStrictEqual(res, { isAdmin: true, role: 'admin' });
    });

    console.log('\n--- Finding 3: Moderator Privilege Escalation Prevention ---');
    await runTest('Moderator attempting to ban an admin returns 403', async () => {
        const req = new NextRequest('http://127.0.0.1:3000/api/admin/users/admin-db-1', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json', 'authorization': 'Bearer test:mod-uid-1' },
            body: JSON.stringify({ isBanned: true, banReason: 'escalation test' }),
        });
        const res = await patchAdminUser(req, { params: { id: 'admin-db-1' } });
        assert.strictEqual(res.status, 403);
        assert.strictEqual(mockUsers.get('admin-db-1')?.isBanned, false);
    });

    await runTest('Moderator attempting to modify privileged role field on ordinary user returns 403', async () => {
        const req = new NextRequest('http://127.0.0.1:3000/api/admin/users/user-db-1', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json', 'authorization': 'Bearer test:mod-uid-1' },
            body: JSON.stringify({ role: 'admin' }),
        });
        const res = await patchAdminUser(req, { params: { id: 'user-db-1' } });
        assert.strictEqual(res.status, 403);
        assert.strictEqual(mockUsers.get('user-db-1')?.role, 'user');
    });

    await runTest('Non-allowlisted field on PATCH /api/admin/users/[id] returns 400', async () => {
        const req = new NextRequest('http://127.0.0.1:3000/api/admin/users/user-db-1', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json', 'authorization': 'Bearer test:admin-uid-1' },
            body: JSON.stringify({ firebaseUid: 'hijack' }),
        });
        const res = await patchAdminUser(req, { params: { id: 'user-db-1' } });
        assert.strictEqual(res.status, 400);
    });

    await runTest('Admin performing authorized action (promoting ordinary user to moderator) returns 200', async () => {
        const req = new NextRequest('http://127.0.0.1:3000/api/admin/users/user-db-1', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json', 'authorization': 'Bearer test:admin-uid-1' },
            body: JSON.stringify({ role: 'moderator' }),
        });
        const res = await patchAdminUser(req, { params: { id: 'user-db-1' } });
        assert.strictEqual(res.status, 200);
        assert.strictEqual(mockUsers.get('user-db-1')?.role, 'moderator');
        // Reset back to user for next test
        mockUsers.get('user-db-1')!.role = 'user';
    });

    await runTest('Moderator performing allowed action (banning ordinary user) returns 200', async () => {
        const req = new NextRequest('http://127.0.0.1:3000/api/admin/users/user-db-1', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json', 'authorization': 'Bearer test:mod-uid-1' },
            body: JSON.stringify({ isBanned: true, banReason: 'spam' }),
        });
        const res = await patchAdminUser(req, { params: { id: 'user-db-1' } });
        assert.strictEqual(res.status, 200);
        assert.strictEqual(mockUsers.get('user-db-1')?.isBanned, true);
        assert.strictEqual(lastUpdatedUserPayload?.isBanned, true);
    });

    console.log('\n==========================================================');
    console.log(`📊 RESULTS: ${passed} / ${passed + failed} tests passed`);
    console.log('==========================================================');

    if (failed > 0) process.exit(1);
}

main().catch((err) => {
    console.error('Fatal test error:', err);
    process.exit(1);
});
