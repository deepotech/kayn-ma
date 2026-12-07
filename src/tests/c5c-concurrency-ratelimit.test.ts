/**
 * c5c-concurrency-ratelimit.test.ts
 *
 * Focused regression tests for:
 * 1. User-scoped advisory lock serialization between POST /api/agency/register
 *    and POST /api/admin/agency-claims (APPROVE), plus cross-route 1:1 ownership check.
 * 2. Lazy pruning of expired entries in rateLimitMap without deleting active entries
 *    or changing RATE_LIMIT_MAX (5) / RATE_LIMIT_WINDOW (60_000 ms).
 *
 * Run with:
 *   node --experimental-strip-types src/tests/c5c-concurrency-ratelimit.test.ts
 */

import * as assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MOCK_DB_SPECIFIER = 'mock://c5c-conc-db';
const MOCK_AGENCY_AUTH_SPECIFIER = 'mock://c5c-conc-agency-auth';
const MOCK_AUTH_SPECIFIER = 'mock://c5c-conc-auth';
const MOCK_FIREBASE_ADMIN_SPECIFIER = 'mock://c5c-conc-firebase-admin';
const MOCK_NEXT_CACHE_SPECIFIER = 'mock://c5c-conc-next-cache';
const MOCK_PRISMA_CLIENT_SPECIFIER = 'mock://c5c-conc-prisma-client';

// Simulated PostgreSQL advisory lock queue keyed by lock string
const advisoryLocks = new Map<string, Promise<void>>();
const advisoryLockReleases = new Map<string, () => void>();
const observedLockKeys: string[] = [];

async function acquireSimulatedAdvisoryLock(key: string) {
    observedLockKeys.push(key);
    while (advisoryLocks.has(key)) {
        await advisoryLocks.get(key);
    }
    let release!: () => void;
    const p = new Promise<void>((resolve) => {
        release = resolve;
    });
    advisoryLocks.set(key, p);
    advisoryLockReleases.set(key, release);
    return () => {
        advisoryLocks.delete(key);
        advisoryLockReleases.delete(key);
        release();
    };
}

let businesses: Array<{ id: string; ownerId: string | null; slug: string; verificationStatus: string }> = [];
let claims: Array<{
    id: string;
    agencyId: string;
    userId: string;
    status: string;
    createdAt: Date;
}> = [];

(globalThis as any).__mockPrismaC5CConc = {
    $transaction: async (fn: (tx: any) => Promise<any>) => {
        const heldReleases: Array<() => void> = [];
        const txProxy = {
            ...(globalThis as any).__mockPrismaC5CConc,
            $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
                const sql = strings.join('?');
                assert.ok(sql.includes('pg_advisory_xact_lock'), 'Expected pg_advisory_xact_lock query');
                const lockKey = String(values[0] || '');
                const release = await acquireSimulatedAdvisoryLock(lockKey);
                heldReleases.push(release);
                return 1;
            },
        };
        try {
            return await fn(txProxy);
        } finally {
            for (const rel of heldReleases) rel();
        }
    },
    city: {
        findUnique: async ({ where }: any) => {
            if (where?.slug === 'marrakech') {
                return { id: 'city-1', name: 'Marrakech', slug: 'marrakech' };
            }
            return null;
        },
    },
    business: {
        findUnique: async ({ where }: any) => {
            return businesses.find((b) => (where?.id ? b.id === where.id : b.slug === where?.slug)) || null;
        },
        findFirst: async ({ where }: any) => {
            return (
                businesses.find((b) => {
                    if (where?.ownerId !== undefined && b.ownerId !== where.ownerId) return false;
                    if (where?.id?.not !== undefined && b.id === where.id.not) return false;
                    return true;
                }) || null
            );
        },
        create: async ({ data }: any) => {
            // Simulate small DB write delay to expose non-locked races
            await new Promise((r) => setTimeout(r, 15));
            const row = {
                id: `biz-${businesses.length + 1}`,
                ownerId: data.ownerId ?? null,
                slug: data.slug,
                verificationStatus: data.verificationStatus ?? 'PENDING',
            };
            businesses.push(row);
            return row;
        },
        updateMany: async ({ where, data }: any) => {
            await new Promise((r) => setTimeout(r, 15));
            let count = 0;
            for (const b of businesses) {
                if (b.id === where.id && (!where.verificationStatus?.not || b.verificationStatus !== where.verificationStatus.not)) {
                    Object.assign(b, data);
                    count++;
                }
            }
            return { count };
        },
        findUniqueOrThrow: async ({ where }: any) => {
            const found = businesses.find((b) => b.id === where.id);
            if (!found) throw new Error('Not found');
            return found;
        },
    },
    agencyClaim: {
        updateMany: async ({ where, data }: any) => {
            let count = 0;
            for (const c of claims) {
                if (where.id?.not) {
                    if (c.agencyId === where.agencyId && c.id !== where.id.not && c.status === where.status) {
                        Object.assign(c, data);
                        count++;
                    }
                } else if (c.id === where.id && c.status === where.status) {
                    Object.assign(c, data);
                    count++;
                }
            }
            return { count };
        },
        findUnique: async ({ where }: any) => claims.find((c) => c.id === where.id) || null,
        findUniqueOrThrow: async ({ where }: any) => {
            const c = claims.find((x) => x.id === where.id);
            if (!c) throw new Error('Claim not found');
            const agency = businesses.find((b) => b.id === c.agencyId);
            return { ...c, agency };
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
        if (specifier === '@/lib/agency-auth') return { url: MOCK_AGENCY_AUTH_SPECIFIER, shortCircuit: true };
        if (specifier === '@/lib/auth') return { url: MOCK_AUTH_SPECIFIER, shortCircuit: true };
        if (specifier === '@/lib/firebase-admin') return { url: MOCK_FIREBASE_ADMIN_SPECIFIER, shortCircuit: true };
        if (specifier === 'next/cache') return { url: MOCK_NEXT_CACHE_SPECIFIER, shortCircuit: true };
        if (specifier === '@prisma/client') return { url: MOCK_PRISMA_CLIENT_SPECIFIER, shortCircuit: true };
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
            return { format: 'module', shortCircuit: true, source: 'export default globalThis.__mockPrismaC5CConc;' };
        }
        if (url === MOCK_AGENCY_AUTH_SPECIFIER) {
            return {
                format: 'module',
                shortCircuit: true,
                source: 'export async function getAuthenticatedUser() { return { id: "user-race-1", firebaseUid: "fb-1", email: "race@kayn.ma", role: "user" }; }',
            };
        }
        if (url === MOCK_AUTH_SPECIFIER) {
            return {
                format: 'module',
                shortCircuit: true,
                source: `
                    export function getClientIp() { return "198.51.100.200"; }
                    export async function requireAdmin() { return { authorized: true, user: { dbUserId: "admin-1", role: "admin" } }; }
                    export async function requireStrictAdmin() { return { authorized: true, user: { dbUserId: "admin-1", role: "admin" } }; }
                `,
            };
        }
        if (url === MOCK_FIREBASE_ADMIN_SPECIFIER) {
            return { format: 'module', shortCircuit: true, source: 'export const auth = {};' };
        }
        if (url === MOCK_NEXT_CACHE_SPECIFIER) {
            return { format: 'module', shortCircuit: true, source: 'export function revalidatePath() {}' };
        }
        if (url === MOCK_PRISMA_CLIENT_SPECIFIER) {
            return {
                format: 'module',
                shortCircuit: true,
                source: `
                    export const Prisma = {};
                    export class PrismaClient {}
                    export const Listing = {};
                    export const AgencyClaimStatus = { PENDING: "PENDING", APPROVED: "APPROVED", REJECTED: "REJECTED" };
                `,
            };
        }
        return nextLoad(url, context);
    },
});

async function main() {
    const { NextRequest } = await import('next/server');
    const registerPath = '../app/api/agency/register/route.ts';
    const claimsPath = '../app/api/admin/agency-claims/route.ts';
    const rateLimitPath = '../lib/listings/create-listing-service.ts';

    const { POST: registerPost } = await import(registerPath);
    const { PATCH: claimsPatch } = await import(claimsPath);
    const { checkRateLimit, getRateLimitCacheSize } = await import(rateLimitPath);

    let passed = 0;
    let failed = 0;

    async function test(name: string, fn: () => Promise<void> | void) {
        businesses = [];
        claims = [];
        observedLockKeys.length = 0;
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

    console.log('\nRunning C5-C Concurrency & Rate-Limit Cleanup tests...');

    await test('1. Concurrent register + admin claim approval for the same user serialize on shared advisory lock and allow only 1 ownership', async () => {
        businesses = [
            { id: 'biz-unclaimed', ownerId: null, slug: 'unclaimed-agency', verificationStatus: 'UNVERIFIED' },
        ];
        claims = [
            { id: 'claim-1', agencyId: 'biz-unclaimed', userId: 'user-race-1', status: 'PENDING', createdAt: new Date() },
        ];

        const regReq = new NextRequest('http://localhost:3000/api/agency/register', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                name: 'New User Agency',
                city: 'marrakech',
                address: '123 Avenue Mohammed V',
                phone: '+212600000001',
            }),
        });

        const claimReq = new NextRequest('http://localhost:3000/api/admin/agency-claims', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                claimId: 'claim-1',
                action: 'APPROVE',
            }),
        });

        const [regRes, claimRes] = await Promise.all([registerPost(regReq), claimsPatch(claimReq)]);
        const statuses = [regRes.status, claimRes.status].sort();

        // Exactly one succeeds (200 or 201) and the other fails with 409
        assert.ok(
            (statuses[0] === 200 && statuses[1] === 409) || (statuses[0] === 201 && statuses[1] === 409),
            `Expected one success and one 409 conflict, got ${statuses.join(', ')}`
        );

        const ownedByUser = businesses.filter((b) => b.ownerId === 'user-race-1');
        assert.equal(ownedByUser.length, 1, 'User must own at most 1 Business');
        assert.deepEqual(observedLockKeys, ['agency_owner:user-race-1', 'agency_owner:user-race-1']);
    });

    await test('2. Admin claim approval rejects assigning a second agency to an existing owner (409)', async () => {
        businesses = [
            { id: 'biz-existing', ownerId: 'user-race-1', slug: 'existing-agency', verificationStatus: 'VERIFIED' },
            { id: 'biz-target', ownerId: null, slug: 'target-agency', verificationStatus: 'UNVERIFIED' },
        ];
        claims = [
            { id: 'claim-2', agencyId: 'biz-target', userId: 'user-race-1', status: 'PENDING', createdAt: new Date() },
        ];

        const claimReq = new NextRequest('http://localhost:3000/api/admin/agency-claims', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                claimId: 'claim-2',
                action: 'APPROVE',
            }),
        });

        const res = await claimsPatch(claimReq);
        assert.equal(res.status, 409);
        assert.equal(businesses.find((b) => b.id === 'biz-target')?.ownerId, null);
    });

    await test('3. rateLimitMap lazily prunes expired entries while preserving active entries and 5/60s limit', () => {
        const realDateNow = Date.now;
        const baseNow = realDateNow() + 120_000;
        let fakeNow = baseNow;
        Date.now = () => fakeNow;

        try {
            // Seed 20 expired entries at baseNow
            for (let i = 0; i < 20; i++) {
                assert.equal(checkRateLimit(`expired-ip-${i}`), true);
            }
            const sizeAfterExpiredSeed = getRateLimitCacheSize();
            assert.ok(sizeAfterExpiredSeed >= 20);

            // At baseNow + 50s (within 60s window), create an active entry and exhaust its 5 allowed requests
            fakeNow = baseNow + 50_000;
            for (let i = 0; i < 5; i++) {
                assert.equal(checkRateLimit('active-ip-1'), true, `Request ${i + 1} should be allowed`);
            }
            assert.equal(checkRateLimit('active-ip-1'), false, '6th request within 60s must be blocked');

            // At baseNow + 61s, expired-ip-* (>60s old) expire, while active-ip-1 (11s old) is still active
            fakeNow = baseNow + 61_000;
            assert.equal(checkRateLimit('cleanup-trigger-ip'), true);

            // Expired entries should have been pruned
            assert.ok(getRateLimitCacheSize() < sizeAfterExpiredSeed, 'Expired entries should be pruned');

            // Active entry must STILL be preserved and blocked
            assert.equal(checkRateLimit('active-ip-1'), false, 'Active entry must not be pruned');

            // After active-ip-1 passes its own 60s window (baseNow + 111s), it resets cleanly
            fakeNow = baseNow + 111_000;
            assert.equal(checkRateLimit('active-ip-1'), true, 'Active entry should reset after 60s window');
        } finally {
            Date.now = realDateNow;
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
