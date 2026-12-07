/**
 * Cayn.ma — Security Batch B Focused Test Suite (Banned Users & Report Abuse)
 *
 * Tests actual exported route/auth logic with mocked DB & Firebase layers.
 */

import assert from 'assert';
import Module from 'module';
import { NextRequest } from 'next/server';

process.env.ALLOW_TEST_AUTH = '1';
(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

interface MockUser {
    id: string;
    firebaseUid: string;
    email: string;
    role: 'user' | 'moderator' | 'admin';
    isBanned: boolean;
    displayName?: string;
    createdAt: Date;
    updatedAt: Date;
}

interface MockListing {
    id: string;
    userId: string | null;
    status: string;
    visibility: string;
    isReported: boolean;
    reportsCount: number;
    rejectionReason: string | null;
    moderatedBy: string | null;
}

interface MockReport {
    id: string;
    listingId: string;
    reporterId: string | null;
    reporterIp: string;
    reason: string;
    message: string | null;
    status: string;
    createdAt: Date;
}

const now = new Date();
const mockUsers = new Map<string, MockUser>([
    ['user-1', { id: 'user-1', firebaseUid: 'user-uid-1', email: 'user1@cayn.ma', role: 'user', isBanned: false, createdAt: now, updatedAt: now }],
    ['user-2', { id: 'user-2', firebaseUid: 'user-uid-2', email: 'user2@cayn.ma', role: 'user', isBanned: false, createdAt: now, updatedAt: now }],
    ['user-3', { id: 'user-3', firebaseUid: 'user-uid-3', email: 'user3@cayn.ma', role: 'user', isBanned: false, createdAt: now, updatedAt: now }],
    ['banned-1', { id: 'banned-1', firebaseUid: 'banned-uid-1', email: 'banned1@cayn.ma', role: 'user', isBanned: true, createdAt: now, updatedAt: now }],
    ['mod-1', { id: 'mod-1', firebaseUid: 'mod-uid-1', email: 'mod@cayn.ma', role: 'moderator', isBanned: false, createdAt: now, updatedAt: now }],
    ['admin-1', { id: 'admin-1', firebaseUid: 'admin-uid-1', email: 'admin@cayn.ma', role: 'admin', isBanned: false, createdAt: now, updatedAt: now }],
]);

const mockListings = new Map<string, MockListing>([
    ['listing-1', { id: 'listing-1', userId: 'owner-uid', status: 'approved', visibility: 'public', isReported: false, reportsCount: 0, rejectionReason: null, moderatedBy: null }],
    ['listing-2', { id: 'listing-2', userId: 'owner-uid', status: 'approved', visibility: 'public', isReported: false, reportsCount: 0, rejectionReason: null, moderatedBy: null }],
    ['listing-3', { id: 'listing-3', userId: 'owner-uid', status: 'approved', visibility: 'public', isReported: false, reportsCount: 0, rejectionReason: null, moderatedBy: null }],
    ['listing-4', { id: 'listing-4', userId: 'owner-uid', status: 'approved', visibility: 'public', isReported: false, reportsCount: 0, rejectionReason: null, moderatedBy: null }],
    ['listing-5', { id: 'listing-5', userId: 'owner-uid', status: 'approved', visibility: 'public', isReported: false, reportsCount: 0, rejectionReason: null, moderatedBy: null }],
    ['listing-6', { id: 'listing-6', userId: 'owner-uid', status: 'approved', visibility: 'public', isReported: false, reportsCount: 0, rejectionReason: null, moderatedBy: null }],
    ['listing-7', { id: 'listing-7', userId: 'owner-uid', status: 'approved', visibility: 'public', isReported: false, reportsCount: 0, rejectionReason: null, moderatedBy: null }],
    ['listing-rejected', { id: 'listing-rejected', userId: 'owner-uid', status: 'rejected', visibility: 'hidden', isReported: true, reportsCount: 1, rejectionReason: 'Scam content', moderatedBy: 'admin-uid-1' }],
]);

const mockReports: MockReport[] = [];
let reportSeq = 1;
let cookieSetPayload: any = null;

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
            if (where?.OR) {
                for (const u of Array.from(mockUsers.values())) {
                    for (const cond of where.OR) {
                        if (cond.firebaseUid && u.firebaseUid === cond.firebaseUid) return u;
                        if (cond.email && u.email.toLowerCase() === cond.email.toLowerCase()) return u;
                    }
                }
            }
            return null;
        },
        findMany: async () => Array.from(mockUsers.values()),
        count: async () => mockUsers.size,
        update: async ({ where, data }: any) => {
            const u = mockUsers.get(where.id);
            if (!u) throw new Error('User not found');
            const updated = { ...u, ...data };
            mockUsers.set(where.id, updated);
            return updated;
        },
    },
    business: {
        findFirst: async ({ where }: any) => {
            if (where.ownerId === 'user-1') {
                return { id: 'biz-1', name: 'Test Agency', ownerId: 'user-1', photos: [], city: { name: 'Casablanca', slug: 'casablanca' }, vehicles: [] };
            }
            return null;
        },
    },
    city: {
        findUnique: async () => ({ id: 'city-1', name: 'Casablanca', slug: 'casablanca' }),
        findFirst: async () => ({ id: 'city-1', name: 'Casablanca', slug: 'casablanca' }),
        upsert: async () => ({ id: 'city-1', name: 'Casablanca', slug: 'casablanca' }),
    },
    listing: {
        findUnique: async ({ where }: any) => mockListings.get(where.id) || null,
        findFirst: async () => null,
        create: async ({ data }: any) => ({ id: 'created-listing-1', ...data }),
        groupBy: async () => [],
        update: async ({ where, data }: any) => {
            const existing = mockListings.get(where.id);
            if (!existing) throw new Error('Listing not found');
            const updated = { ...existing };
            if (data.reportsCount && typeof data.reportsCount === 'object' && data.reportsCount.increment) {
                updated.reportsCount += data.reportsCount.increment;
            } else if (data.reportsCount !== undefined) {
                updated.reportsCount = data.reportsCount;
            }
            if (data.isReported !== undefined) updated.isReported = data.isReported;
            if (data.visibility !== undefined) updated.visibility = data.visibility;
            if (data.status !== undefined) updated.status = data.status;
            mockListings.set(where.id, updated);
            return updated;
        },
    },
    report: {
        count: async ({ where }: any) => {
            return mockReports.filter((r) => {
                if (where.listingId && r.listingId !== where.listingId) return false;
                if (where.reporterId !== undefined) {
                    if (where.reporterId === null && r.reporterId !== null) return false;
                    if (typeof where.reporterId === 'string' && r.reporterId !== where.reporterId) return false;
                    if (where.reporterId !== null && typeof where.reporterId === 'object' && where.reporterId.not === null && r.reporterId === null) return false;
                }
                if (where.reporterIp && r.reporterIp !== where.reporterIp) return false;
                if (where.status && r.status !== where.status) return false;
                if (where.createdAt?.gte && r.createdAt < where.createdAt.gte) return false;
                return true;
            }).length;
        },
        findFirst: async ({ where }: any) => {
            return mockReports.find((r) => {
                if (where.listingId && r.listingId !== where.listingId) return false;
                if (where.reporterId !== undefined && r.reporterId !== where.reporterId) return false;
                if (where.reporterIp !== undefined && r.reporterIp !== where.reporterIp) return false;
                return true;
            }) || null;
        },
        findMany: async () => mockReports,
        create: async ({ data }: any) => {
            // Simulate @@unique([listingId, reporterId]) when reporterId is non-null
            if (data.reporterId) {
                const dup = mockReports.find((r) => r.listingId === data.listingId && r.reporterId === data.reporterId);
                if (dup) {
                    const err: any = new Error('Unique constraint failed');
                    err.code = 'P2002';
                    throw err;
                }
            }
            const created: MockReport = {
                id: `rep-${reportSeq++}`,
                listingId: data.listingId,
                reporterId: data.reporterId ?? null,
                reporterIp: data.reporterIp,
                reason: data.reason,
                message: data.message ?? null,
                status: data.status || 'open',
                createdAt: new Date(),
            };
            mockReports.push(created);
            return created;
        },
        updateMany: async ({ where, data }: any) => {
            let count = 0;
            for (const r of mockReports) {
                if (!where.listingId || r.listingId === where.listingId) {
                    if (data.status) r.status = data.status;
                    count++;
                }
            }
            return { count };
        },
    },
    $transaction: async (arg: any) => {
        if (typeof arg === 'function') {
            return await arg(mockPrisma);
        }
        if (Array.isArray(arg)) {
            return await Promise.all(arg);
        }
        return null;
    },
};

const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
    if (request === '@/lib/db' || request.endsWith('/lib/db')) {
        return { __esModule: true, default: mockPrisma, prisma: mockPrisma };
    }
    if (request === '@/lib/server-auth' || request.endsWith('/lib/server-auth')) {
        return { __esModule: true, getCurrentUser: async () => null };
    }
    if (request === 'next/headers') {
        return {
            __esModule: true,
            cookies: () => ({
                set: (name: string, val: string, opts: any) => { cookieSetPayload = { name, val, opts }; },
                get: () => undefined,
            }),
        };
    }
    if (request === '@/lib/firebase-admin' || request.endsWith('/lib/firebase-admin')) {
        return {
            __esModule: true,
            auth: {
                verifyIdToken: async (tok: string) => {
                    if (tok === 'banned-token') return { uid: 'banned-uid-1', email: 'banned1@cayn.ma', name: 'Banned' };
                    return { uid: 'user-uid-1', email: 'user1@cayn.ma', name: 'User 1' };
                },
                verifySessionCookie: async () => { throw new Error('Not used'); },
                createSessionCookie: async () => 'mock-session-cookie',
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
    console.log('==================================================================');
    console.log('🧪 SECURITY BATCH B — BANNED USERS & REPORT ABUSE TEST SUITE');
    console.log('==================================================================\n');

    const { GET: getAgencyMe } = await import('../src/app/api/agency/me/route');
    const { POST: postListing } = await import('../src/app/api/listings/route');
    const { POST: postSession } = await import('../src/app/api/auth/session/route');
    const { GET: getAdminUsers } = await import('../src/app/api/admin/users/route');
    const { POST: postReport, GET: getReports } = await import('../src/app/api/reports/route');
    const { PATCH: patchAdminReport } = await import('../src/app/api/admin/reports/[id]/route');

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
    };

    console.log('--- Part 1: Banned User Enforcement ---');
    await runTest('Banned user accessing agency endpoint (/api/agency/me) returns 401', async () => {
        const req = new NextRequest('http://127.0.0.1:3000/api/agency/me', {
            headers: { authorization: 'Bearer test:banned-uid-1' },
        });
        const res = await getAgencyMe(req);
        assert.strictEqual(res.status, 401);
    });

    await runTest('Banned user accessing protected user endpoint (/api/listings POST) returns 403', async () => {
        const req = new NextRequest('http://127.0.0.1:3000/api/listings', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: 'Bearer test:banned-uid-1', 'x-forwarded-for': '10.1.0.1' },
            body: JSON.stringify(validListingBody),
        });
        const res = await postListing(req);
        assert.strictEqual(res.status, 403);
    });

    await runTest('Banned user attempting to create session cookie (/api/auth/session) returns 403', async () => {
        cookieSetPayload = null;
        const req = new NextRequest('http://127.0.0.1:3000/api/auth/session', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ idToken: 'banned-token' }),
        });
        const res = await postSession(req);
        assert.strictEqual(res.status, 403);
        assert.strictEqual(cookieSetPayload, null);
    });

    await runTest('Non-banned user access remains functional (/api/agency/me -> 200, /api/listings POST -> 201)', async () => {
        const agencyReq = new NextRequest('http://127.0.0.1:3000/api/agency/me', {
            headers: { authorization: 'Bearer test:user-uid-1' },
        });
        const agencyRes = await getAgencyMe(agencyReq);
        assert.strictEqual(agencyRes.status, 200);

        const listReq = new NextRequest('http://127.0.0.1:3000/api/listings', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: 'Bearer test:user-uid-1', 'x-forwarded-for': '10.1.0.2' },
            body: JSON.stringify(validListingBody),
        });
        const listRes = await postListing(listReq);
        assert.strictEqual(listRes.status, 201);
    });

    await runTest('Admin and moderator access remains functional (/api/admin/users -> 200)', async () => {
        const modReq = new NextRequest('http://127.0.0.1:3000/api/admin/users', {
            headers: { authorization: 'Bearer test:mod-uid-1' },
        });
        assert.strictEqual((await getAdminUsers(modReq)).status, 200);

        const adminReq = new NextRequest('http://127.0.0.1:3000/api/admin/users', {
            headers: { authorization: 'Bearer test:admin-uid-1' },
        });
        assert.strictEqual((await getAdminUsers(adminReq)).status, 200);
    });

    await runTest('Ban takes effect immediately despite prior authenticated access (no stale 30s cache)', async () => {
        // First request succeeds while user-2 is active
        const okReq = new NextRequest('http://127.0.0.1:3000/api/listings', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: 'Bearer test:user-uid-2', 'x-forwarded-for': '10.1.0.3' },
            body: JSON.stringify(validListingBody),
        });
        assert.strictEqual((await postListing(okReq)).status, 201);

        // Ban user-2 directly in DB without calling clearAuthUserCache (simulating another instance)
        mockUsers.get('user-2')!.isBanned = true;

        const bannedReq = new NextRequest('http://127.0.0.1:3000/api/listings', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: 'Bearer test:user-uid-2', 'x-forwarded-for': '10.1.0.4' },
            body: JSON.stringify(validListingBody),
        });
        assert.strictEqual((await postListing(bannedReq)).status, 403);

        // Restore user-2 for report tests
        mockUsers.get('user-2')!.isBanned = false;
    });

    console.log('\n--- Part 2: Anonymous Report Abuse & Moderation ---');
    await runTest('Anonymous duplicate reports for the same listing from same IP are rejected (400)', async () => {
        const req1 = new NextRequest('http://127.0.0.1:3000/api/reports', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
            body: JSON.stringify({ listingId: 'listing-1', reason: 'spam' }),
        });
        assert.strictEqual((await postReport(req1)).status, 201);

        const req2 = new NextRequest('http://127.0.0.1:3000/api/reports', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
            body: JSON.stringify({ listingId: 'listing-1', reason: 'scam' }),
        });
        assert.strictEqual((await postReport(req2)).status, 400);
    });

    await runTest('Anonymous reports from repeated requests exceed rate limit (429 after 5/hr)', async () => {
        const ip = '203.0.113.11';
        for (let i = 1; i <= 5; i++) {
            const req = new NextRequest('http://127.0.0.1:3000/api/reports', {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
                body: JSON.stringify({ listingId: `listing-${i}`, reason: 'spam' }),
            });
            assert.strictEqual((await postReport(req)).status, 201);
        }
        const req6 = new NextRequest('http://127.0.0.1:3000/api/reports', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
            body: JSON.stringify({ listingId: 'listing-6', reason: 'spam' }),
        });
        assert.strictEqual((await postReport(req6)).status, 429);
    });

    await runTest('Anonymous reports from 3+ distinct IPs cannot trigger automatic hiding', async () => {
        for (const ip of ['198.51.100.1', '198.51.100.2', '198.51.100.3', '198.51.100.4']) {
            const req = new NextRequest('http://127.0.0.1:3000/api/reports', {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
                body: JSON.stringify({ listingId: 'listing-7', reason: 'scam' }),
            });
            assert.strictEqual((await postReport(req)).status, 201);
        }
        const listing7 = mockListings.get('listing-7')!;
        assert.strictEqual(listing7.visibility, 'public');
        assert.strictEqual(listing7.status, 'approved');
    });

    await runTest('Authenticated duplicate reports are rejected (400)', async () => {
        const req1 = new NextRequest('http://127.0.0.1:3000/api/reports', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: 'Bearer test:user-uid-1', 'x-forwarded-for': '10.2.0.1' },
            body: JSON.stringify({ listingId: 'listing-2', reason: 'wrong_info' }),
        });
        assert.strictEqual((await postReport(req1)).status, 201);

        const req2 = new NextRequest('http://127.0.0.1:3000/api/reports', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: 'Bearer test:user-uid-1', 'x-forwarded-for': '10.2.0.1' },
            body: JSON.stringify({ listingId: 'listing-2', reason: 'wrong_info' }),
        });
        assert.strictEqual((await postReport(req2)).status, 400);
    });

    await runTest('Concurrent report submissions for same listing + actor allow at most one 201', async () => {
        const makeReq = () => new NextRequest('http://127.0.0.1:3000/api/reports', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: 'Bearer test:user-uid-2', 'x-forwarded-for': '10.2.0.2' },
            body: JSON.stringify({ listingId: 'listing-3', reason: 'spam' }),
        });
        const responses = await Promise.all([postReport(makeReq()), postReport(makeReq()), postReport(makeReq())]);
        const statuses = responses.map((r) => r.status);
        const createdCount = statuses.filter((s) => s === 201).length;
        assert.strictEqual(createdCount, 1);
    });

    await runTest('3 distinct authenticated users trigger auto-hide, and dismiss restores auto-hidden listing', async () => {
        for (const uid of ['user-uid-1', 'user-uid-2', 'user-uid-3']) {
            const req = new NextRequest('http://127.0.0.1:3000/api/reports', {
                method: 'POST',
                headers: { 'content-type': 'application/json', authorization: `Bearer test:${uid}`, 'x-forwarded-for': '10.2.0.5' },
                body: JSON.stringify({ listingId: 'listing-4', reason: 'scam' }),
            });
            assert.strictEqual((await postReport(req)).status, 201);
        }
        assert.strictEqual(mockListings.get('listing-4')?.visibility, 'hidden');
        assert.strictEqual(mockListings.get('listing-4')?.status, 'pending_review');

        const dismissReq = new NextRequest('http://127.0.0.1:3000/api/admin/reports/listing-4', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json', authorization: 'Bearer test:admin-uid-1' },
            body: JSON.stringify({ action: 'dismiss' }),
        });
        const dismissRes = await patchAdminReport(dismissReq, { params: { id: 'listing-4' } });
        assert.strictEqual(dismissRes.status, 200);
        const json = await dismissRes.json();
        assert.strictEqual(json.restored, true);
        assert.strictEqual(mockListings.get('listing-4')?.visibility, 'public');
        assert.strictEqual(mockListings.get('listing-4')?.status, 'approved');
    });

    await runTest('Dismissing report does NOT restore a listing rejected/hidden for another reason', async () => {
        const dismissReq = new NextRequest('http://127.0.0.1:3000/api/admin/reports/listing-rejected', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json', authorization: 'Bearer test:admin-uid-1' },
            body: JSON.stringify({ action: 'dismiss' }),
        });
        const dismissRes = await patchAdminReport(dismissReq, { params: { id: 'listing-rejected' } });
        assert.strictEqual(dismissRes.status, 200);
        const json = await dismissRes.json();
        assert.strictEqual(json.restored, false);
        assert.strictEqual(mockListings.get('listing-rejected')?.visibility, 'hidden');
        assert.strictEqual(mockListings.get('listing-rejected')?.status, 'rejected');
    });

    await runTest('Legitimate report moderation (hide + GET /api/reports) remains functional', async () => {
        const hideReq = new NextRequest('http://127.0.0.1:3000/api/admin/reports/listing-5', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json', authorization: 'Bearer test:mod-uid-1' },
            body: JSON.stringify({ action: 'hide' }),
        });
        assert.strictEqual((await patchAdminReport(hideReq, { params: { id: 'listing-5' } })).status, 200);
        assert.strictEqual(mockListings.get('listing-5')?.visibility, 'hidden');

        const getReq = new NextRequest('http://127.0.0.1:3000/api/reports', {
            headers: { authorization: 'Bearer test:mod-uid-1' },
        });
        assert.strictEqual((await getReports(getReq)).status, 200);
    });

    console.log('\n==================================================================');
    console.log(`📊 RESULTS: ${passed} / ${passed + failed} tests passed`);
    console.log('==================================================================');
    if (failed > 0) process.exit(1);
}

main().catch((err) => {
    console.error('Fatal test error:', err);
    process.exit(1);
});
