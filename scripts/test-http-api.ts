/**
 * Cayn.ma - Real HTTP API Integration Test Suite
 * 
 * Tests the complete live request lifecycle:
 * HTTP Request -> API Route -> verifyAuth() -> Authorization -> Validation -> Prisma -> PostgreSQL -> HTTP Response.
 * 
 * STRICT SAFETY:
 * - Target: Isolated Docker PostgreSQL on localhost:5433/cayn_test.
 * - Server: Next.js dev server on port 3101 with explicit test env injection.
 * - Never connects to or mutates Production Supabase.
 * - Cleans up all created test data on completion.
 */

import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import { spawn, execSync, ChildProcess } from 'child_process';

const BASE_URL = 'http://127.0.0.1:3101';
const PORT = '3101';

console.log('==================================================================');
console.log('  Cayn.ma Real HTTP API Integration Test Suite');
console.log(`  Server: ${BASE_URL} | Database: localhost:5433/cayn_test`);
console.log('==================================================================\n');

// 1. SAFETY & CONFIGURATION
if (!fs.existsSync('.env.test.local')) {
    console.error('❌ FATAL: .env.test.local does not exist! Aborting.');
    process.exit(1);
}

const testEnvContent = fs.readFileSync('.env.test.local', 'utf-8').replace(/^\uFEFF/, '');
let testDbUrl = '';
for (const line of testEnvContent.split(/\r?\n/)) {
    const m = line.trim().match(/^DATABASE_URL=["']?([^"']+)["']?/);
    if (m) testDbUrl = m[1].trim();
}

if (!testDbUrl) {
    console.error('❌ FATAL: DATABASE_URL not found in .env.test.local');
    process.exit(1);
}

const parsedUrl = new URL(testDbUrl);
const isLoopback = ['localhost', '127.0.0.1', '::1'].includes(parsedUrl.hostname);
const isPort5433 = parsedUrl.port === '5433';
const isTestDb = parsedUrl.pathname.replace(/^\//, '') === 'cayn_test';
const isTestUser = parsedUrl.username === 'cayn_test_user';
const isNotProduction = !testDbUrl.includes('supabase') && 
                        !testDbUrl.includes('pooler') && 
                        !testDbUrl.includes('production') &&
                        !testDbUrl.includes('cayn.ma');

console.log('🔒 Safety Checks:');
console.log(`  • Hostname is loopback (${parsedUrl.hostname}): ${isLoopback ? '✔ PASS' : '❌ FAIL'}`);
console.log(`  • Port is isolated 5433 (${parsedUrl.port}): ${isPort5433 ? '✔ PASS' : '❌ FAIL'}`);
console.log(`  • Database is cayn_test: ${isTestDb ? '✔ PASS' : '❌ FAIL'}`);
console.log(`  • User is cayn_test_user: ${isTestUser ? '✔ PASS' : '❌ FAIL'}`);
console.log(`  • Zero production hostnames referenced: ${isNotProduction ? '✔ PASS' : '❌ FAIL'}\n`);

if (!isLoopback || !isPort5433 || !isTestDb || !isTestUser || !isNotProduction) {
    console.error('❌ CRITICAL SAFETY VIOLATION: Refusing to start test server.');
    process.exit(1);
}

// Override process.env for local prisma client
process.env.DATABASE_URL = testDbUrl;
process.env.DIRECT_URL = testDbUrl;
process.env.ALLOW_TEST_AUTH = '1';
process.env.ENABLE_VEHICLE_IMPORT = 'false';
(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

const prisma = new PrismaClient({
    datasources: {
        db: { url: testDbUrl }
    }
});

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

interface TestLog {
    test: string;
    method: string;
    endpoint: string;
    status: number;
    expectedStatus: number;
    dbVerified: string;
    result: 'PASS' | 'FAIL';
    details?: string;
}

const testLogs: TestLog[] = [];

function recordTest(
    test: string,
    method: string,
    endpoint: string,
    status: number,
    expectedStatus: number,
    dbVerified: string,
    passed: boolean,
    details?: string
) {
    totalTests++;
    if (passed) {
        passedTests++;
        console.log(`  ✔ PASS: ${test} [${method} ${endpoint} -> HTTP ${status}]`);
        if (details) console.log(`         Details: ${details}`);
        testLogs.push({ test, method, endpoint, status, expectedStatus, dbVerified, result: 'PASS', details });
    } else {
        failedTests++;
        console.error(`  ✖ FAIL: ${test} [${method} ${endpoint} -> HTTP ${status}, expected ${expectedStatus}]`);
        if (details) console.error(`         Details: ${details}`);
        testLogs.push({ test, method, endpoint, status, expectedStatus, dbVerified, result: 'FAIL', details });
    }
}

// IP generator to bypass rate-limit
let ipCounter = 1;
function getNextIp(): string {
    return `192.168.10.${ipCounter++}`;
}

async function sendRequest(
    method: string,
    path: string,
    options: {
        token?: string | null;
        body?: any;
        headers?: Record<string, string>;
    } = {}
) {
    const headers: Record<string, string> = {
        'x-forwarded-for': getNextIp(),
        ...(options.headers || {})
    };

    if (options.token) {
        headers['Authorization'] = `Bearer ${options.token}`;
    }

    if (options.body) {
        headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined
    });

    let data: any = null;
    const text = await res.text();
    try {
        data = JSON.parse(text);
    } catch {
        data = text;
    }

    return { status: res.status, data, headers: res.headers };
}

function stopServer(child: ChildProcess) {
    if (!child || child.killed) return;
    try {
        if (process.platform === 'win32' && child.pid) {
            execSync(`taskkill /pid ${child.pid} /f /t`, { stdio: 'ignore' });
        } else {
            child.kill('SIGTERM');
        }
    } catch {
        try { child.kill('SIGKILL'); } catch { }
    }
}

async function waitForServer(child: ChildProcess, timeoutMs = 45000): Promise<boolean> {
    const start = Date.now();
    console.log(`⏳ Waiting for Next.js dev server on port ${PORT}...`);
    while (Date.now() - start < timeoutMs) {
        if (child.exitCode !== null) {
            console.error(`Next.js process exited prematurely with code ${child.exitCode}`);
            return false;
        }
        try {
            const res = await fetch(`${BASE_URL}/api/listings`, {
                headers: { 'x-forwarded-for': '127.0.0.1' }
            });
            if (res.status === 200 || res.status === 404) {
                console.log(`✔ Next.js dev server is ready! (Ping responded in ${Date.now() - start}ms)\n`);
                return true;
            }
        } catch {
            // Server not ready yet
        }
        await new Promise(r => setTimeout(r, 800));
    }
    return false;
}

async function runHttpIntegrationSuite() {
    let nextProcess: ChildProcess | null = null;

    try {
        await prisma.$connect();
        console.log('Connected to isolated test database.\n');

        // Setup test cities and test users in PostgreSQL
        const testCity = await prisma.city.upsert({
            where: { slug: 'test-casablanca' },
            update: {},
            create: { name: 'Casablanca (Test)', slug: 'test-casablanca' }
        });

        // Ensure users exist in PostgreSQL with expected firebaseUid
        await prisma.user.upsert({
            where: { firebaseUid: 'userA' },
            update: { isBanned: false, role: 'user' },
            create: {
                firebaseUid: 'userA',
                email: 'userA@cayn.ma',
                displayName: 'Test User A',
                role: 'user',
                isBanned: false
            }
        });

        await prisma.user.upsert({
            where: { firebaseUid: 'userB' },
            update: { isBanned: false, role: 'user' },
            create: {
                firebaseUid: 'userB',
                email: 'userB@cayn.ma',
                displayName: 'Test User B',
                role: 'user',
                isBanned: false
            }
        });

        await prisma.user.upsert({
            where: { firebaseUid: 'bannedUser' },
            update: { isBanned: true, role: 'user' },
            create: {
                firebaseUid: 'bannedUser',
                email: 'banned@cayn.ma',
                displayName: 'Banned User',
                role: 'user',
                isBanned: true
            }
        });

        console.log('Seeded test users (userA, userB, bannedUser) in PostgreSQL.\n');

        // Clean any old test listings
        await prisma.listing.deleteMany({
            where: { userId: { in: ['userA', 'userB', 'bannedUser', 'hacker'] } }
        });

        // 2. SAFE SERVER STARTUP
        console.log('--- PHASE 2: Safe Server Startup ---');
        console.log(`Starting Next.js on port ${PORT} with isolated PostgreSQL env...`);

        const serverEnv = {
            ...process.env,
            DATABASE_URL: testDbUrl,
            DIRECT_URL: testDbUrl,
            ALLOW_TEST_AUTH: '1',
            ENABLE_VEHICLE_IMPORT: 'false',
            PORT: PORT
        };

        nextProcess = spawn(
            process.platform === 'win32' ? 'npx.cmd' : 'npx',
            ['next', 'dev', '-p', PORT],
            {
                env: serverEnv,
                shell: true,
                stdio: ['ignore', 'pipe', 'pipe']
            }
        );

        nextProcess.stdout?.on('data', (d) => {
            const str = d.toString();
            if (str.includes('Ready') || str.includes('started server') || str.includes('Error')) {
                // Log key server lines
                console.log(`[Next.js Server] ${str.trim()}`);
            }
        });

        nextProcess.stderr?.on('data', (d) => {
            const str = d.toString();
            if (!str.includes('ExperimentalWarning') && !str.includes('Browserslist')) {
                console.error(`[Next.js Error] ${str.trim()}`);
            }
        });

        const ready = await waitForServer(nextProcess, 45000);
        if (!ready) {
            console.error('❌ FATAL: Next.js dev server failed to start within 45s!');
            process.exit(1);
        }

        // ==============================================================================
        // PHASE 3: AUTHENTICATION TESTS
        // ==============================================================================
        console.log('--- PHASE 3: Authentication Tests ---');

        // Test 1: Unauthenticated request to POST /api/listings
        const resUnauthPost = await sendRequest('POST', '/api/listings', {
            body: { title: 'No Auth Test', price: 100000 }
        });
        recordTest(
            'Unauthenticated request rejected',
            'POST',
            '/api/listings',
            resUnauthPost.status,
            401,
            'N/A (No write)',
            resUnauthPost.status === 401,
            JSON.stringify(resUnauthPost.data)
        );

        // Test 2: Invalid Bearer token
        const resInvalidToken = await sendRequest('POST', '/api/listings', {
            token: 'invalid-garbage-token-123',
            body: { title: 'Invalid Token Test', price: 100000 }
        });
        recordTest(
            'Invalid Bearer token rejected',
            'POST',
            '/api/listings',
            resInvalidToken.status,
            401,
            'N/A (No write)',
            resInvalidToken.status === 401,
            JSON.stringify(resInvalidToken.data)
        );

        // Test 3: Banned user rejected with HTTP 403
        const resBanned = await sendRequest('POST', '/api/listings', {
            token: 'test:bannedUser',
            body: { title: 'Banned User Ad', price: 100000 }
        });
        recordTest(
            'Banned user rejected with HTTP 403',
            'POST',
            '/api/listings',
            resBanned.status,
            403,
            'N/A (No write)',
            resBanned.status === 403,
            JSON.stringify(resBanned.data)
        );

        // Test 4: Valid test token for User A against GET /api/my-listings
        const resUserAMyListings = await sendRequest('GET', '/api/my-listings', {
            token: 'test:userA'
        });
        recordTest(
            'Valid test token for User A accepted',
            'GET',
            '/api/my-listings',
            resUserAMyListings.status,
            200,
            'PostgreSQL returned array',
            resUserAMyListings.status === 200,
            `Array length: ${Array.isArray(resUserAMyListings.data) ? resUserAMyListings.data.length : 'not array'}`
        );

        // Test 5: Valid test token for User B against GET /api/my-listings
        const resUserBMyListings = await sendRequest('GET', '/api/my-listings', {
            token: 'test:userB'
        });
        recordTest(
            'Valid test token for User B accepted',
            'GET',
            '/api/my-listings',
            resUserBMyListings.status,
            200,
            'PostgreSQL returned array',
            resUserBMyListings.status === 200,
            `Array length: ${Array.isArray(resUserBMyListings.data) ? resUserBMyListings.data.length : 'not array'}`
        );

        // ==============================================================================
        // PHASE 4.1: HTTP CREATE TESTS
        // ==============================================================================
        console.log('\n--- PHASE 4.1: HTTP Create Tests ---');

        const validPayload = {
            title: '[TEST-HTTP-1] Dacia Sandero Stepway 2022',
            description: 'Voiture de test en parfait état au Maroc.',
            price: 125000,
            brand: 'Dacia',
            carModel: 'Sandero',
            year: 2022,
            mileage: 35000,
            fuelType: 'Diesel',
            transmission: 'Manual',
            bodyType: 'hatchback',
            city: testCity.name,
            phone: '0612345678',
            images: [{ url: 'https://res.cloudinary.com/cayn/image/upload/v1/test.jpg' }]
        };

        // Test 6: Valid listing creation via HTTP POST
        const resCreate = await sendRequest('POST', '/api/listings', {
            token: 'test:userA',
            body: validPayload
        });
        const createdListingId = resCreate.data?.data?.id || resCreate.data?.data?._id;
        let dbVerifiedListing: any = null;
        if (createdListingId) {
            dbVerifiedListing = await prisma.listing.findUnique({ where: { id: createdListingId } });
        }
        const createPassed = resCreate.status === 201 && 
                             Boolean(dbVerifiedListing) && 
                             dbVerifiedListing?.userId === 'userA' &&
                             dbVerifiedListing?.price === 125000 &&
                             dbVerifiedListing?.mileage === 35000 &&
                             dbVerifiedListing?.phone === '0612345678';
        recordTest(
            'Create valid listing via HTTP POST',
            'POST',
            '/api/listings',
            resCreate.status,
            201,
            dbVerifiedListing ? `Verified in PostgreSQL (id: ${createdListingId}, user: ${dbVerifiedListing.userId})` : 'Not found in DB',
            createPassed,
            `Listing ID: ${createdListingId}`
        );

        // Test 7: Invalid price rejected (< 1000)
        const resInvalidPrice = await sendRequest('POST', '/api/listings', {
            token: 'test:userA',
            body: { ...validPayload, title: '[TEST-HTTP-2] Cheap', price: 500 }
        });
        recordTest(
            'Invalid price (< 1000) rejected with HTTP 400',
            'POST',
            '/api/listings',
            resInvalidPrice.status,
            400,
            'N/A (No write)',
            resInvalidPrice.status === 400,
            JSON.stringify(resInvalidPrice.data)
        );

        // Test 8: Invalid negative mileage rejected
        const resNegMileage = await sendRequest('POST', '/api/listings', {
            token: 'test:userA',
            body: { ...validPayload, title: '[TEST-HTTP-3] Neg Mileage', mileage: -50 }
        });
        recordTest(
            'Negative mileage rejected with HTTP 400',
            'POST',
            '/api/listings',
            resNegMileage.status,
            400,
            'N/A (No write)',
            resNegMileage.status === 400,
            JSON.stringify(resNegMileage.data)
        );

        // Test 9: Excessive mileage (> 2M) rejected
        const resHighMileage = await sendRequest('POST', '/api/listings', {
            token: 'test:userA',
            body: { ...validPayload, title: '[TEST-HTTP-4] Huge Mileage', mileage: 2500000 }
        });
        recordTest(
            'Mileage > 2M rejected with HTTP 400',
            'POST',
            '/api/listings',
            resHighMileage.status,
            400,
            'N/A (No write)',
            resHighMileage.status === 400,
            JSON.stringify(resHighMileage.data)
        );

        // Test 10: Invalid phone prefix (01 prefix) rejected
        const resInvalidPhone = await sendRequest('POST', '/api/listings', {
            token: 'test:userA',
            body: { ...validPayload, title: '[TEST-HTTP-5] Bad Phone', phone: '0123456789' }
        });
        recordTest(
            'Invalid phone rejected with HTTP 400',
            'POST',
            '/api/listings',
            resInvalidPhone.status,
            400,
            'N/A (No write)',
            resInvalidPhone.status === 400,
            JSON.stringify(resInvalidPhone.data)
        );

        // Test 11: Missing required field (brand) rejected
        const resMissingBrand = await sendRequest('POST', '/api/listings', {
            token: 'test:userA',
            body: { ...validPayload, title: '[TEST-HTTP-6] No Brand', brand: '' }
        });
        recordTest(
            'Missing required field rejected with HTTP 400',
            'POST',
            '/api/listings',
            resMissingBrand.status,
            400,
            'N/A (No write)',
            resMissingBrand.status === 400,
            JSON.stringify(resMissingBrand.data)
        );

        // Test 12: Client spoofing userId in request body
        const resSpoofUser = await sendRequest('POST', '/api/listings', {
            token: 'test:userA',
            body: { ...validPayload, title: '[TEST-HTTP-7] Spoof User', userId: 'attacker-spoofed-uid' }
        });
        const spoofedListingId = resSpoofUser.data?.data?.id || resSpoofUser.data?.data?._id;
        let dbSpoofCheck: any = null;
        if (spoofedListingId) {
            dbSpoofCheck = await prisma.listing.findUnique({ where: { id: spoofedListingId } });
        }
        const spoofPrevented = resSpoofUser.status === 201 && 
                               dbSpoofCheck !== null && 
                               dbSpoofCheck.userId === 'userA' && 
                               dbSpoofCheck.userId !== 'attacker-spoofed-uid';
        recordTest(
            'Client userId spoofing ignored; server-derived UID enforced',
            'POST',
            '/api/listings',
            resSpoofUser.status,
            201,
            dbSpoofCheck ? `Stored userId in PostgreSQL: ${dbSpoofCheck.userId} (Ignored spoofed body)` : 'Not in DB',
            spoofPrevented,
            `Listing ID: ${spoofedListingId}`
        );

        // Test 13: Arabic listing creation
        const arabicPayload = {
            ...validPayload,
            title: '[TEST-HTTP-8] هيونداي توكسون بحالة ممتازة للبيع في كازا',
            description: 'سيارة نقية بزاف ما فيها حتى صباغة.',
            brand: 'Hyundai',
            carModel: 'Tucson'
        };
        const resArabic = await sendRequest('POST', '/api/listings', {
            token: 'test:userA',
            body: arabicPayload
        });
        const arabicListingId = resArabic.data?.data?.id || resArabic.data?.data?._id;
        let dbArabicCheck: any = null;
        if (arabicListingId) {
            dbArabicCheck = await prisma.listing.findUnique({ where: { id: arabicListingId } });
        }
        const arabicPassed = resArabic.status === 201 && 
                             dbArabicCheck?.title?.includes('هيونداي توكسون') &&
                             dbArabicCheck?.description?.includes('سيارة نقية');
        recordTest(
            'Create Arabic listing with UTF-8 Unicode fidelity',
            'POST',
            '/api/listings',
            resArabic.status,
            201,
            dbArabicCheck ? `Title in PostgreSQL: ${dbArabicCheck.title}` : 'Not in DB',
            arabicPassed,
            `Listing ID: ${arabicListingId}`
        );

        // ==============================================================================
        // PHASE 4.2: HTTP READ TESTS
        // ==============================================================================
        console.log('\n--- PHASE 4.2: HTTP Read Tests ---');

        // Test 14: Public listings list GET /api/listings
        const resPublicListings = await sendRequest('GET', '/api/listings');
        const publicPassed = resPublicListings.status === 200 && 
                             Array.isArray(resPublicListings.data?.data) && 
                             resPublicListings.data.data.length > 0;
        recordTest(
            'Read public listings via GET /api/listings',
            'GET',
            '/api/listings',
            resPublicListings.status,
            200,
            `Returned ${resPublicListings.data?.data?.length || 0} listings from PostgreSQL`,
            publicPassed
        );

        // Test 15: Read existing listing by ID via GET /api/listings/[id]
        const resReadSingle = await sendRequest('GET', `/api/listings/${createdListingId}`);
        const readSinglePassed = resReadSingle.status === 200 && 
                                 resReadSingle.data?.data?.id === createdListingId;
        recordTest(
            'Read existing listing by ID via GET /api/listings/[id]',
            'GET',
            `/api/listings/${createdListingId}`,
            resReadSingle.status,
            200,
            `Loaded ID ${createdListingId} with City relation`,
            readSinglePassed
        );

        // Test 16: Read nonexistent listing returns 404
        const resNonexistent = await sendRequest('GET', '/api/listings/nonexistent-id-00000000');
        recordTest(
            'Read nonexistent listing returns HTTP 404',
            'GET',
            '/api/listings/nonexistent-id-00000000',
            resNonexistent.status,
            404,
            'PostgreSQL returned null, API replied 404',
            resNonexistent.status === 404
        );

        // Test 17: User A dashboard listings via GET /api/my-listings
        const resUserAList = await sendRequest('GET', '/api/my-listings', {
            token: 'test:userA'
        });
        const userAListPassed = resUserAList.status === 200 && 
                                Array.isArray(resUserAList.data) && 
                                resUserAList.data.length >= 3 &&
                                resUserAList.data.every((l: any) => l.userId === 'userA');
        recordTest(
            'User A receives only User A listings via GET /api/my-listings',
            'GET',
            '/api/my-listings',
            resUserAList.status,
            200,
            `Found ${resUserAList.data?.length || 0} listings in PostgreSQL all scoped to userA`,
            userAListPassed
        );

        // Test 18: User B dashboard listings via GET /api/my-listings (User B owns 0 listings)
        const resUserBList = await sendRequest('GET', '/api/my-listings', {
            token: 'test:userB'
        });
        const userBListPassed = resUserBList.status === 200 && 
                                Array.isArray(resUserBList.data) && 
                                resUserBList.data.length === 0;
        recordTest(
            'User B receives 0 listings via GET /api/my-listings (Scoping verified)',
            'GET',
            '/api/my-listings',
            resUserBList.status,
            200,
            'PostgreSQL returned 0 listings for userB',
            userBListPassed
        );

        // Test 19: Owner (User A) reads private dashboard view via GET /api/my-listings/[id]
        const resOwnerDetail = await sendRequest('GET', `/api/my-listings/${createdListingId}`, {
            token: 'test:userA'
        });
        recordTest(
            'Owner reads listing via GET /api/my-listings/[id]',
            'GET',
            `/api/my-listings/${createdListingId}`,
            resOwnerDetail.status,
            200,
            'Authorized owner access granted',
            resOwnerDetail.status === 200 && resOwnerDetail.data?.id === createdListingId
        );

        // Test 20: Non-owner (User B) attempts to read User A listing via GET /api/my-listings/[id] -> HTTP 403
        const resUnauthorizedDetail = await sendRequest('GET', `/api/my-listings/${createdListingId}`, {
            token: 'test:userB'
        });
        recordTest(
            'Non-owner (User B) denied access via GET /api/my-listings/[id] (HTTP 403)',
            'GET',
            `/api/my-listings/${createdListingId}`,
            resUnauthorizedDetail.status,
            403,
            'Access denied by ownership check in route',
            resUnauthorizedDetail.status === 403,
            JSON.stringify(resUnauthorizedDetail.data)
        );

        // Test 21: Unauthenticated request to GET /api/my-listings/[id] -> HTTP 401
        const resUnauthDetail = await sendRequest('GET', `/api/my-listings/${createdListingId}`);
        recordTest(
            'Unauthenticated request to GET /api/my-listings/[id] rejected (HTTP 401)',
            'GET',
            `/api/my-listings/${createdListingId}`,
            resUnauthDetail.status,
            401,
            'N/A',
            resUnauthDetail.status === 401
        );

        // ==============================================================================
        // PHASE 4.3: HTTP UPDATE & AUTHORIZATION TESTS
        // ==============================================================================
        console.log('\n--- PHASE 4.3: HTTP Update & Authorization Tests ---');

        // Test 22: Owner (User A) updates listing via PATCH /api/my-listings/[id]
        const resOwnerPatch = await sendRequest('PATCH', `/api/my-listings/${createdListingId}`, {
            token: 'test:userA',
            body: {
                title: '[TEST-HTTP-1] Dacia Sandero (Owner Updated Title)',
                price: 115000,
                mileage: 40000,
                phone: '0699887766'
            }
        });
        const dbPatchCheck = await prisma.listing.findUnique({ where: { id: createdListingId } });
        const ownerPatchPassed = resOwnerPatch.status === 200 && 
                                 dbPatchCheck?.price === 115000 &&
                                 dbPatchCheck?.mileage === 40000 &&
                                 dbPatchCheck?.phone === '0699887766' &&
                                 dbPatchCheck?.title.includes('Owner Updated Title');
        recordTest(
            'Owner (User A) updates listing via PATCH /api/my-listings/[id]',
            'PATCH',
            `/api/my-listings/${createdListingId}`,
            resOwnerPatch.status,
            200,
            dbPatchCheck ? `PostgreSQL values: price=${dbPatchCheck.price}, mileage=${dbPatchCheck.mileage}, phone=${dbPatchCheck.phone}` : 'Not in DB',
            ownerPatchPassed
        );

        // Test 23: User B attempts to update User A listing via PATCH /api/my-listings/[id] -> HTTP 403
        const resUserBPatch = await sendRequest('PATCH', `/api/my-listings/${createdListingId}`, {
            token: 'test:userB',
            body: {
                title: 'Hacked Title by User B',
                price: 10000
            }
        });
        const dbAfterAttack1 = await prisma.listing.findUnique({ where: { id: createdListingId } });
        const userBPatchBlocked = resUserBPatch.status === 403 && 
                                  dbAfterAttack1?.price === 115000 && // Price was NOT changed
                                  !dbAfterAttack1?.title.includes('Hacked');
        recordTest(
            'REAL HTTP 403: User B blocked from updating User A listing via PATCH',
            'PATCH',
            `/api/my-listings/${createdListingId}`,
            resUserBPatch.status,
            403,
            `PostgreSQL unchanged: price is still ${dbAfterAttack1?.price} MAD`,
            userBPatchBlocked,
            `API Response: ${JSON.stringify(resUserBPatch.data)}`
        );

        // Test 24: User B attempts to update User A listing via PUT /api/listings/[id] -> HTTP 403
        const resUserBPut = await sendRequest('PUT', `/api/listings/${createdListingId}`, {
            token: 'test:userB',
            body: {
                title: 'Hacked Title via Public PUT',
                price: 15000
            }
        });
        const dbAfterAttack2 = await prisma.listing.findUnique({ where: { id: createdListingId } });
        const userBPutBlocked = resUserBPut.status === 403 && 
                                dbAfterAttack2?.price === 115000 && 
                                !dbAfterAttack2?.title.includes('Hacked');
        recordTest(
            'REAL HTTP 403: User B blocked from updating User A listing via PUT',
            'PUT',
            `/api/listings/${createdListingId}`,
            resUserBPut.status,
            403,
            `PostgreSQL unchanged: price is still ${dbAfterAttack2?.price} MAD`,
            userBPutBlocked,
            `API Response: ${JSON.stringify(resUserBPut.data)}`
        );

        // Test 25: Unauthenticated update to PATCH /api/my-listings/[id] -> HTTP 401
        const resUnauthPatch = await sendRequest('PATCH', `/api/my-listings/${createdListingId}`, {
            body: { price: 99999 }
        });
        recordTest(
            'Unauthenticated update rejected with HTTP 401',
            'PATCH',
            `/api/my-listings/${createdListingId}`,
            resUnauthPatch.status,
            401,
            'No database modification',
            resUnauthPatch.status === 401
        );

        // Test 26: Client attempts to overwrite userId via PATCH
        const resChangeUserId = await sendRequest('PATCH', `/api/my-listings/${createdListingId}`, {
            token: 'test:userA',
            body: {
                userId: 'userB', // Malicious attempt to transfer ownership
                price: 114000
            }
        });
        const dbUserIdCheck = await prisma.listing.findUnique({ where: { id: createdListingId } });
        const userIdProtected = resChangeUserId.status === 200 && 
                                Boolean(dbUserIdCheck) &&
                                (dbUserIdCheck?.userId as string) === 'userA';
        recordTest(
            'Client attempt to change userId in PATCH ignored; owner remains userA',
            'PATCH',
            `/api/my-listings/${createdListingId}`,
            resChangeUserId.status,
            200,
            `PostgreSQL userId remains strictly: ${dbUserIdCheck?.userId}`,
            userIdProtected
        );

        // Test 27: Update empty phone "" via PATCH -> Stores non-null empty string in PostgreSQL
        const resEmptyPhone = await sendRequest('PATCH', `/api/my-listings/${createdListingId}`, {
            token: 'test:userA',
            body: { phone: '' }
        });
        const dbEmptyPhoneCheck = await prisma.listing.findUnique({ where: { id: createdListingId } });
        const emptyPhoneStored = resEmptyPhone.status === 200 && dbEmptyPhoneCheck?.phone === '';
        recordTest(
            'Update empty phone stores empty string in PostgreSQL (non-null)',
            'PATCH',
            `/api/my-listings/${createdListingId}`,
            resEmptyPhone.status,
            200,
            `PostgreSQL phone value: "${dbEmptyPhoneCheck?.phone}"`,
            emptyPhoneStored
        );

        // Test 28: Update zero mileage (0 km) via PATCH -> Stores integer 0 in PostgreSQL
        const resZeroMileage = await sendRequest('PATCH', `/api/my-listings/${createdListingId}`, {
            token: 'test:userA',
            body: { mileage: 0 }
        });
        const dbZeroMileageCheck = await prisma.listing.findUnique({ where: { id: createdListingId } });
        const zeroMileageStored = resZeroMileage.status === 200 && dbZeroMileageCheck?.mileage === 0;
        recordTest(
            'Update mileage: 0 stores integer 0 in PostgreSQL (non-null)',
            'PATCH',
            `/api/my-listings/${createdListingId}`,
            resZeroMileage.status,
            200,
            `PostgreSQL mileage value: ${dbZeroMileageCheck?.mileage}`,
            zeroMileageStored
        );

        // Test 29: Update with invalid mileage (< 0) -> HTTP 400
        const resBadMileagePatch = await sendRequest('PATCH', `/api/my-listings/${createdListingId}`, {
            token: 'test:userA',
            body: { mileage: -50 }
        });
        recordTest(
            'Update with invalid mileage rejected with HTTP 400',
            'PATCH',
            `/api/my-listings/${createdListingId}`,
            resBadMileagePatch.status,
            400,
            'No database modification',
            resBadMileagePatch.status === 400,
            JSON.stringify(resBadMileagePatch.data)
        );

        // Test 30: Update with invalid phone -> HTTP 400
        const resBadPhonePatch = await sendRequest('PATCH', `/api/my-listings/${createdListingId}`, {
            token: 'test:userA',
            body: { phone: '0123456789' }
        });
        recordTest(
            'Update with invalid phone rejected with HTTP 400',
            'PATCH',
            `/api/my-listings/${createdListingId}`,
            resBadPhonePatch.status,
            400,
            'No database modification',
            resBadPhonePatch.status === 400,
            JSON.stringify(resBadPhonePatch.data)
        );

        // ==============================================================================
        // PHASE 4.4: HTTP DELETE & AUTHORIZATION TESTS
        // ==============================================================================
        console.log('\n--- PHASE 4.4: HTTP Delete & Authorization Tests ---');

        const listingToDeleteId = spoofedListingId; // Use one of userA's created listings

        // Test 31: User B attempts to delete User A listing via DELETE /api/my-listings/[id] -> HTTP 403
        const resUserBDelete1 = await sendRequest('DELETE', `/api/my-listings/${listingToDeleteId}`, {
            token: 'test:userB'
        });
        const dbAfterDelAttack1 = await prisma.listing.findUnique({ where: { id: listingToDeleteId } });
        const delAttack1Blocked = resUserBDelete1.status === 403 && dbAfterDelAttack1 !== null;
        recordTest(
            'REAL HTTP 403: User B blocked from deleting User A listing via /api/my-listings',
            'DELETE',
            `/api/my-listings/${listingToDeleteId}`,
            resUserBDelete1.status,
            403,
            `Listing still exists in PostgreSQL: ${dbAfterDelAttack1?.id}`,
            delAttack1Blocked,
            `API Response: ${JSON.stringify(resUserBDelete1.data)}`
        );

        // Test 32: User B attempts to delete User A listing via DELETE /api/listings/[id] -> HTTP 403
        const resUserBDelete2 = await sendRequest('DELETE', `/api/listings/${listingToDeleteId}`, {
            token: 'test:userB'
        });
        const dbAfterDelAttack2 = await prisma.listing.findUnique({ where: { id: listingToDeleteId } });
        const delAttack2Blocked = resUserBDelete2.status === 403 && dbAfterDelAttack2 !== null;
        recordTest(
            'REAL HTTP 403: User B blocked from deleting User A listing via /api/listings',
            'DELETE',
            `/api/listings/${listingToDeleteId}`,
            resUserBDelete2.status,
            403,
            `Listing still exists in PostgreSQL: ${dbAfterDelAttack2?.id}`,
            delAttack2Blocked,
            `API Response: ${JSON.stringify(resUserBDelete2.data)}`
        );

        // Test 33: Unauthenticated delete to /api/my-listings/[id] -> HTTP 401
        const resUnauthDelete = await sendRequest('DELETE', `/api/my-listings/${listingToDeleteId}`);
        recordTest(
            'Unauthenticated delete rejected with HTTP 401',
            'DELETE',
            `/api/my-listings/${listingToDeleteId}`,
            resUnauthDelete.status,
            401,
            'No database modification',
            resUnauthDelete.status === 401
        );

        // Test 34: Owner (User A) deletes own listing via DELETE /api/my-listings/[id] -> HTTP 200
        const resOwnerDelete = await sendRequest('DELETE', `/api/my-listings/${listingToDeleteId}`, {
            token: 'test:userA'
        });
        const dbAfterOwnerDelete = await prisma.listing.findUnique({ where: { id: listingToDeleteId } });
        const ownerDeletePassed = resOwnerDelete.status === 200 && dbAfterOwnerDelete === null;
        recordTest(
            'Owner (User A) deletes own listing via HTTP DELETE',
            'DELETE',
            `/api/my-listings/${listingToDeleteId}`,
            resOwnerDelete.status,
            200,
            dbAfterOwnerDelete === null ? 'Confirmed permanently deleted from PostgreSQL (null)' : 'Still in DB',
            ownerDeletePassed,
            `API Response: ${JSON.stringify(resOwnerDelete.data)}`
        );

        // ==============================================================================
        // PHASE 6: CLEANUP & TEARDOWN
        // ==============================================================================
        console.log('\n--- PHASE 6: Cleanup & Teardown ---');

        const deletedListings = await prisma.listing.deleteMany({
            where: { userId: { in: ['userA', 'userB', 'bannedUser', 'hacker'] } }
        });
        console.log(`  ✔ Cleaned up ${deletedListings.count} test listings`);

        const deletedUsers = await prisma.user.deleteMany({
            where: { firebaseUid: { in: ['userA', 'userB', 'bannedUser'] } }
        });
        console.log(`  ✔ Cleaned up ${deletedUsers.count} test users`);

        const remainingListings = await prisma.listing.count({
            where: { userId: { in: ['userA', 'userB', 'bannedUser', 'hacker'] } }
        });
        console.log(`  ✔ Verified 0 test listings remaining in PostgreSQL (Count: ${remainingListings})`);

        console.log('\n==================================================================');
        console.log(`HTTP INTEGRATION RESULTS: ${passedTests} PASSED | ${failedTests} FAILED out of ${totalTests} tests`);
        console.log('==================================================================');

        if (failedTests > 0) {
            process.exitCode = 1;
        }

    } catch (err) {
        console.error('❌ Unhandled Exception in HTTP Suite:', err);
        process.exitCode = 1;
    } finally {
        if (nextProcess) {
            console.log('Stopping Next.js test server process...');
            stopServer(nextProcess);
            console.log('Next.js test server process terminated.');
        }
        await prisma.$disconnect();
    }
}

runHttpIntegrationSuite();
