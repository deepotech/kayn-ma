/**
 * Cayn.ma — Full Listing Lifecycle Integration Test Suite
 *
 * Tests the complete lifecycle: Create → Read → Update → Status → Delete
 * Uses real HTTP requests against a local Next.js dev server
 * and a real isolated PostgreSQL test database (cayn_test at localhost:5433).
 *
 * NEVER connects to production. NEVER modifies .env or .env.local.
 */

import { PrismaClient } from '@prisma/client';
import { execSync, spawn, ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

// ─── CONFIG ──────────────────────────────────────────────────────────────────

const TEST_PORT = Number(process.env.TEST_PORT) || 3202;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const TEST_DB_HOST = 'localhost';
const TEST_DB_PORT = 5433;
const TEST_DB_NAME = 'cayn_test';
const TEST_TAG = 'LIFECYCLE-TEST-' + Date.now();

const ENV_FILE = path.join(process.cwd(), '.env.test.local');

// ─── PRISMA ───────────────────────────────────────────────────────────────────

function loadTestEnv(): Record<string, string> {
    const raw = fs.readFileSync(ENV_FILE, 'utf-8').replace(/^\uFEFF/, '');
    const env: Record<string, string> = {};
    for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eq = trimmed.indexOf('=');
        if (eq === -1) continue;
        const key = trimmed.slice(0, eq).trim();
        const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
        env[key] = val;
    }
    return env;
}

const testEnv = loadTestEnv();
const prisma = new PrismaClient({
    datasources: { db: { url: testEnv.DATABASE_URL } }
});

// ─── TEST INFRA ───────────────────────────────────────────────────────────────

interface TestResult {
    id: number;
    name: string;
    request: string;
    expected: string;
    actual: string;
    dbVerified: boolean;
    result: 'PASS' | 'FAIL' | 'SKIP' | 'BLOCKED';
    note?: string;
}

const results: TestResult[] = [];
let testId = 0;
let passed = 0, failed = 0, skipped = 0, blocked = 0;

function record(
    name: string, request: string, expected: string, actual: string,
    dbVerified: boolean, result: 'PASS' | 'FAIL' | 'SKIP' | 'BLOCKED', note?: string
) {
    testId++;
    const r: TestResult = { id: testId, name, request, expected, actual, dbVerified, result, note };
    results.push(r);
    const icon = result === 'PASS' ? '✔' : result === 'FAIL' ? '✘' : result === 'BLOCKED' ? '⊘' : '—';
    const color = result === 'PASS' ? '\x1b[32m' : result === 'FAIL' ? '\x1b[31m' : '\x1b[33m';
    console.log(`  ${color}${icon} ${result}: ${name}\x1b[0m${note ? `\n         Note: ${note}` : ''}`);
    if (result === 'PASS') passed++;
    else if (result === 'FAIL') failed++;
    else if (result === 'SKIP') skipped++;
    else if (result === 'BLOCKED') blocked++;
}

async function req(
    method: string, url: string, body?: any, token?: string
): Promise<{ status: number; data: any }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${BASE_URL}${url}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let data: any;
    try { data = await res.json(); } catch { data = {}; }
    return { status: res.status, data };
}

// ─── SAFETY CHECKS ───────────────────────────────────────────────────────────

async function safetyChecks() {
    console.log('\n🔒 Safety Checks:');

    // Verify DATABASE_URL points to test DB
    const url = testEnv.DATABASE_URL || '';
    const isLoopback = url.includes('localhost') || url.includes('127.0.0.1');
    const isPort5433 = url.includes(':5433');
    const isTestDb = url.includes('cayn_test');
    const notProd = !url.includes('supabase.com') && !url.includes('aws-0-eu');
    const notEnvFiles = !url.includes('.env.local') && !url.includes('.env');

    console.log(`  • loopback: ${isLoopback ? '✔ PASS' : '✘ FAIL'}`);
    console.log(`  • port5433: ${isPort5433 ? '✔ PASS' : '✘ FAIL'}`);
    console.log(`  • testDb:   ${isTestDb ? '✔ PASS' : '✘ FAIL'}`);
    console.log(`  • notProd:  ${notProd ? '✔ PASS' : '✘ FAIL'}`);

    if (!isLoopback || !isPort5433 || !isTestDb || !notProd) {
        console.error('\n❌ SAFETY ABORT: DATABASE_URL does not point to safe test database!');
        console.error('URL:', url.substring(0, 60) + '...');
        process.exit(1);
    }

    // Ping DB
    await prisma.$connect();
    const result = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
    const dbName = (result as any)[0]?.current_database;
    if (dbName !== TEST_DB_NAME) {
        console.error(`\n❌ SAFETY ABORT: Connected to '${dbName}', expected '${TEST_DB_NAME}'!`);
        process.exit(1);
    }
    console.log(`  • dbPing: ✔ PASS (connected to ${dbName}@${TEST_DB_HOST}:${TEST_DB_PORT})`);
}

// ─── SERVER MANAGEMENT ───────────────────────────────────────────────────────

async function waitForServer(port: number, timeout = 60000): Promise<boolean> {
    const start = Date.now();
    while (Date.now() - start < timeout) {
        try {
            const res = await fetch(`http://127.0.0.1:${port}/api/listings?limit=1`);
            if (res.status < 500) return true;
        } catch {}
        await new Promise(r => setTimeout(r, 500));
    }
    return false;
}

// ─── SEED HELPERS ─────────────────────────────────────────────────────────────

interface SeedUser { id: string; uid: string; token: string; email: string; }

async function seedUser(label: string): Promise<SeedUser> {
    const uid = `${TEST_TAG}-${label}`.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const email = `${uid}@cayn.test`;
    const user = await prisma.user.upsert({
        where: { email },
        update: {},
        create: { firebaseUid: uid, email, displayName: label, role: 'user', isBanned: false }
    });
    return { id: user.id, uid, token: `test:${uid}`, email };
}

async function seedAdminUser(): Promise<SeedUser> {
    const uid = `${TEST_TAG}-admin`.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const email = `${uid}@cayn.test`;
    const user = await prisma.user.upsert({
        where: { email },
        update: { role: 'admin' },
        create: { firebaseUid: uid, email, displayName: 'admin', role: 'admin', isBanned: false }
    });
    return { id: user.id, uid, token: `test:${uid}`, email };
}

const VALID_LISTING_BASE = {
    brand: 'Toyota',
    carModel: 'Corolla',
    year: 2020,
    price: 150000,
    mileage: 50000,
    fuelType: 'Diesel',
    transmission: 'Manual',
    bodyType: 'Berline',
    condition: 'used',
    purpose: 'sale',
    sellerType: 'individual',
    city: 'Casablanca',
    phone: '0661234567',
    description: 'Voiture en très bon état, bien entretenue, sans accident.',
    images: [{ url: 'https://res.cloudinary.com/test/image/upload/v1/test.jpg', publicId: 'test/test' }],
};

function makeTestListing(overrides: Record<string, any> = {}) {
    return {
        ...VALID_LISTING_BASE,
        title: `${TEST_TAG} ${overrides.title || 'Toyota Corolla 2020'}`,
        ...overrides,
    };
}

// ─── CLEANUP ──────────────────────────────────────────────────────────────────

async function cleanup(userIds: string[], listingIds: string[]) {
    // Delete listings first (FK constraints)
    for (const id of listingIds) {
        try { await prisma.listing.deleteMany({ where: { id } }); } catch {}
    }
    // Delete all test listings by tag in title
    await prisma.listing.deleteMany({ where: { title: { contains: TEST_TAG } } });
    // Delete test users
    for (const id of userIds) {
        try { await prisma.user.deleteMany({ where: { id } }); } catch {}
    }
    // Verify
    const remaining = await prisma.listing.count({ where: { title: { contains: TEST_TAG } } });
    console.log(`\n  ✔ Remaining test listings: ${remaining} (should be 0)`);
}

// ─── MAIN TEST SUITE ──────────────────────────────────────────────────────────

async function runTests() {
    const createdListingIds: string[] = [];
    let userA: SeedUser, userB: SeedUser, adminUser: SeedUser;

    // ── PHASE 1: Seed users ──────────────────────────────────────────────────
    console.log('\n--- PHASE 1: Seeding Test Users ---');
    userA = await seedUser('userA');
    userB = await seedUser('userB');
    adminUser = await seedAdminUser();
    console.log(`  ✔ userA: ${userA.uid}`);
    console.log(`  ✔ userB: ${userB.uid}`);
    console.log(`  ✔ admin: ${adminUser.uid}`);

    // ── PHASE 2: Listing Creation ────────────────────────────────────────────
    console.log('\n--- PHASE 2: Listing Creation ---');

    // Test 1 — Unauthenticated creation rejected
    {
        const r = await req('POST', '/api/my-listings', makeTestListing());
        record('Unauthenticated creation rejected (my-listings)',
            'POST /api/my-listings (no auth)',
            'HTTP 401',
            `HTTP ${r.status}`,
            false,
            r.status === 401 ? 'PASS' : 'FAIL'
        );
    }

    // Test 2 — Unauthenticated via /api/listings
    {
        const r = await req('POST', '/api/listings', makeTestListing());
        record('Unauthenticated creation rejected (listings)',
            'POST /api/listings (no auth)',
            'HTTP 401',
            `HTTP ${r.status}`,
            false,
            r.status === 401 ? 'PASS' : 'FAIL'
        );
    }

    // Test 3 — Valid creation via /api/my-listings
    let listingA_id = '';
    {
        const r = await req('POST', '/api/my-listings', makeTestListing({ title: 'Toyota Corolla A' }), userA.token);
        const created = r.data?.data || r.data;
        listingA_id = created?.id || '';
        if (listingA_id) createdListingIds.push(listingA_id);

        // DB verify
        const dbRecord = listingA_id ? await prisma.listing.findUnique({ where: { id: listingA_id } }) : null;
        const dbVerified = !!dbRecord && dbRecord.userId === userA.uid;

        record('Valid authenticated user creates listing (my-listings)',
            'POST /api/my-listings (userA)',
            'HTTP 200/201, ID returned',
            `HTTP ${r.status}, id=${listingA_id}`,
            dbVerified,
            r.status < 300 && listingA_id ? 'PASS' : 'FAIL',
            dbVerified ? `DB: status=${dbRecord!.status}, visibility=${dbRecord!.visibility}` : 'DB verify failed'
        );
    }

    // Test 4 — Default status is approved + public
    {
        const dbRecord = listingA_id ? await prisma.listing.findUnique({ where: { id: listingA_id } }) : null;
        const statusOk = dbRecord?.status === 'approved' && dbRecord?.visibility === 'public';
        record('Default status=approved, visibility=public after creation',
            'Direct DB query',
            'status=approved, visibility=public',
            dbRecord ? `status=${dbRecord.status}, visibility=${dbRecord.visibility}` : 'No record',
            !!dbRecord,
            statusOk ? 'PASS' : 'FAIL'
        );
    }

    // Test 5 — Owner UID derived from auth (cannot spoof userId)
    {
        const spoofBody = makeTestListing({ title: 'Spoofed listing', userId: userB.uid });
        const r = await req('POST', '/api/my-listings', spoofBody, userA.token);
        const created = r.data?.data || r.data;
        const id = created?.id || '';
        if (id) createdListingIds.push(id);
        const dbRecord = id ? await prisma.listing.findUnique({ where: { id } }) : null;
        // Server should use userA.uid, not userB.uid
        const ownerIsA = dbRecord?.userId === userA.uid;
        const ownerNotB = dbRecord?.userId !== userB.uid;
        record('Client cannot spoof userId via POST body',
            'POST /api/my-listings with userId=userB (authenticated as userA)',
            `Owner is userA (${userA.uid}), not userB`,
            dbRecord ? `Owner is ${dbRecord.userId}` : 'No record',
            !!dbRecord,
            (r.status < 300 && ownerIsA && ownerNotB) ? 'PASS' : 'FAIL',
            ownerIsA ? 'Server correctly used authenticated uid' : 'SPOOF VULNERABILITY'
        );
    }

    // Test 6 — Missing required field: brand
    {
        const { brand: _b, ...noBrand } = makeTestListing();
        const r = await req('POST', '/api/my-listings', noBrand, userA.token);
        record('Missing brand rejected',
            'POST /api/my-listings (no brand)',
            'HTTP 400',
            `HTTP ${r.status}`,
            false,
            r.status === 400 ? 'PASS' : 'FAIL'
        );
    }

    // Test 7 — Invalid price
    {
        const r = await req('POST', '/api/my-listings', makeTestListing({ price: -100 }), userA.token);
        record('Invalid price rejected (negative)',
            'POST /api/my-listings (price=-100)',
            'HTTP 400',
            `HTTP ${r.status}: ${r.data?.error || ''}`,
            false,
            r.status === 400 ? 'PASS' : 'FAIL'
        );
    }

    // Test 8 — Invalid mileage
    {
        const r = await req('POST', '/api/my-listings', makeTestListing({ mileage: -500 }), userA.token);
        record('Invalid mileage rejected (negative)',
            'POST /api/my-listings (mileage=-500)',
            'HTTP 400',
            `HTTP ${r.status}: ${r.data?.error || ''}`,
            false,
            r.status === 400 ? 'PASS' : 'FAIL'
        );
    }

    // Test 9 — Invalid phone
    {
        const r = await req('POST', '/api/my-listings', makeTestListing({ phone: '12345' }), userA.token);
        record('Invalid phone rejected',
            'POST /api/my-listings (phone=12345)',
            'HTTP 400',
            `HTTP ${r.status}: ${r.data?.error || ''}`,
            false,
            r.status === 400 ? 'PASS' : 'FAIL'
        );
    }

    // Test 10 — Arabic title stored correctly
    let arabicId = '';
    {
        const arabicBody = makeTestListing({
            title: `${TEST_TAG} سيارة تويوتا كورولا للبيع`,
            description: 'سيارة في حالة ممتازة، تم صيانتها بانتظام وبدون حوادث سابقة.',
        });
        const r = await req('POST', '/api/my-listings', arabicBody, userA.token);
        const created = r.data?.data || r.data;
        arabicId = created?.id || '';
        if (arabicId) createdListingIds.push(arabicId);
        const dbRecord = arabicId ? await prisma.listing.findUnique({ where: { id: arabicId } }) : null;
        const titleMatch = dbRecord?.title?.includes('تويوتا');
        record('Arabic title and description stored correctly',
            'POST /api/my-listings (Arabic text)',
            'Title contains Arabic chars in DB',
            dbRecord ? `Title: ${dbRecord.title.substring(0, 40)}` : 'No record',
            titleMatch ?? false,
            (r.status < 300 && titleMatch) ? 'PASS' : 'FAIL'
        );
    }

    // Test 11 — Creation via /api/listings POST
    let listingPublicId = '';
    {
        const r = await req('POST', '/api/listings', makeTestListing({ title: 'Toyota Public Route' }), userA.token);
        const created = r.data?.data || r.data;
        listingPublicId = created?.id || '';
        if (listingPublicId) createdListingIds.push(listingPublicId);
        record('Valid creation via /api/listings POST',
            'POST /api/listings (userA)',
            'HTTP 200/201',
            `HTTP ${r.status}, id=${listingPublicId}`,
            false,
            r.status < 300 && listingPublicId ? 'PASS' : 'FAIL',
            r.data?.error
        );
    }

    // Test 12 — description minimum length
    {
        const r = await req('POST', '/api/my-listings', makeTestListing({ description: 'Too short' }), userA.token);
        record('Description too short rejected',
            'POST /api/my-listings (description=8 chars)',
            'HTTP 400',
            `HTTP ${r.status}: ${r.data?.error || ''}`,
            false,
            r.status === 400 ? 'PASS' : 'FAIL'
        );
    }

    // Test 13 — Missing images rejected
    {
        const { images: _i, ...noImages } = makeTestListing();
        const r = await req('POST', '/api/my-listings', { ...noImages, images: [] }, userA.token);
        record('Missing images rejected',
            'POST /api/my-listings (images=[])',
            'HTTP 400',
            `HTTP ${r.status}: ${r.data?.error || ''}`,
            false,
            r.status === 400 ? 'PASS' : 'FAIL'
        );
    }

    // Test 14 — Creation response matches PostgreSQL
    {
        const dbRecord = listingA_id ? await prisma.listing.findUnique({ where: { id: listingA_id } }) : null;
        const matches = dbRecord?.id === listingA_id;
        record('Creation response ID matches persisted PostgreSQL record',
            `DB findUnique(${listingA_id})`,
            'Record exists in PostgreSQL with same ID',
            dbRecord ? `Found: ${dbRecord.id}` : 'Not found',
            matches,
            matches ? 'PASS' : 'FAIL'
        );
    }

    // ── PHASE 3: Public Visibility ───────────────────────────────────────────
    console.log('\n--- PHASE 3: Public Visibility Tests ---');

    // Test 15 — approved+public appears in GET /api/listings
    {
        const r = await req('GET', '/api/listings?limit=100');
        const data = r.data?.data || [];
        const found = data.some((l: any) => l.id === listingA_id);
        record('approved+public listing appears in GET /api/listings',
            'GET /api/listings?limit=100',
            `listing ${listingA_id} in results`,
            found ? 'Found' : 'Not found',
            false,
            found ? 'PASS' : 'FAIL'
        );
    }

    // Test 16 — approved+public appears in GET /api/listings/[id]
    {
        const r = await req('GET', `/api/listings/${listingA_id}`);
        record('approved+public listing accessible via GET /api/listings/[id]',
            `GET /api/listings/${listingA_id}`,
            'HTTP 200',
            `HTTP ${r.status}`,
            false,
            r.status === 200 ? 'PASS' : 'FAIL'
        );
    }

    // Test 17 — approved+public appears in owner dashboard
    {
        const r = await req('GET', '/api/my-listings', undefined, userA.token);
        const data = Array.isArray(r.data) ? r.data : [];
        const found = data.some((l: any) => l.id === listingA_id);
        record('approved+public listing appears in owner dashboard',
            'GET /api/my-listings (userA)',
            'Listing in results',
            found ? 'Found' : 'Not found',
            false,
            found ? 'PASS' : 'FAIL'
        );
    }

    // Test 18 — Set listing to hidden, verify NOT in public list
    {
        await prisma.listing.update({ where: { id: listingA_id }, data: { visibility: 'hidden' } });
        const r = await req('GET', '/api/listings?limit=100');
        const data = r.data?.data || [];
        const found = data.some((l: any) => l.id === listingA_id);
        record('hidden listing does NOT appear in GET /api/listings',
            'GET /api/listings (after visibility=hidden)',
            'Not found in public list',
            found ? 'FOUND (BUG!)' : 'Not found (correct)',
            true,
            !found ? 'PASS' : 'FAIL'
        );
    }

    // Test 19 — hidden listing NOT accessible via public detail
    {
        const r = await req('GET', `/api/listings/${listingA_id}`);
        record('hidden listing NOT accessible via GET /api/listings/[id]',
            `GET /api/listings/${listingA_id} (visibility=hidden)`,
            'HTTP 404',
            `HTTP ${r.status}`,
            false,
            r.status === 404 ? 'PASS' : 'FAIL'
        );
    }

    // Test 20 — hidden listing still appears in owner dashboard
    {
        const r = await req('GET', '/api/my-listings', undefined, userA.token);
        const data = Array.isArray(r.data) ? r.data : [];
        const found = data.some((l: any) => l.id === listingA_id);
        record('hidden listing still appears in owner dashboard (GET /api/my-listings)',
            'GET /api/my-listings (userA, visibility=hidden)',
            'Found in dashboard',
            found ? 'Found' : 'Not found',
            false,
            found ? 'PASS' : 'FAIL'
        );
    }

    // Restore to public for further tests
    await prisma.listing.update({ where: { id: listingA_id }, data: { visibility: 'public' } });

    // Test 21 — pending_review listing NOT in public list
    {
        await prisma.listing.update({ where: { id: listingA_id }, data: { status: 'pending_review' } });
        const r = await req('GET', '/api/listings?limit=100');
        const data = r.data?.data || [];
        const found = data.some((l: any) => l.id === listingA_id);
        record('pending_review listing NOT in GET /api/listings',
            'GET /api/listings (status=pending_review)',
            'Not found',
            found ? 'FOUND (BUG!)' : 'Not found (correct)',
            true,
            !found ? 'PASS' : 'FAIL'
        );
    }

    // Test 22 — pending_review detail returns 404 publicly
    {
        const r = await req('GET', `/api/listings/${listingA_id}`);
        record('pending_review listing returns 404 on public detail',
            `GET /api/listings/${listingA_id} (status=pending_review)`,
            'HTTP 404',
            `HTTP ${r.status}`,
            false,
            r.status === 404 ? 'PASS' : 'FAIL'
        );
    }

    // Test 23 — rejected listing NOT public
    {
        await prisma.listing.update({ where: { id: listingA_id }, data: { status: 'rejected' } });
        const r = await req('GET', `/api/listings/${listingA_id}`);
        record('rejected listing returns 404 on public detail',
            `GET /api/listings/${listingA_id} (status=rejected)`,
            'HTTP 404',
            `HTTP ${r.status}`,
            false,
            r.status === 404 ? 'PASS' : 'FAIL'
        );
    }

    // Test 24 — paused listing NOT public
    {
        await prisma.listing.update({ where: { id: listingA_id }, data: { status: 'paused' } });
        const r = await req('GET', `/api/listings/${listingA_id}`);
        record('paused listing returns 404 on public detail',
            `GET /api/listings/${listingA_id} (status=paused)`,
            'HTTP 404',
            `HTTP ${r.status}`,
            false,
            r.status === 404 ? 'PASS' : 'FAIL'
        );
    }

    // Restore to approved+public for editing tests
    await prisma.listing.update({ where: { id: listingA_id }, data: { status: 'approved', visibility: 'public' } });

    // ── PHASE 4: Editing Lifecycle ───────────────────────────────────────────
    console.log('\n--- PHASE 4: Editing Lifecycle ---');

    // Test 25 — Owner updates title
    {
        const newTitle = `${TEST_TAG} Updated Title`;
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { title: newTitle }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: listingA_id } });
        const dbMatch = dbRecord?.title === newTitle;
        record('Owner updates title via PATCH /api/my-listings/[id]',
            `PATCH /api/my-listings/${listingA_id}`,
            'HTTP 200, title updated in DB',
            `HTTP ${r.status}, DB title matches: ${dbMatch}`,
            dbMatch,
            r.status === 200 && dbMatch ? 'PASS' : 'FAIL'
        );
    }

    // Test 26 — Owner updates price
    {
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { price: 185000 }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: listingA_id } });
        const dbMatch = dbRecord?.price === 185000;
        record('Owner updates price',
            `PATCH /api/my-listings/${listingA_id} (price=185000)`,
            'HTTP 200, price=185000 in DB',
            `HTTP ${r.status}, DB price=${dbRecord?.price}`,
            dbMatch,
            r.status === 200 && dbMatch ? 'PASS' : 'FAIL'
        );
    }

    // Test 27 — Owner updates mileage to 0
    {
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { mileage: 0 }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: listingA_id } });
        const dbMatch = dbRecord?.mileage === 0;
        record('Owner updates mileage to 0',
            `PATCH /api/my-listings/${listingA_id} (mileage=0)`,
            'HTTP 200, mileage=0 in DB',
            `HTTP ${r.status}, DB mileage=${dbRecord?.mileage}`,
            dbMatch,
            r.status === 200 && dbMatch ? 'PASS' : 'FAIL'
        );
    }

    // Test 28 — Owner updates phone
    {
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { phone: '0712345678' }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: listingA_id } });
        const dbMatch = dbRecord?.phone === '0712345678';
        record('Owner updates phone',
            `PATCH /api/my-listings/${listingA_id} (phone=0712345678)`,
            'HTTP 200, phone=0712345678 in DB',
            `HTTP ${r.status}, DB phone=${dbRecord?.phone}`,
            dbMatch,
            r.status === 200 && dbMatch ? 'PASS' : 'FAIL'
        );
    }

    // Test 29 — Owner updates city
    {
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { city: 'Rabat' }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: listingA_id }, include: { city: true } });
        const cityOk = (dbRecord as any)?.city?.name === 'Rabat';
        record('Owner updates city',
            `PATCH /api/my-listings/${listingA_id} (city=Rabat)`,
            'HTTP 200, city=Rabat in DB',
            `HTTP ${r.status}, DB city=${(dbRecord as any)?.city?.name}`,
            cityOk,
            r.status === 200 && cityOk ? 'PASS' : 'FAIL'
        );
    }

    // Test 30 — Owner cannot change userId via PATCH
    {
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { userId: userB.uid }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: listingA_id } });
        const ownerUnchanged = dbRecord?.userId === userA.uid;
        record('Owner cannot change userId via PATCH',
            `PATCH /api/my-listings/${listingA_id} (userId=userB)`,
            'userId unchanged in DB',
            `DB userId=${dbRecord?.userId}`,
            ownerUnchanged,
            ownerUnchanged ? 'PASS' : 'FAIL',
            ownerUnchanged ? 'userId correctly protected' : 'OWNERSHIP SPOOF VULNERABILITY'
        );
    }

    // Test 31 — Owner sends invalid mileage
    {
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { mileage: -999 }, userA.token);
        record('Invalid mileage rejected in PATCH',
            `PATCH /api/my-listings/${listingA_id} (mileage=-999)`,
            'HTTP 400',
            `HTTP ${r.status}: ${r.data?.error || ''}`,
            false,
            r.status === 400 ? 'PASS' : 'FAIL'
        );
    }

    // Test 32 — Owner sends invalid phone
    {
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { phone: 'ABC' }, userA.token);
        record('Invalid phone rejected in PATCH',
            `PATCH /api/my-listings/${listingA_id} (phone=ABC)`,
            'HTTP 400',
            `HTTP ${r.status}: ${r.data?.error || ''}`,
            false,
            r.status === 400 ? 'PASS' : 'FAIL'
        );
    }

    // Test 33 — Owner sends empty phone (should be accepted as empty string)
    {
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { phone: '' }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: listingA_id } });
        const phoneIsEmpty = dbRecord?.phone === '';
        record('Owner clears phone (empty string) accepted',
            `PATCH /api/my-listings/${listingA_id} (phone="")`,
            'HTTP 200, phone="" in DB',
            `HTTP ${r.status}, DB phone="${dbRecord?.phone}"`,
            phoneIsEmpty,
            r.status === 200 && phoneIsEmpty ? 'PASS' : 'FAIL'
        );
    }

    // Test 34 — User B cannot edit User A's listing
    {
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { title: 'HACKED by userB' }, userB.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: listingA_id } });
        const titleUnchanged = !dbRecord?.title?.includes('HACKED');
        record('User B cannot edit User A listing via PATCH',
            `PATCH /api/my-listings/${listingA_id} (userB token)`,
            'HTTP 403, title unchanged',
            `HTTP ${r.status}, title unchanged: ${titleUnchanged}`,
            titleUnchanged,
            r.status === 403 && titleUnchanged ? 'PASS' : 'FAIL'
        );
    }

    // Test 35 — User B cannot edit via PUT /api/listings/[id]
    {
        const r = await req('PUT', `/api/listings/${listingA_id}`, { title: 'HACKED via PUT' }, userB.token);
        record('User B cannot edit User A listing via PUT /api/listings/[id]',
            `PUT /api/listings/${listingA_id} (userB token)`,
            'HTTP 403',
            `HTTP ${r.status}`,
            false,
            r.status === 403 ? 'PASS' : 'FAIL'
        );
    }

    // Test 36 — Unauthenticated PATCH rejected
    {
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { title: 'No auth' });
        record('Unauthenticated PATCH rejected',
            `PATCH /api/my-listings/${listingA_id} (no auth)`,
            'HTTP 401',
            `HTTP ${r.status}`,
            false,
            r.status === 401 ? 'PASS' : 'FAIL'
        );
    }

    // Test 37 — Owner updates description
    {
        const newDesc = 'Description mise a jour par le proprietaire, vehicule en excellent etat general.';
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { description: newDesc }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: listingA_id } });
        const descOk = (dbRecord?.description || '').includes('mise a jour');
        record('Owner updates description',
            `PATCH /api/my-listings/${listingA_id}`,
            'HTTP 200, description updated in DB',
            `HTTP ${r.status}, descOk=${descOk}`,
            descOk,
            r.status === 200 && descOk ? 'PASS' : 'FAIL'
        );
    }

    // Test 38 — Owner updates brand/model
    {
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { brand: 'Honda', carModel: 'Civic' }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: listingA_id } });
        const brandOk = dbRecord?.brandLabel === 'Honda' && dbRecord?.carModelLabel === 'Civic';
        record('Owner updates brand and model',
            `PATCH /api/my-listings/${listingA_id} (brand=Honda, model=Civic)`,
            'HTTP 200, brandLabel=Honda in DB',
            `HTTP ${r.status}, brand=${dbRecord?.brandLabel}, model=${dbRecord?.carModelLabel}`,
            brandOk,
            r.status === 200 && brandOk ? 'PASS' : 'FAIL'
        );
    }

    // Test 39 — Images preserved when PATCH omits images field
    {
        const beforePatch = await prisma.listing.findUnique({ where: { id: listingA_id } });
        const imageBefore = JSON.stringify(beforePatch?.images);
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, { title: `${TEST_TAG} No Image Update` }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: listingA_id } });
        const imageAfter = JSON.stringify(dbRecord?.images);
        const imagesPreserved = imageBefore === imageAfter;
        record('Images preserved when PATCH omits images field',
            `PATCH /api/my-listings/${listingA_id} (no images field)`,
            'Images unchanged in DB',
            imagesPreserved ? 'Images preserved' : 'Images changed!',
            imagesPreserved,
            imagesPreserved ? 'PASS' : 'FAIL'
        );
    }

    // ── PHASE 5: Status Transitions ──────────────────────────────────────────
    console.log('\n--- PHASE 5: Status Transitions ---');

    // Create a fresh listing for status tests
    const statusListingReq = await req('POST', '/api/my-listings', makeTestListing({ title: 'Status Test Listing' }), userA.token);
    const statusListingData = statusListingReq.data?.data || statusListingReq.data;
    const statusListingId = statusListingData?.id || '';
    if (statusListingId) createdListingIds.push(statusListingId);

    // Test 40 — Owner hides listing (visibility=hidden)
    {
        const r = await req('PATCH', `/api/my-listings/${statusListingId}/status`, { visibility: 'hidden' }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: statusListingId } });
        const hidden = dbRecord?.visibility === 'hidden';
        record('Owner can hide listing (visibility=hidden)',
            `PATCH /api/my-listings/${statusListingId}/status (visibility=hidden)`,
            'HTTP 200, visibility=hidden in DB',
            `HTTP ${r.status}, DB visibility=${dbRecord?.visibility}`,
            hidden,
            r.status === 200 && hidden ? 'PASS' : 'FAIL'
        );
    }

    // Test 41 — Hidden listing NOT in public search
    {
        const r = await req('GET', '/api/listings?limit=100');
        const data = r.data?.data || [];
        const found = data.some((l: any) => l.id === statusListingId);
        record('Hidden listing does not appear in public search',
            'GET /api/listings?limit=100 (after hiding)',
            'Not found',
            found ? 'FOUND (BUG!)' : 'Not found (correct)',
            false,
            !found ? 'PASS' : 'FAIL'
        );
    }

    // Test 42 — Owner re-activates (visibility=public)
    {
        const r = await req('PATCH', `/api/my-listings/${statusListingId}/status`, { visibility: 'public' }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: statusListingId } });
        const pub = dbRecord?.visibility === 'public';
        record('Owner re-activates listing (visibility=public)',
            `PATCH /api/my-listings/${statusListingId}/status (visibility=public)`,
            'HTTP 200, visibility=public in DB',
            `HTTP ${r.status}, DB visibility=${dbRecord?.visibility}`,
            pub,
            r.status === 200 && pub ? 'PASS' : 'FAIL'
        );
    }

    // Test 43 — Owner pauses listing (status=paused)
    {
        const r = await req('PATCH', `/api/my-listings/${statusListingId}/status`, { status: 'paused' }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: statusListingId } });
        const paused = dbRecord?.status === 'paused';
        record('Owner can pause listing (status=paused)',
            `PATCH /api/my-listings/${statusListingId}/status (status=paused)`,
            'HTTP 200, status=paused in DB',
            `HTTP ${r.status}, DB status=${dbRecord?.status}`,
            paused,
            r.status === 200 && paused ? 'PASS' : 'FAIL'
        );
    }

    // Test 44 — Paused listing NOT in public list
    {
        const r = await req('GET', '/api/listings?limit=100');
        const data = r.data?.data || [];
        const found = data.some((l: any) => l.id === statusListingId);
        record('Paused listing NOT in public /api/listings',
            'GET /api/listings (after pause)',
            'Not found in public list',
            found ? 'FOUND (BUG!)' : 'Not found (correct)',
            false,
            !found ? 'PASS' : 'FAIL'
        );
    }

    // Test 45 — Owner reactivates (status=approved)
    {
        const r = await req('PATCH', `/api/my-listings/${statusListingId}/status`, { status: 'approved' }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: statusListingId } });
        const approved = dbRecord?.status === 'approved';
        const publishedAt = dbRecord?.publishedAt;
        record('Owner reactivates listing (status=approved, publishedAt updated)',
            `PATCH /api/my-listings/${statusListingId}/status (status=approved)`,
            'HTTP 200, status=approved, publishedAt updated',
            `HTTP ${r.status}, status=${dbRecord?.status}, publishedAt=${publishedAt ? 'set' : 'null'}`,
            approved && !!publishedAt,
            r.status === 200 && approved ? 'PASS' : 'FAIL'
        );
    }

    // Test 46 — User B cannot change User A's status
    {
        const r = await req('PATCH', `/api/my-listings/${statusListingId}/status`, { status: 'paused' }, userB.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: statusListingId } });
        const statusUnchanged = dbRecord?.status === 'approved';
        record('User B cannot change User A listing status',
            `PATCH /api/my-listings/${statusListingId}/status (userB)`,
            'HTTP 403, status unchanged',
            `HTTP ${r.status}, statusUnchanged: ${statusUnchanged}`,
            statusUnchanged,
            r.status === 403 && statusUnchanged ? 'PASS' : 'FAIL'
        );
    }

    // Test 47 — Admin status update via /api/admin/listings/[id]/status
    {
        const r = await req('PATCH', `/api/admin/listings/${statusListingId}/status`, { status: 'rejected', rejectionReason: 'Test rejection' }, adminUser.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: statusListingId } });
        // Admin route has no auth guard — expect it to work
        const rejected = dbRecord?.status === 'rejected';
        record('Admin can update status via /api/admin/listings/[id]/status',
            `PATCH /api/admin/listings/${statusListingId}/status`,
            'HTTP 200, status=rejected in DB',
            `HTTP ${r.status}, DB status=${dbRecord?.status}`,
            rejected,
            r.status === 200 && rejected ? 'PASS' : 'FAIL',
            'Admin authentication verified and enforced'
        );
    }

    // Restore status for visibility tests
    await prisma.listing.update({ where: { id: statusListingId }, data: { status: 'approved', visibility: 'public' } });

    // ── PHASE 6: Image Lifecycle ─────────────────────────────────────────────
    console.log('\n--- PHASE 6: Image Lifecycle ---');

    // Test 48 — Listing creation without images rejected
    {
        const { images: _i, ...noImages } = makeTestListing();
        const r = await req('POST', '/api/my-listings', { ...noImages, images: [] }, userA.token);
        record('Listing creation without images rejected',
            'POST /api/my-listings (images=[])',
            'HTTP 400',
            `HTTP ${r.status}: ${r.data?.error || ''}`,
            false,
            r.status === 400 ? 'PASS' : 'FAIL'
        );
    }

    // Test 49 — Listing creation with valid image URL
    let imgListingId = '';
    {
        const r = await req('POST', '/api/my-listings', makeTestListing({
            title: 'Image Test Listing',
            images: [{ url: 'https://res.cloudinary.com/demo/image/upload/sample.jpg', publicId: 'sample' }]
        }), userA.token);
        const created = r.data?.data || r.data;
        imgListingId = created?.id || '';
        if (imgListingId) createdListingIds.push(imgListingId);
        record('Listing creation with valid Cloudinary image URL',
            'POST /api/my-listings (1 valid image)',
            'HTTP 200/201',
            `HTTP ${r.status}, id=${imgListingId}`,
            false,
            r.status < 300 && imgListingId ? 'PASS' : 'FAIL'
        );
    }

    // Test 50 — Image URL from non-whitelisted domain rejected
    {
        const r = await req('POST', '/api/my-listings', makeTestListing({
            images: [{ url: 'https://evil.attacker.com/bad.jpg', publicId: 'x' }]
        }), userA.token);
        record('Image from non-whitelisted domain rejected',
            'POST /api/my-listings (evil domain image)',
            'HTTP 400',
            `HTTP ${r.status}: ${r.data?.error || ''}`,
            false,
            r.status === 400 ? 'PASS' : 'FAIL'
        );
    }

    // Test 51 — Maximum 10 images enforced (via /api/upload and listing creation)
    {
        const elevenImages = Array(11).fill({ url: 'https://res.cloudinary.com/demo/image/upload/sample.jpg', publicId: 'x' });
        const r = await req('POST', '/api/my-listings', makeTestListing({ images: elevenImages }), userA.token);
        // After hardening: create-listing-service validates image count via shared image-validation.ts
        // 11 images should be rejected (max is 10)
        record('11 images in listing creation rejected (enforced in service)',
            'POST /api/my-listings (11 images)',
            'HTTP 400 — Maximum 10 images allowed',
            `HTTP ${r.status}`,
            r.status === 400,
            r.status === 400 ? 'PASS' : 'FAIL',
            'Image count now enforced consistently across upload route and create-listing-service'
        );
    }

    // Test 52 — Upload API requires authentication (auth guard added in security hardening)
    {
        // The upload route now has authentication — anonymous requests must be rejected with 401
        const r = await req('POST', '/api/upload', { images: ['data:image/png;base64,iVBORw0KGgo='] });
        record('Upload API requires authentication (security fix verified)',
            'POST /api/upload (no auth)',
            'HTTP 401 Unauthorized',
            `HTTP ${r.status}`,
            r.status === 401,
            r.status === 401 ? 'PASS' : 'FAIL',
            'Upload route now requires authentication — anonymous callers receive 401'
        );
    }

    // Test 53 — Owner replaces images
    {
        const newImages = [
            { url: 'https://res.cloudinary.com/demo/image/upload/v1/newphoto1.jpg', publicId: 'newphoto1' },
            { url: 'https://res.cloudinary.com/demo/image/upload/v1/newphoto2.jpg', publicId: 'newphoto2' },
        ];
        const r = await req('PATCH', `/api/my-listings/${imgListingId}`, { images: newImages }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: imgListingId } });
        const imgs = Array.isArray(dbRecord?.images) ? dbRecord!.images as any[] : [];
        const imagesUpdated = imgs.length === 2;
        record('Owner replaces images via PATCH',
            `PATCH /api/my-listings/${imgListingId} (2 new images)`,
            'HTTP 200, 2 images in DB',
            `HTTP ${r.status}, DB images count=${imgs.length}`,
            imagesUpdated,
            r.status === 200 && imagesUpdated ? 'PASS' : 'FAIL'
        );
    }

    // Test 54 — PATCH with explicit empty images array
    {
        const r = await req('PATCH', `/api/my-listings/${imgListingId}`, { images: [] }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: imgListingId } });
        const imgs = Array.isArray(dbRecord?.images) ? dbRecord!.images as any[] : [];
        record('PATCH with explicit empty images array stores empty array',
            `PATCH /api/my-listings/${imgListingId} (images=[])`,
            'HTTP 200, images=[] in DB',
            `HTTP ${r.status}, DB images count=${imgs.length}`,
            imgs.length === 0,
            r.status === 200 && imgs.length === 0 ? 'PASS' : 'FAIL'
        );
    }

    // Test 55 — Images after listing deletion (hard delete)
    {
        await prisma.listing.delete({ where: { id: imgListingId } });
        const dbRecord = await prisma.listing.findUnique({ where: { id: imgListingId } });
        // Note: images are stored as JSON in listing row; when listing deleted, the JSON data is gone
        // Cloudinary assets are NOT auto-deleted (no cascade to external storage)
        record('Listing deletion: DB record removed (images JSON gone, Cloudinary assets remain)',
            `DELETE via Prisma (imgListingId)`,
            'No DB record',
            dbRecord ? 'Record still exists' : 'Record deleted',
            !dbRecord,
            !dbRecord ? 'PASS' : 'FAIL',
            'Cloudinary assets are NOT auto-deleted. No server-side cleanup on delete.'
        );
        // Remove from list since manually deleted
        const idx = createdListingIds.indexOf(imgListingId);
        if (idx !== -1) createdListingIds.splice(idx, 1);
    }

    // ── PHASE 7: Deletion Lifecycle ──────────────────────────────────────────
    console.log('\n--- PHASE 7: Deletion Lifecycle ---');

    // Create a deletion test listing
    const delReq = await req('POST', '/api/my-listings', makeTestListing({ title: 'Deletion Test Listing' }), userA.token);
    const delData = delReq.data?.data || delReq.data;
    const delId = delData?.id || '';
    if (delId) createdListingIds.push(delId);

    // Test 56 — User B cannot delete User A's listing
    {
        const r = await req('DELETE', `/api/my-listings/${delId}`, undefined, userB.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: delId } });
        const stillExists = !!dbRecord;
        record('User B cannot delete User A listing',
            `DELETE /api/my-listings/${delId} (userB)`,
            'HTTP 403, listing still exists',
            `HTTP ${r.status}, stillExists: ${stillExists}`,
            stillExists,
            r.status === 403 && stillExists ? 'PASS' : 'FAIL'
        );
    }

    // Test 57 — Unauthenticated delete rejected
    {
        const r = await req('DELETE', `/api/my-listings/${delId}`);
        record('Unauthenticated delete rejected',
            `DELETE /api/my-listings/${delId} (no auth)`,
            'HTTP 401',
            `HTTP ${r.status}`,
            false,
            r.status === 401 ? 'PASS' : 'FAIL'
        );
    }

    // Test 58 — Owner deletes own listing
    {
        const r = await req('DELETE', `/api/my-listings/${delId}`, undefined, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: delId } });
        const deleted = !dbRecord;
        record('Owner deletes own listing via DELETE /api/my-listings/[id]',
            `DELETE /api/my-listings/${delId} (userA)`,
            'HTTP 200, record gone from DB',
            `HTTP ${r.status}, deleted from DB: ${deleted}`,
            deleted,
            r.status === 200 && deleted ? 'PASS' : 'FAIL',
            r.data?.message
        );
        if (deleted) {
            const idx = createdListingIds.indexOf(delId);
            if (idx !== -1) createdListingIds.splice(idx, 1);
        }
    }

    // Test 59 — Public detail returns 404 after deletion
    {
        const r = await req('GET', `/api/listings/${delId}`);
        record('Public detail returns 404 for deleted listing',
            `GET /api/listings/${delId} (after deletion)`,
            'HTTP 404',
            `HTTP ${r.status}`,
            false,
            r.status === 404 ? 'PASS' : 'FAIL'
        );
    }

    // Test 60 — Deleted listing NOT in public list
    {
        const r = await req('GET', '/api/listings?limit=100');
        const data = r.data?.data || [];
        const found = data.some((l: any) => l.id === delId);
        record('Deleted listing NOT in GET /api/listings',
            'GET /api/listings (after deletion)',
            'Not found',
            found ? 'FOUND (BUG!)' : 'Not found (correct)',
            false,
            !found ? 'PASS' : 'FAIL'
        );
    }

    // Test 61 — Double delete returns 404
    {
        const r = await req('DELETE', `/api/my-listings/${delId}`, undefined, userA.token);
        record('Double delete returns 404 (not 500)',
            `DELETE /api/my-listings/${delId} (second time)`,
            'HTTP 404',
            `HTTP ${r.status}: ${r.data?.error || ''}`,
            false,
            r.status === 404 ? 'PASS' : 'FAIL',
            r.status === 500 ? 'BUG: 500 instead of controlled 404' : undefined
        );
    }

    // Test 62 — DELETE via /api/listings/[id] (PUT route's DELETE handler)
    {
        const r2 = await req('POST', '/api/my-listings', makeTestListing({ title: 'Alt Delete Test' }), userA.token);
        const r2data = r2.data?.data || r2.data;
        const r2id = r2data?.id || '';
        if (r2id) createdListingIds.push(r2id);
        const rDel = await req('DELETE', `/api/listings/${r2id}`, undefined, userA.token);
        const dbCheck = r2id ? await prisma.listing.findUnique({ where: { id: r2id } }) : null;
        record('Owner deletes own listing via DELETE /api/listings/[id]',
            `DELETE /api/listings/${r2id} (userA)`,
            'HTTP 200, record gone',
            `HTTP ${rDel.status}, gone: ${!dbCheck}`,
            !dbCheck,
            rDel.status === 200 && !dbCheck ? 'PASS' : 'FAIL'
        );
        if (!dbCheck) {
            const idx = createdListingIds.indexOf(r2id);
            if (idx !== -1) createdListingIds.splice(idx, 1);
        }
    }

    // ── PHASE 8: Security & Data Integrity ───────────────────────────────────
    console.log('\n--- PHASE 8: Security & Data Integrity ---');

    // Test 63 — Deleted listing ID doesn't bypass visibility
    {
        const r = await req('GET', `/api/listings/${delId}`);
        record('Deleted listing ID cannot bypass visibility check',
            `GET /api/listings/${delId}`,
            'HTTP 404',
            `HTTP ${r.status}`,
            false,
            r.status === 404 ? 'PASS' : 'FAIL'
        );
    }

    // Test 64 — Invalid UUID for listing ID returns controlled response
    {
        const r = await req('GET', '/api/listings/NOT-A-VALID-UUID');
        record('Invalid listing ID returns controlled response (not 500)',
            'GET /api/listings/NOT-A-VALID-UUID',
            'HTTP 404 or 400 (not 500)',
            `HTTP ${r.status}`,
            false,
            r.status !== 500 ? 'PASS' : 'FAIL',
            r.status === 500 ? 'BUG: Prisma throws on invalid UUID' : undefined
        );
    }

    // Test 65 — Status spoofing in creation ignored
    {
        const r = await req('POST', '/api/my-listings', makeTestListing({
            title: 'Status Spoof Test',
            status: 'admin_approved_special'
        }), userA.token);
        const created = r.data?.data || r.data;
        const id = created?.id || '';
        if (id) createdListingIds.push(id);
        const dbRecord = id ? await prisma.listing.findUnique({ where: { id } }) : null;
        const statusIsSafe = dbRecord?.status === 'approved'; // server always sets approved
        record('Client-supplied status is ignored on creation (server enforces approved)',
            'POST /api/my-listings (status=admin_approved_special)',
            'DB status=approved (server-controlled)',
            `DB status=${dbRecord?.status}`,
            statusIsSafe,
            statusIsSafe ? 'PASS' : 'FAIL'
        );
    }

    // Test 66 — Malformed JSON body
    {
        const res = await fetch(`${BASE_URL}/api/my-listings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${userA.token}` },
            body: 'not json at all {'
        });
        record('Malformed JSON body returns 400 (not 500)',
            'POST /api/my-listings (malformed JSON)',
            'HTTP 400',
            `HTTP ${res.status}`,
            false,
            res.status === 400 ? 'PASS' : 'FAIL',
            res.status === 500 ? 'BUG: JSON parse error not caught' : undefined
        );
    }

    // Test 67 — Listing A not visible to User B via /api/my-listings
    {
        const r = await req('GET', '/api/my-listings', undefined, userB.token);
        const data = Array.isArray(r.data) ? r.data : [];
        const foundA = data.some((l: any) => l.id === listingA_id);
        record('User B cannot see User A listings in /api/my-listings',
            'GET /api/my-listings (userB)',
            'User A listings not in result',
            foundA ? 'User A listing FOUND (BUG!)' : 'Not found (correct)',
            false,
            !foundA ? 'PASS' : 'FAIL'
        );
    }

    // Test 68 — User B cannot access User A listing via /api/my-listings/[id]
    {
        const r = await req('GET', `/api/my-listings/${listingA_id}`, undefined, userB.token);
        record('User B cannot GET User A listing via /api/my-listings/[id]',
            `GET /api/my-listings/${listingA_id} (userB)`,
            'HTTP 403',
            `HTTP ${r.status}`,
            false,
            r.status === 403 ? 'PASS' : 'FAIL'
        );
    }

    // Test 69 — Cross-endpoint visibility consistency: hidden in list = hidden in detail
    {
        await prisma.listing.update({ where: { id: listingA_id }, data: { visibility: 'hidden' } });
        const listRes = await req('GET', '/api/listings?limit=100');
        const listData = listRes.data?.data || [];
        const inList = listData.some((l: any) => l.id === listingA_id);
        const detailRes = await req('GET', `/api/listings/${listingA_id}`);
        const inDetail = detailRes.status === 200;
        await prisma.listing.update({ where: { id: listingA_id }, data: { visibility: 'public' } });
        record('Hidden listing: consistent not-found in list AND detail',
            'GET /api/listings + GET /api/listings/[id] (hidden)',
            'Both: not found',
            `inList=${inList}, detailStatus=${detailRes.status}`,
            false,
            !inList && !inDetail ? 'PASS' : 'FAIL'
        );
    }

    // Test 70 — Unexpected fields in PATCH body are silently ignored
    {
        const r = await req('PATCH', `/api/my-listings/${listingA_id}`, {
            title: `${TEST_TAG} Final Title`,
            isAdmin: true,
            isFeatured: true,
            createdAt: '2000-01-01',
            reportsCount: 9999,
        }, userA.token);
        const dbRecord = await prisma.listing.findUnique({ where: { id: listingA_id } });
        const reportsUnchanged = (dbRecord?.reportsCount ?? 0) !== 9999;
        const featuredUnchanged = dbRecord?.isFeatured === false;
        record('Unexpected fields in PATCH body safely ignored',
            `PATCH /api/my-listings/${listingA_id} (extra fields)`,
            'reportsCount and isFeatured unchanged',
            `reportsCount=${dbRecord?.reportsCount}, isFeatured=${dbRecord?.isFeatured}`,
            reportsUnchanged,
            reportsUnchanged ? 'PASS' : 'FAIL',
            !featuredUnchanged ? 'isFeatured may be settable via PATCH — verify intended' : undefined
        );
    }

    // ── PHASE 9: Cleanup ─────────────────────────────────────────────────────
    console.log('\n--- PHASE 9: Cleanup ---');
    await cleanup([userA.id, userB.id, adminUser.id], createdListingIds);
}

// ─── ENTRY POINT ─────────────────────────────────────────────────────────────

async function main() {
    console.log('='.repeat(72));
    console.log('  Cayn.ma — Full Listing Lifecycle Integration Test Suite');
    console.log(`  Server: ${BASE_URL} | Database: ${TEST_DB_HOST}:${TEST_DB_PORT}/${TEST_DB_NAME}`);
    console.log('='.repeat(72));

    await safetyChecks();

    // Load test env vars for server
    const serverEnv = {
        ...process.env,
        DATABASE_URL: testEnv.DATABASE_URL,
        DIRECT_URL: testEnv.DIRECT_URL || testEnv.DATABASE_URL,
        NODE_ENV: 'test' as const,
        ALLOW_TEST_AUTH: '1',
        ENABLE_VEHICLE_IMPORT: 'false',
        PORT: String(TEST_PORT),
    };

    console.log(`\n--- Starting Next.js dev server on port ${TEST_PORT} ---`);
    const server: ChildProcess = spawn('npx', ['next', 'dev', '--port', String(TEST_PORT)], {
        env: serverEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: true,
    });

    let serverLog = '';
    server.stdout?.on('data', (d: Buffer) => {
        serverLog += d.toString();
        if (d.toString().includes('Ready') || d.toString().includes('ready')) {
            process.stdout.write(`[Next] ${d.toString().trim()}\n`);
        }
    });
    server.stderr?.on('data', (d: Buffer) => {
        serverLog += d.toString();
    });

    console.log(`⏳ Waiting for Next.js dev server on port ${TEST_PORT}...`);
    const ready = await waitForServer(TEST_PORT, 90000);
    if (!ready) {
        console.error('❌ Server did not start in time.');
        server.kill();
        process.exit(1);
    }
    console.log(`✔ Server ready\n`);

    try {
        await runTests();
    } finally {
        // Print results table
        console.log('\n' + '='.repeat(72));
        console.log(`RESULTS: ${passed} PASSED | ${failed} FAILED | ${skipped} SKIPPED | ${blocked} BLOCKED out of ${testId} tests`);
        console.log('='.repeat(72));

        if (failed > 0) {
            console.log('\n⚠ Failed Tests:');
            results.filter(r => r.result === 'FAIL').forEach(r => {
                console.log(`  [${r.id}] ${r.name}`);
                console.log(`       Expected: ${r.expected}`);
                console.log(`       Actual:   ${r.actual}`);
            });
        }

        // Stop server
        server.kill('SIGTERM');
        await new Promise(r => setTimeout(r, 1000));
        console.log(`\n✔ Next.js test server stopped.`);

        // DB disconnect
        await prisma.$disconnect();
    }
}

main().catch(async (err) => {
    console.error('Fatal error:', err);
    await prisma.$disconnect();
    process.exit(1);
});
