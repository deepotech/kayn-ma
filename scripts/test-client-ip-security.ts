/**
 * Cayn.ma — Client IP Trust, Normalization & Rate-Limiting Security Tests
 *
 * Verifies:
 * 1. Valid IPv4 and IPv6 extraction via getClientIp
 * 2. IPv6 case and equivalent representation normalization
 * 3. Missing and malformed headers return 'unknown' and reject anonymous reports (400)
 * 4. Spoofed X-Forwarded-For is ignored when Railway X-Real-IP is present (valid or malformed)
 * 5. Multi-value X-Forwarded-For uses leftmost IP when X-Real-IP is absent
 * 6. Same canonical IP shares rate-limit and anonymous deduplication key
 * 7. Authenticated reporting and auto-hide threshold (3 distinct auth reports) remain unchanged
 * 8. Listing creation routes (POST /api/listings, POST /api/my-listings) use getClientIp
 */

import assert from 'assert';
import Module from 'module';
import { NextRequest } from 'next/server';

process.env.ALLOW_TEST_AUTH = '1';
(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

const now = new Date();
const mockUsers = new Map<string, any>([
    ['u1', { id: 'u1', firebaseUid: 'uid-1', email: 'u1@cayn.ma', displayName: 'U1', role: 'user', isBanned: false, createdAt: now, updatedAt: now }],
    ['u2', { id: 'u2', firebaseUid: 'uid-2', email: 'u2@cayn.ma', displayName: 'U2', role: 'user', isBanned: false, createdAt: now, updatedAt: now }],
    ['u3', { id: 'u3', firebaseUid: 'uid-3', email: 'u3@cayn.ma', displayName: 'U3', role: 'user', isBanned: false, createdAt: now, updatedAt: now }],
]);

const mockListings = new Map<string, any>();
for (const id of ['l-1', 'l-2', 'l-3', 'l-4', 'l-5', 'l-6', 'l-auth', 'l-anon-nohide']) {
    mockListings.set(id, {
        id,
        userId: 'owner-uid',
        status: 'approved',
        visibility: 'public',
        isReported: false,
        reportsCount: 0,
        rejectionReason: null,
        moderatedBy: null,
    });
}

const mockReports: any[] = [];
let seq = 1;

const mockPrisma: any = {
    user: {
        findUnique: async ({ where }: any) => {
            if (where.id) return mockUsers.get(where.id) || null;
            if (where.firebaseUid) return Array.from(mockUsers.values()).find(u => u.firebaseUid === where.firebaseUid) || null;
            return null;
        },
    },
    listing: {
        findUnique: async ({ where }: any) => mockListings.get(where.id) || null,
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
            // Simulate C1 partial unique index: (listingId, reporterIp) WHERE reporterId IS NULL
            if (data.reporterId === null) {
                const dup = mockReports.find(r => r.reporterId === null && r.listingId === data.listingId && r.reporterIp === data.reporterIp);
                if (dup) {
                    const err: any = new Error('Unique constraint failed');
                    err.code = 'P2002';
                    throw err;
                }
            }
            const item = { id: `rep-${seq++}`, ...data, createdAt: new Date() };
            mockReports.push(item);
            return item;
        },
    },
    $transaction: async (arg: any) => typeof arg === 'function' ? arg(mockPrisma) : Promise.all(arg),
};

const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
    if (request === '@/lib/db' || request.endsWith('/lib/db')) {
        return { __esModule: true, default: mockPrisma, prisma: mockPrisma };
    }
    if (request === '@/lib/firebase-admin' || request.endsWith('/lib/firebase-admin')) {
        return {
            __esModule: true,
            auth: {
                verifyIdToken: async (token: string) => {
                    if (token.startsWith('test-token:')) {
                        const [, uid, email] = token.split(':');
                        return { uid, email };
                    }
                    throw new Error('Invalid token');
                },
            },
        };
    }
    if (request === 'next/cache') {
        return { __esModule: true, revalidatePath: () => {} };
    }
    if (request === '@/lib/listings/create-listing-service' || request.endsWith('/create-listing-service')) {
        // Use real create-listing-service rate limiter via origLoad
        return origLoad.apply(this, arguments);
    }
    return origLoad.apply(this, arguments);
};

function makeReq(url: string, headers: Record<string, string> = {}, body?: any) {
    return new NextRequest(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
}

async function run() {
    const { getClientIp } = require('@/lib/auth');
    const reportsRoute = require('@/app/api/reports/route');
    const listingsRoute = require('@/app/api/listings/route');
    const myListingsRoute = require('@/app/api/my-listings/route');

    // 1. Valid IPv4 and IPv6
    assert.strictEqual(getClientIp(makeReq('https://www.cayn.ma/api/reports', { 'x-real-ip': ' 203.0.113.5 ' })), '203.0.113.5');
    assert.strictEqual(getClientIp(makeReq('https://www.cayn.ma/api/reports', { 'x-real-ip': '2001:db8::1' })), '2001:db8::1');

    // 2. IPv6 case and equivalent representation normalization
    const ipv6Expanded = getClientIp(makeReq('https://www.cayn.ma/api/reports', { 'x-real-ip': '2001:0DB8:0000:0000:0000:0000:0000:0001' }));
    const ipv6Compact = getClientIp(makeReq('https://www.cayn.ma/api/reports', { 'x-real-ip': '2001:db8::1' }));
    assert.strictEqual(ipv6Expanded, '2001:db8::1');
    assert.strictEqual(ipv6Expanded, ipv6Compact);
    assert.strictEqual(getClientIp(makeReq('https://www.cayn.ma/api/reports', { 'x-real-ip': '0:0:0:0:0:0:0:1' })), '::1');

    // 3. Missing and malformed headers
    assert.strictEqual(getClientIp(makeReq('https://www.cayn.ma/api/reports')), 'unknown');
    assert.strictEqual(getClientIp(makeReq('https://www.cayn.ma/api/reports', { 'x-real-ip': 'unknown' })), 'unknown');
    assert.strictEqual(getClientIp(makeReq('https://www.cayn.ma/api/reports', { 'x-real-ip': '...' })), 'unknown');
    assert.strictEqual(getClientIp(makeReq('https://www.cayn.ma/api/reports', { 'x-real-ip': '999.999.999.999' })), 'unknown');
    assert.strictEqual(getClientIp(makeReq('https://www.cayn.ma/api/reports', { 'x-real-ip': '1.2.3.4:8080' })), 'unknown');
    assert.strictEqual(getClientIp(makeReq('https://www.cayn.ma/api/reports', { 'x-real-ip': 'fe80::1%eth0' })), 'unknown');

    // Anonymous report rejected with 400 when IP is missing or malformed
    const missingIpRes = await reportsRoute.POST(makeReq('https://www.cayn.ma/api/reports', {}, { listingId: 'l-1', reason: 'spam' }));
    assert.strictEqual(missingIpRes.status, 400);
    const malformedIpRes = await reportsRoute.POST(makeReq('https://www.cayn.ma/api/reports', { 'x-real-ip': '999.999.999.999' }, { listingId: 'l-1', reason: 'spam' }));
    assert.strictEqual(malformedIpRes.status, 400);

    // 4. Spoofed X-Forwarded-For ignored when Railway X-Real-IP is present
    assert.strictEqual(
        getClientIp(makeReq('https://www.cayn.ma/api/reports', {
            'x-real-ip': '198.51.100.10',
            'x-forwarded-for': '203.0.113.99, 10.0.0.1',
        })),
        '198.51.100.10'
    );
    // Malformed X-Real-IP must NOT fall back to spoofed X-Forwarded-For
    assert.strictEqual(
        getClientIp(makeReq('https://www.cayn.ma/api/reports', {
            'x-real-ip': 'not-an-ip',
            'x-forwarded-for': '203.0.113.99',
        })),
        'unknown'
    );

    // 5. Multi-value X-Forwarded-For when X-Real-IP is absent
    assert.strictEqual(
        getClientIp(makeReq('https://www.cayn.ma/api/reports', { 'x-forwarded-for': ' 198.51.100.22 , 10.0.0.2 ' })),
        '198.51.100.22'
    );
    assert.strictEqual(
        getClientIp(makeReq('https://www.cayn.ma/api/reports', { 'x-forwarded-for': 'bad-ip, 198.51.100.22' })),
        'unknown'
    );

    // 6. Same canonical IP shares anonymous deduplication & rate-limit key
    const r1 = await reportsRoute.POST(makeReq(
        'https://www.cayn.ma/api/reports',
        { 'x-real-ip': '2001:0DB8:0000:0000:0000:0000:0000:0077', 'x-forwarded-for': '1.1.1.1' },
        { listingId: 'l-1', reason: 'scam' }
    ));
    assert.strictEqual(r1.status, 201);

    // Equivalent IPv6 + different spoofed XFF hits deduplication on same listing (400)
    const rDup = await reportsRoute.POST(makeReq(
        'https://www.cayn.ma/api/reports',
        { 'x-real-ip': '2001:db8::77', 'x-forwarded-for': '2.2.2.2' },
        { listingId: 'l-1', reason: 'scam' }
    ));
    assert.strictEqual(rDup.status, 400);

    // Same canonical IP across 3 more distinct listings hits 5/hour rate limit on the 6th attempt (r1 + rDup + l-2 + l-3 + l-4 = 5)
    for (const lid of ['l-2', 'l-3', 'l-4']) {
        const res = await reportsRoute.POST(makeReq(
            'https://www.cayn.ma/api/reports',
            { 'x-real-ip': '2001:db8::77', 'x-forwarded-for': `3.3.3.${lid.slice(-1)}` },
            { listingId: lid, reason: 'spam' }
        ));
        assert.strictEqual(res.status, 201, `Expected 201 for ${lid}, got ${res.status}`);
    }
    const rRateLimited = await reportsRoute.POST(makeReq(
        'https://www.cayn.ma/api/reports',
        { 'x-real-ip': '2001:0DB8::77', 'x-forwarded-for': '4.4.4.4' },
        { listingId: 'l-5', reason: 'spam' }
    ));
    assert.strictEqual(rRateLimited.status, 429);

    // 7. Authenticated reporting (even with unknown IP) & auto-hide threshold (3 distinct auth reports)
    for (const [uid, email] of [['uid-1', 'u1@cayn.ma'], ['uid-2', 'u2@cayn.ma'], ['uid-3', 'u3@cayn.ma']]) {
        const res = await reportsRoute.POST(makeReq(
            'https://www.cayn.ma/api/reports',
            { authorization: `Bearer test-token:${uid}:${email}` },
            { listingId: 'l-auth', reason: 'scam' }
        ));
        assert.strictEqual(res.status, 201);
    }
    const authListing = mockListings.get('l-auth');
    assert.strictEqual(authListing.visibility, 'hidden');
    assert.strictEqual(authListing.status, 'pending_review');

    // Anonymous report does NOT auto-hide
    const anonNoHide = await reportsRoute.POST(makeReq(
        'https://www.cayn.ma/api/reports',
        { 'x-real-ip': '198.51.100.88' },
        { listingId: 'l-anon-nohide', reason: 'scam' }
    ));
    assert.strictEqual(anonNoHide.status, 201);
    assert.strictEqual(mockListings.get('l-anon-nohide').visibility, 'public');

    // 8. Listing creation routes use getClientIp (spoofed XFF does not bypass rate limit when X-Real-IP is same)
    // Temporarily disable test-mode rate-limit bypass so create-listing-service enforces RATE_LIMIT_MAX = 5
    const prevNodeEnv = (process.env as Record<string, string | undefined>).NODE_ENV;
    const prevAllowTestAuth = process.env.ALLOW_TEST_AUTH;
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.ALLOW_TEST_AUTH = '0';
    try {
        for (let i = 0; i < 3; i++) {
            const res = await listingsRoute.POST(makeReq(
                'https://www.cayn.ma/api/listings',
                { 'x-real-ip': '2001:0DB8::99', 'x-forwarded-for': `9.9.9.${i}` },
                { website: 'honeypot-fast-exit' }
            ));
            assert.strictEqual(res.status, 201);
        }
        for (let i = 3; i < 5; i++) {
            const res = await myListingsRoute.POST(makeReq(
                'https://www.cayn.ma/api/my-listings',
                { 'x-real-ip': '2001:db8::99', 'x-forwarded-for': `8.8.8.${i}` },
                {}
            ));
            // Unauthorized (401) because no auth header, but rate-limit counter still incremented for 2001:db8::99
            assert.strictEqual(res.status, 401);
        }
        const listingsLimited = await listingsRoute.POST(makeReq(
            'https://www.cayn.ma/api/listings',
            { 'x-real-ip': '2001:db8::99', 'x-forwarded-for': '7.7.7.7' },
            { website: 'honeypot-fast-exit' }
        ));
        assert.strictEqual(listingsLimited.status, 429);

        const myListingsLimited = await myListingsRoute.POST(makeReq(
            'https://www.cayn.ma/api/my-listings',
            { 'x-real-ip': '2001:DB8::99', 'x-forwarded-for': '6.6.6.6' },
            {}
        ));
        assert.strictEqual(myListingsLimited.status, 429);
    } finally {
        (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
        process.env.ALLOW_TEST_AUTH = prevAllowTestAuth;
    }

    console.log('ALL CLIENT IP SECURITY TESTS PASSED!');
}

run().catch((err) => {
    console.error(err);
    process.exit(1);
});
