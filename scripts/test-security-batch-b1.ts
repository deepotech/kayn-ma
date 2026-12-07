/**
 * Cayn.ma — Security Batch B.1 Focused Test Suite
 *
 * Tests:
 * 1. Banned users rejected on all 5 engagement routes (403)
 * 2. Ordinary authenticated users can still use favorites and following (200/201)
 * 3. Anonymous concurrent duplicate reports & missing/invalid proxy IP handling
 * 4. Admin-hidden listing (PATCH /api/admin/listings/[id]/status) not restored by report dismissal
 * 5. Report-only hidden listing restored by dismissal; rejected listing not restored
 *
 * Note: Uses in-memory DB/Firebase mocks; does not claim cross-instance DB guarantees.
 */

import assert from 'assert';
import Module from 'module';
import { NextRequest } from 'next/server';

process.env.ALLOW_TEST_AUTH = '1';
(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

const now = new Date();
const mockUsers = new Map<string, any>([
    ['user-1', { id: 'user-1', firebaseUid: 'user-uid-1', email: 'user1@cayn.ma', displayName: 'User 1', role: 'user', isBanned: false, createdAt: now, updatedAt: now }],
    ['banned-1', { id: 'banned-1', firebaseUid: 'banned-uid-1', email: 'banned1@cayn.ma', displayName: 'Banned 1', role: 'user', isBanned: true, createdAt: now, updatedAt: now }],
    ['admin-1', { id: 'admin-1', firebaseUid: 'admin-uid-1', email: 'admin@cayn.ma', displayName: 'Admin 1', role: 'admin', isBanned: false, createdAt: now, updatedAt: now }],
]);

const mockListings = new Map<string, any>([
    ['l-anon-conc', { id: 'l-anon-conc', userId: 'owner-uid', status: 'approved', visibility: 'public', isReported: false, reportsCount: 0, rejectionReason: null, moderatedBy: null, city: { name: 'Casa', slug: 'casablanca' }, images: [] }],
    ['l-admin-hide', { id: 'l-admin-hide', userId: 'owner-uid', status: 'approved', visibility: 'public', isReported: true, reportsCount: 1, rejectionReason: null, moderatedBy: null, city: { name: 'Casa', slug: 'casablanca' }, images: [] }],
    ['l-report-only', { id: 'l-report-only', userId: 'owner-uid', status: 'pending_review', visibility: 'hidden', isReported: true, reportsCount: 3, rejectionReason: null, moderatedBy: null, city: { name: 'Casa', slug: 'casablanca' }, images: [] }],
    ['l-rejected', { id: 'l-rejected', userId: 'owner-uid', status: 'rejected', visibility: 'hidden', isReported: true, reportsCount: 1, rejectionReason: 'Fraud', moderatedBy: 'admin@cayn.ma', city: { name: 'Casa', slug: 'casablanca' }, images: [] }],
]);

const mockFavorites: any[] = [];
const mockFollows: any[] = [];
const mockReports: any[] = [];
let seq = 1;

const mockPrisma: any = {
    user: {
        findUnique: async ({ where }: any) => {
            if (where.id) return mockUsers.get(where.id) || null;
            if (where.firebaseUid) return Array.from(mockUsers.values()).find(u => u.firebaseUid === where.firebaseUid) || null;
            return null;
        },
        findMany: async () => Array.from(mockUsers.values()),
    },
    favorite: {
        findMany: async ({ where }: any) => mockFavorites.filter(f => f.userId === where.userId).map(f => ({ ...f, listing: mockListings.get(f.listingId) || null })),
        upsert: async ({ where, create }: any) => {
            const existing = mockFavorites.find(f => f.userId === where.userId_listingId.userId && f.listingId === where.userId_listingId.listingId);
            if (existing) return existing;
            const item = { id: `fav-${seq++}`, ...create, createdAt: new Date() };
            mockFavorites.push(item);
            return item;
        },
        createMany: async ({ data }: any) => {
            for (const d of data) {
                if (!mockFavorites.find(f => f.userId === d.userId && f.listingId === d.listingId)) {
                    mockFavorites.push({ id: `fav-${seq++}`, ...d, createdAt: new Date() });
                }
            }
            return { count: data.length };
        },
        deleteMany: async ({ where }: any) => {
            const before = mockFavorites.length;
            for (let i = mockFavorites.length - 1; i >= 0; i--) {
                const f = mockFavorites[i];
                if (f.userId === where.userId && where.OR.some((o: any) => (o.id && f.id === o.id) || (o.listingId && f.listingId === o.listingId))) {
                    mockFavorites.splice(i, 1);
                }
            }
            return { count: before - mockFavorites.length };
        },
    },
    follow: {
        findUnique: async ({ where }: any) => mockFollows.find(f => f.followerId === where.followerId_followingId.followerId && f.followingId === where.followerId_followingId.followingId) || null,
        findMany: async ({ where }: any) => mockFollows.filter(f => f.followerId === where.followerId),
        upsert: async ({ where, create }: any) => {
            const existing = mockFollows.find(f => f.followerId === where.followerId_followingId.followerId && f.followingId === where.followerId_followingId.followingId);
            if (existing) return existing;
            const item = { id: `fol-${seq++}`, ...create, createdAt: new Date() };
            mockFollows.push(item);
            return item;
        },
        deleteMany: async ({ where }: any) => {
            const before = mockFollows.length;
            for (let i = mockFollows.length - 1; i >= 0; i--) {
                if (mockFollows[i].followerId === where.followerId && mockFollows[i].followingId === where.followingId) {
                    mockFollows.splice(i, 1);
                }
            }
            return { count: before - mockFollows.length };
        },
    },
    listing: {
        findUnique: async ({ where }: any) => mockListings.get(where.id) || null,
        findMany: async () => [],
        update: async ({ where, data }: any) => {
            const existing = mockListings.get(where.id);
            if (!existing) throw new Error('Listing not found');
            const updated = { ...existing, ...data };
            if (data.reportsCount && typeof data.reportsCount === 'object' && data.reportsCount.increment) {
                updated.reportsCount = existing.reportsCount + data.reportsCount.increment;
            }
            mockListings.set(where.id, updated);
            return updated;
        },
    },
    report: {
        count: async ({ where }: any) => mockReports.filter(r => {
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
        }).length,
        findFirst: async ({ where }: any) => mockReports.find(r => {
            if (where.listingId && r.listingId !== where.listingId) return false;
            if (where.reporterId !== undefined && r.reporterId !== where.reporterId) return false;
            if (where.reporterIp !== undefined && r.reporterIp !== where.reporterIp) return false;
            return true;
        }) || null,
        create: async ({ data }: any) => {
            const item = { id: `rep-${seq++}`, ...data, createdAt: new Date() };
            mockReports.push(item);
            return item;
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
    $transaction: async (arg: any) => typeof arg === 'function' ? arg(mockPrisma) : Promise.all(arg),
};

const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
    if (request === '@/lib/db' || request.endsWith('/lib/db')) {
        return { __esModule: true, default: mockPrisma, prisma: mockPrisma };
    }
    if (request === 'next/cache') {
        return { __esModule: true, revalidatePath: () => {} };
    }
    if (request === '@/lib/firebase-admin' || request.endsWith('/lib/firebase-admin')) {
        return { __esModule: true, auth: { verifyIdToken: async () => { throw new Error('Not used'); }, verifySessionCookie: async () => { throw new Error('Not used'); } } };
    }
    return origLoad.apply(this, arguments);
};

let passed = 0;
let failed = 0;
async function runTest(name: string, fn: () => Promise<void>) {
    try { await fn(); passed++; console.log(`  ✅ PASS: ${name}`); }
    catch (e: any) { failed++; console.error(`  ❌ FAIL: ${name} -> ${e?.message || e}`); }
}

async function main() {
    console.log('==================================================================');
    console.log('🧪 SECURITY BATCH B.1 — VERIFICATION GAP REMEDIATION SUITE');
    console.log('==================================================================\n');

    const { GET: getFavs, POST: postFav } = await import('../src/app/api/favorites/route');
    const { POST: syncFavs } = await import('../src/app/api/favorites/sync/route');
    const { DELETE: delFav } = await import('../src/app/api/favorites/[id]/route');
    const { GET: getFollow, POST: postFollow, DELETE: delFollow } = await import('../src/app/api/follow/[userId]/route');
    const { GET: getFollowing } = await import('../src/app/api/following/route');
    const { POST: postReport } = await import('../src/app/api/reports/route');
    const { PATCH: patchAdminStatus } = await import('../src/app/api/admin/listings/[id]/status/route');
    const { PATCH: patchAdminReport } = await import('../src/app/api/admin/reports/[id]/route');

    console.log('--- Gap 1: Banned Users on All 5 Engagement Routes ---');
    await runTest('Banned user rejected (403) on /api/favorites GET & POST', async () => {
        const h = { authorization: 'Bearer test:banned-uid-1', 'content-type': 'application/json' };
        assert.strictEqual((await getFavs(new NextRequest('http://127.0.0.1/api/favorites', { headers: h }))).status, 403);
        assert.strictEqual((await postFav(new NextRequest('http://127.0.0.1/api/favorites', { method: 'POST', headers: h, body: JSON.stringify({ listingId: 'l-anon-conc' }) }))).status, 403);
    });

    await runTest('Banned user rejected (403) on /api/favorites/sync POST', async () => {
        const req = new NextRequest('http://127.0.0.1/api/favorites/sync', { method: 'POST', headers: { authorization: 'Bearer test:banned-uid-1', 'content-type': 'application/json' }, body: JSON.stringify({ listingIds: ['l-anon-conc'] }) });
        assert.strictEqual((await syncFavs(req)).status, 403);
    });

    await runTest('Banned user rejected (403) on /api/favorites/[id] DELETE', async () => {
        const req = new NextRequest('http://127.0.0.1/api/favorites/l-anon-conc', { method: 'DELETE', headers: { authorization: 'Bearer test:banned-uid-1' } });
        assert.strictEqual((await delFav(req, { params: { id: 'l-anon-conc' } })).status, 403);
    });

    await runTest('Banned user rejected (403) on /api/follow/[userId] GET, POST, DELETE', async () => {
        const h = { authorization: 'Bearer test:banned-uid-1' };
        assert.strictEqual((await getFollow(new NextRequest('http://127.0.0.1/api/follow/u2', { headers: h }), { params: { userId: 'u2' } })).status, 403);
        assert.strictEqual((await postFollow(new NextRequest('http://127.0.0.1/api/follow/u2', { method: 'POST', headers: h }), { params: { userId: 'u2' } })).status, 403);
        assert.strictEqual((await delFollow(new NextRequest('http://127.0.0.1/api/follow/u2', { method: 'DELETE', headers: h }), { params: { userId: 'u2' } })).status, 403);
    });

    await runTest('Banned user rejected (403) on /api/following GET', async () => {
        const req = new NextRequest('http://127.0.0.1/api/following', { headers: { authorization: 'Bearer test:banned-uid-1' } });
        assert.strictEqual((await getFollowing(req)).status, 403);
    });

    await runTest('Ordinary authenticated user can use all 5 favorites & following endpoints', async () => {
        const h = { authorization: 'Bearer test:user-uid-1', 'content-type': 'application/json' };
        assert.strictEqual((await postFav(new NextRequest('http://127.0.0.1/api/favorites', { method: 'POST', headers: h, body: JSON.stringify({ listingId: 'l-anon-conc' }) }))).status, 201);
        assert.strictEqual((await getFavs(new NextRequest('http://127.0.0.1/api/favorites', { headers: h }))).status, 200);
        assert.strictEqual((await syncFavs(new NextRequest('http://127.0.0.1/api/favorites/sync', { method: 'POST', headers: h, body: JSON.stringify({ listingIds: ['l-anon-conc'] }) }))).status, 200);
        assert.strictEqual((await delFav(new NextRequest('http://127.0.0.1/api/favorites/l-anon-conc', { method: 'DELETE', headers: h }), { params: { id: 'l-anon-conc' } })).status, 200);
        assert.strictEqual((await postFollow(new NextRequest('http://127.0.0.1/api/follow/admin-uid-1', { method: 'POST', headers: h }), { params: { userId: 'admin-uid-1' } })).status, 200);
        assert.strictEqual((await getFollow(new NextRequest('http://127.0.0.1/api/follow/admin-uid-1', { headers: h }), { params: { userId: 'admin-uid-1' } })).status, 200);
        assert.strictEqual((await getFollowing(new NextRequest('http://127.0.0.1/api/following', { headers: h }))).status, 200);
        assert.strictEqual((await delFollow(new NextRequest('http://127.0.0.1/api/follow/admin-uid-1', { method: 'DELETE', headers: h }), { params: { userId: 'admin-uid-1' } })).status, 200);
    });

    console.log('\n--- Gap 2: Anonymous Concurrent Reports & Proxy IP Validation ---');
    await runTest('Anonymous report with missing or invalid proxy IP returns 400', async () => {
        const noIpReq = new NextRequest('http://127.0.0.1/api/reports', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ listingId: 'l-anon-conc', reason: 'spam' }) });
        assert.strictEqual((await postReport(noIpReq)).status, 400);

        const badIpReq = new NextRequest('http://127.0.0.1/api/reports', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': 'not-an-ip!' }, body: JSON.stringify({ listingId: 'l-anon-conc', reason: 'spam' }) });
        assert.strictEqual((await postReport(badIpReq)).status, 400);
    });

    await runTest('Anonymous duplicate reports under concurrent requests allow only one 201', async () => {
        const mk = () => new NextRequest('http://127.0.0.1/api/reports', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.55' }, body: JSON.stringify({ listingId: 'l-anon-conc', reason: 'spam' }) });
        const results = await Promise.all([postReport(mk()), postReport(mk()), postReport(mk())]);
        assert.strictEqual(results.filter(r => r.status === 201).length, 1);
    });

    console.log('\n--- Gap 3: Admin-Hidden Listing vs. Report-Only Dismissal ---');
    await runTest('Admin-hidden listing via /api/admin/listings/[id]/status sets moderatedBy and is NOT restored by dismiss', async () => {
        const hideReq = new NextRequest('http://127.0.0.1/api/admin/listings/l-admin-hide/status', {
            method: 'PATCH',
            headers: { authorization: 'Bearer test:admin-uid-1', 'content-type': 'application/json' },
            body: JSON.stringify({ status: 'pending_review', visibility: 'hidden' }),
        });
        assert.strictEqual((await patchAdminStatus(hideReq, { params: { id: 'l-admin-hide' } })).status, 200);
        assert.strictEqual(mockListings.get('l-admin-hide')?.moderatedBy, 'admin-uid-1@cayn.ma');

        const dismissReq = new NextRequest('http://127.0.0.1/api/admin/reports/l-admin-hide', {
            method: 'PATCH',
            headers: { authorization: 'Bearer test:admin-uid-1', 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'dismiss' }),
        });
        const dismissRes = await patchAdminReport(dismissReq, { params: { id: 'l-admin-hide' } });
        assert.strictEqual(dismissRes.status, 200);
        assert.strictEqual((await dismissRes.json()).restored, false);
        assert.strictEqual(mockListings.get('l-admin-hide')?.visibility, 'hidden');
    });

    await runTest('Report-only hidden listing IS restored by legitimate dismissal', async () => {
        const req = new NextRequest('http://127.0.0.1/api/admin/reports/l-report-only', {
            method: 'PATCH',
            headers: { authorization: 'Bearer test:admin-uid-1', 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'dismiss' }),
        });
        const res = await patchAdminReport(req, { params: { id: 'l-report-only' } });
        assert.strictEqual(res.status, 200);
        assert.strictEqual((await res.json()).restored, true);
        assert.strictEqual(mockListings.get('l-report-only')?.visibility, 'public');
        assert.strictEqual(mockListings.get('l-report-only')?.status, 'approved');
    });

    await runTest('Rejected listing is NOT restored by report dismissal', async () => {
        const req = new NextRequest('http://127.0.0.1/api/admin/reports/l-rejected', {
            method: 'PATCH',
            headers: { authorization: 'Bearer test:admin-uid-1', 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'dismiss' }),
        });
        const res = await patchAdminReport(req, { params: { id: 'l-rejected' } });
        assert.strictEqual(res.status, 200);
        assert.strictEqual((await res.json()).restored, false);
        assert.strictEqual(mockListings.get('l-rejected')?.visibility, 'hidden');
        assert.strictEqual(mockListings.get('l-rejected')?.status, 'rejected');
    });

    console.log(`\n📊 RESULTS: ${passed} / ${passed + failed} tests passed`);
    if (failed > 0) process.exit(1);
}

main().catch((err) => { console.error(err); process.exit(1); });
