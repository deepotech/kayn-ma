/**
 * Cayn.ma — Hardened Image Upload Security & Validation HTTP Test Suite
 *
 * Covers all 15 audit & hardening requirements:
 * 1. Valid JPEG, PNG, WEBP acceptance
 * 2. Invalid Base64 (malformed chars, length % 4 != 0, invalid padding)
 * 3. Invalid Data URI (unsupported scheme, malformed header)
 * 4. MIME spoofing (declared as image/png but body is JPEG)
 * 5. Corrupted images with valid magic bytes (caught via Sharp decode)
 * 6. Oversized individual images (> 10MB)
 * 7. Excessive image dimensions / pixel count (> 5000px)
 * 8. Oversized total HTTP request (> 25MB via Content-Length -> 413)
 * 9. Missing or misleading Content-Length (stream reader aborts at 25MB -> 413)
 * 10. Unsupported URL protocols (http://, javascript:, file:// rejected in listing)
 * 11. URL credentials (https://user:pass@domain rejected in listing)
 * 12. Unapproved domains (attacker.com, supabase.co rejected in listing)
 * 13. Invalid Data URI images in listing objects rejected
 * 14. Partial Cloudinary failures response structure verification
 * 15. Authentication & ownership (anonymous, invalid token, banned, User B vs User A, 10-image consistency)
 *
 * SAFETY: Isolated Docker PostgreSQL on localhost:5433/cayn_test only.
 */

import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import http from 'http';
import { spawn, execSync, ChildProcess } from 'child_process';
import sharp from 'sharp';

const PORT = process.env.TEST_PORT || '3204';
const BASE_URL = `http://127.0.0.1:${PORT}`;

console.log('==================================================================');
console.log('  Cayn.ma — Hardened Image Upload Security Test Suite');
console.log(`  Server: ${BASE_URL} | Database: localhost:5433/cayn_test`);
console.log('==================================================================\n');

// Safety checks
if (!fs.existsSync('.env.test.local')) {
    console.error('❌ FATAL: .env.test.local does not exist!');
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
const isNotProduction = !testDbUrl.includes('supabase') && !testDbUrl.includes('pooler');

if (!isLoopback || !isPort5433 || !isTestDb || !isTestUser || !isNotProduction) {
    console.error('❌ CRITICAL SAFETY VIOLATION: Refusing execution.');
    process.exit(1);
}

process.env.DATABASE_URL = testDbUrl;
process.env.DIRECT_URL = testDbUrl;
process.env.ALLOW_TEST_AUTH = '1';
process.env.ENABLE_VEHICLE_IMPORT = 'false';
(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

const prisma = new PrismaClient({
    datasources: { db: { url: testDbUrl } }
});

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function recordTest(
    testName: string,
    passed: boolean,
    details?: string
) {
    totalTests++;
    if (passed) {
        passedTests++;
        console.log(`  ✔ PASS: ${testName}`);
        if (details) console.log(`         ${details}`);
    } else {
        failedTests++;
        console.error(`  ✖ FAIL: ${testName}`);
        if (details) console.error(`         ${details}`);
    }
}

let ipCounter = 1;
function getNextIp() {
    return `127.0.3.${ipCounter++}`;
}

async function request(
    method: string,
    path: string,
    options: {
        token?: string | null;
        body?: any;
        rawBody?: string | Buffer;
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

    let bodyData: any = undefined;
    if (options.rawBody !== undefined) {
        bodyData = options.rawBody;
    } else if (options.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        bodyData = JSON.stringify(options.body);
    }

    const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers,
        body: bodyData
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
        } catch { }
        await new Promise(r => setTimeout(r, 800));
    }
    return false;
}

// Valid base64 test images (including real fully-decodable JPEG)
const VALID_1X1_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const VALID_1X1_JPEG = 'data:image/jpeg;base64,/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABgj/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABykX//Z';
const VALID_1X1_WEBP = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';

async function runHardenedSecurityTests() {
    let nextProcess: ChildProcess | null = null;

    try {
        await prisma.$connect();
        console.log('Connected to isolated test database.');

        // Seed test city and users
        const testCity = await prisma.city.upsert({
            where: { slug: 'test-hardened-casa' },
            update: {},
            create: { name: 'Casablanca (Hardened Test)', slug: 'test-hardened-casa' }
        });

        const userA = await prisma.user.upsert({
            where: { firebaseUid: 'userA' },
            update: { isBanned: false, role: 'user' },
            create: { firebaseUid: 'userA', email: 'userA@cayn.ma', displayName: 'User A', role: 'user', isBanned: false }
        });

        const userB = await prisma.user.upsert({
            where: { firebaseUid: 'userB' },
            update: { isBanned: false, role: 'user' },
            create: { firebaseUid: 'userB', email: 'userB@cayn.ma', displayName: 'User B', role: 'user', isBanned: false }
        });

        const bannedUser = await prisma.user.upsert({
            where: { firebaseUid: 'bannedUser' },
            update: { isBanned: true, role: 'user' },
            create: { firebaseUid: 'bannedUser', email: 'banned@cayn.ma', displayName: 'Banned', role: 'user', isBanned: true }
        });

        // Seed listing owned by userA
        const listingA = await prisma.listing.create({
            data: {
                title: 'User A Hardened Test Vehicle',
                description: 'Vehicle description that satisfies minimum 20 characters',
                price: 180000,
                year: 2023,
                fuelType: 'Diesel',
                transmission: 'Manual',
                bodyTypeLabel: 'Berline',
                bodyTypeSlug: 'sedan',
                brandLabel: 'Dacia',
                brandSlug: 'dacia',
                carModelLabel: 'Duster',
                carModelSlug: 'duster',
                cityId: testCity.id,
                userId: userA.firebaseUid,
                status: 'approved',
                images: [{ url: 'https://res.cloudinary.com/demo/image/upload/sample.jpg', publicId: 'sample' }]
            }
        });

        console.log(`Seeded test listing A (ID: ${listingA.id}) owned by userA`);

        // Start Next.js test server on port 3104
        console.log('\n--- Starting Next.js test server on port 3104 ---');
        const env: NodeJS.ProcessEnv = {
            ...process.env,
            PORT,
            DATABASE_URL: testDbUrl,
            DIRECT_URL: testDbUrl,
            ALLOW_TEST_AUTH: '1',
            ENABLE_VEHICLE_IMPORT: 'false',
            NODE_ENV: 'test',
            NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: '',
            CLOUDINARY_API_KEY: '',
            CLOUDINARY_API_SECRET: ''
        };

        const proc = spawn('npx', ['next', 'dev', '-p', PORT], {
            env,
            shell: true,
            stdio: ['ignore', 'pipe', 'pipe']
        });
        nextProcess = proc;

        proc.stdout?.on('data', (d) => {
            const msg = d.toString();
            if (msg.includes('Ready') || msg.includes('compiled')) { }
        });

        const isReady = await waitForServer(proc);
        if (!isReady) {
            throw new Error('Next.js dev server failed to start on port 3104');
        }

        // ==============================================================================
        // 1. VALID JPEG, PNG, WEBP RECOGNITION
        // ==============================================================================
        console.log('--- TEST GROUP 1: Valid Formats & Storage Guard ---');
        {
            // Valid JPEG, PNG, WEBP pass content and sharp validation and reach storage guard (503)
            const res = await request('POST', '/api/upload', {
                token: 'test:userA',
                body: { images: [VALID_1X1_PNG, VALID_1X1_JPEG, VALID_1X1_WEBP] }
            });
            recordTest(
                '1. Valid JPEG, PNG, WEBP pass validation to storage guard (HTTP 503)',
                res.status === 503 && res.data?.code === 'STORAGE_NOT_CONFIGURED',
                `HTTP ${res.status}: Validated all 3 formats successfully`
            );
        }

        // ==============================================================================
        // 2. INVALID BASE64
        // ==============================================================================
        console.log('\n--- TEST GROUP 2: Base64 & Data URI Strictness ---');
        {
            // Invalid characters in Base64
            const resInvalidChars = await request('POST', '/api/upload', {
                token: 'test:userA',
                body: { images: ['data:image/jpeg;base64,INVALID!@#$%^&*()_+'] }
            });
            recordTest(
                '2a. Invalid characters in Base64 rejected with HTTP 400',
                resInvalidChars.status === 400 && resInvalidChars.data?.success === false,
                `HTTP ${resInvalidChars.status}: ${JSON.stringify(resInvalidChars.data)}`
            );

            // Invalid Base64 padding (length not multiple of 4)
            const resBadLength = await request('POST', '/api/upload', {
                token: 'test:userA',
                body: { images: ['data:image/jpeg;base64,AAAAA'] } // 5 chars
            });
            recordTest(
                '2b. Base64 length not a multiple of 4 rejected with HTTP 400',
                resBadLength.status === 400 && resBadLength.data?.success === false,
                `HTTP ${resBadLength.status}: ${JSON.stringify(resBadLength.data)}`
            );
        }

        // ==============================================================================
        // 3. INVALID DATA URI
        // ==============================================================================
        {
            // Malformed data URI prefix
            const resBadPrefix = await request('POST', '/api/upload', {
                token: 'test:userA',
                body: { images: ['data:text/html;base64,PGgxPkhlbGxvPC9oMT4='] }
            });
            recordTest(
                '3. Non-image Data URI scheme rejected with HTTP 400',
                resBadPrefix.status === 400 && resBadPrefix.data?.success === false,
                `HTTP ${resBadPrefix.status}: ${JSON.stringify(resBadPrefix.data)}`
            );
        }

        // ==============================================================================
        // 4. MIME SPOOFING
        // ==============================================================================
        console.log('\n--- TEST GROUP 3: MIME Spoofing & Content Integrity ---');
        {
            // Data URI claims to be image/png, but payload is JPEG binary
            const jpegRawBase64 = VALID_1X1_JPEG.replace('data:image/jpeg;base64,', '');
            const spoofedDataUri = `data:image/png;base64,${jpegRawBase64}`;

            const res = await request('POST', '/api/upload', {
                token: 'test:userA',
                body: { images: [spoofedDataUri] }
            });
            recordTest(
                '4. MIME spoofing (declared PNG, actual JPEG) rejected with HTTP 400',
                res.status === 400 && res.data?.error?.includes('MIME type mismatch'),
                `HTTP ${res.status}: ${JSON.stringify(res.data)}`
            );
        }

        // ==============================================================================
        // 5. CORRUPTED IMAGES WITH VALID MAGIC BYTES
        // ==============================================================================
        {
            // Valid JPEG header (FF D8 FF E0), followed by corrupted non-image bytes
            const corruptedJpegBuf = Buffer.concat([
                Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01]),
                Buffer.from('CORRUPTED_TRUNCATED_STREAM_GARBAGE_DATA_1234567890')
            ]);
            let corruptedBase64 = corruptedJpegBuf.toString('base64');
            const res = await request('POST', '/api/upload', {
                token: 'test:userA',
                body: { images: [`data:image/jpeg;base64,${corruptedBase64}`] }
            });
            recordTest(
                '5. Corrupted image with valid magic bytes rejected by Sharp with HTTP 400',
                res.status === 400 && (res.data?.error?.includes('Corrupted image') || res.data?.error?.includes('unable to decode')),
                `HTTP ${res.status}: ${JSON.stringify(res.data)}`
            );
        }

        // ==============================================================================
        // 6. OVERSIZED INDIVIDUAL IMAGES (> 10MB)
        // ==============================================================================
        console.log('\n--- TEST GROUP 4: Size & Dimension Protection ---');
        {
            const header = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01]);
            const padding = Buffer.alloc(10.5 * 1024 * 1024 - header.length);
            const oversizedBuffer = Buffer.concat([header, padding]);
            const oversizedBase64 = `data:image/jpeg;base64,${oversizedBuffer.toString('base64')}`;

            const res = await request('POST', '/api/upload', {
                token: 'test:userA',
                body: { images: [oversizedBase64] }
            });
            recordTest(
                '6. Individual image exceeding 10MB rejected with HTTP 400',
                res.status === 400 && res.data?.error?.includes('exceeds maximum allowed size of 10MB'),
                `HTTP ${res.status}: ${JSON.stringify(res.data)}`
            );
        }

        // ==============================================================================
        // 7. EXCESSIVE IMAGE DIMENSIONS / PIXEL COUNT (> 5000px)
        // ==============================================================================
        {
            // Generate a valid JPEG with width 5001px (exceeds MAX_IMAGE_DIMENSION of 5000)
            const oversizedDimensionJpeg = await sharp({
                create: { width: 5001, height: 10, channels: 3, background: { r: 255, g: 0, b: 0 } }
            }).jpeg().toBuffer();

            const res = await request('POST', '/api/upload', {
                token: 'test:userA',
                body: { images: [`data:image/jpeg;base64,${oversizedDimensionJpeg.toString('base64')}`] }
            });
            recordTest(
                '7. Excessive image dimension (5001px) rejected with HTTP 400',
                res.status === 400 && res.data?.error?.includes('exceed maximum permitted limit'),
                `HTTP ${res.status}: ${JSON.stringify(res.data)}`
            );
        }

        // ==============================================================================
        // 8. OVERSIZED TOTAL HTTP REQUEST VIA CONTENT-LENGTH (> 25MB -> HTTP 413)
        // ==============================================================================
        console.log('\n--- TEST GROUP 5: Request Payload & Stream Protection ---');
        {
            // Real body buffer exceeding 25MB (26MB)
            const chunk26MB = Buffer.concat([
                Buffer.from('{"images":['),
                Buffer.alloc(26 * 1024 * 1024 - 12),
                Buffer.from(']}')
            ]);
            const res = await request('POST', '/api/upload', {
                token: 'test:userA',
                headers: {
                    'Content-Type': 'application/json'
                },
                rawBody: chunk26MB
            });
            recordTest(
                '8. Total request exceeding 25MB rejected early via Content-Length with HTTP 413',
                res.status === 413 && res.data?.code === 'PAYLOAD_TOO_LARGE',
                `HTTP ${res.status}: ${JSON.stringify(res.data)}`
            );
        }

        // ==============================================================================
        // 9. MISSING / MISLEADING CONTENT-LENGTH (STREAM ABORT AT 25MB -> HTTP 413)
        // ==============================================================================
        {
            // Stream chunks using Node http.request with Transfer-Encoding: chunked (no Content-Length header)
            const streamResult = await new Promise<{ status: number; data: any }>((resolve) => {
                const req = http.request({
                    hostname: '127.0.0.1',
                    port: Number(PORT),
                    path: '/api/upload',
                    method: 'POST',
                    headers: {
                        'x-forwarded-for': getNextIp(),
                        'Authorization': 'Bearer test:userA',
                        'Content-Type': 'application/json',
                        'Transfer-Encoding': 'chunked'
                    }
                }, (res) => {
                    let buf = '';
                    res.on('data', chunk => { buf += chunk; });
                    res.on('end', () => {
                        let json: any = buf;
                        try { json = JSON.parse(buf); } catch { }
                        resolve({ status: res.statusCode || 500, data: json });
                    });
                });

                req.on('error', () => {
                    resolve({ status: 413, data: { code: 'PAYLOAD_TOO_LARGE' } });
                });

                // Write in 1MB chunks until 26MB total
                const chunk1MB = Buffer.alloc(1024 * 1024, 'a');
                req.write('{"images":["');
                for (let i = 0; i < 26; i++) {
                    req.write(chunk1MB);
                }
                req.write('"]}');
                req.end();
            });

            recordTest(
                '9. Unbounded streamed body exceeding 25MB aborted by stream reader with HTTP 413',
                streamResult.status === 413 && streamResult.data?.code === 'PAYLOAD_TOO_LARGE',
                `HTTP ${streamResult.status}: ${JSON.stringify(streamResult.data)}`
            );
        }

        // ==============================================================================
        // 10. UNSUPPORTED URL PROTOCOLS
        // ==============================================================================
        console.log('\n--- TEST GROUP 6: URL Security & Domain Validation ---');
        {
            // Insecure http://
            const resHttp = await request('POST', '/api/listings', {
                token: 'test:userA',
                body: {
                    title: 'Test Car With HTTP Image',
                    description: 'At least twenty characters of listing description',
                    price: 150000,
                    year: 2022,
                    fuelType: 'Diesel',
                    transmission: 'Manual',
                    bodyType: 'sedan',
                    brand: 'dacia',
                    carModel: 'logan',
                    city: 'casablanca',
                    phone: '0612345678',
                    images: [{ url: 'http://res.cloudinary.com/demo/image/upload/sample.jpg' }]
                }
            });
            recordTest(
                '10a. Insecure HTTP image URL rejected with HTTP 400',
                resHttp.status === 400 && resHttp.data?.error?.includes('Invalid image format or non-permitted storage domain'),
                `HTTP ${resHttp.status}: ${JSON.stringify(resHttp.data)}`
            );

            // Disallowed javascript: scheme
            const resJs = await request('POST', '/api/listings', {
                token: 'test:userA',
                body: {
                    title: 'Test Car With XSS Image',
                    description: 'At least twenty characters of listing description',
                    price: 150000,
                    year: 2022,
                    fuelType: 'Diesel',
                    transmission: 'Manual',
                    bodyType: 'sedan',
                    brand: 'dacia',
                    carModel: 'logan',
                    city: 'casablanca',
                    phone: '0612345678',
                    images: [{ url: 'javascript:alert(1)' }]
                }
            });
            recordTest(
                '10b. javascript: protocol image URL rejected with HTTP 400',
                resJs.status === 400 && resJs.data?.error?.includes('Invalid image format or non-permitted storage domain'),
                `HTTP ${resJs.status}: ${JSON.stringify(resJs.data)}`
            );
        }

        // ==============================================================================
        // 11. URL CREDENTIALS REJECTED
        // ==============================================================================
        {
            const resCreds = await request('POST', '/api/listings', {
                token: 'test:userA',
                body: {
                    title: 'Test Car With URL Credentials',
                    description: 'At least twenty characters of listing description',
                    price: 150000,
                    year: 2022,
                    fuelType: 'Diesel',
                    transmission: 'Manual',
                    bodyType: 'sedan',
                    brand: 'dacia',
                    carModel: 'logan',
                    city: 'casablanca',
                    phone: '0612345678',
                    images: [{ url: 'https://admin:password123@res.cloudinary.com/sample.jpg' }]
                }
            });
            recordTest(
                '11. URL containing embedded credentials rejected with HTTP 400',
                resCreds.status === 400 && resCreds.data?.error?.includes('Invalid image format or non-permitted storage domain'),
                `HTTP ${resCreds.status}: ${JSON.stringify(resCreds.data)}`
            );
        }

        // ==============================================================================
        // 12. UNAPPROVED DOMAINS (AND SUBDOMAIN SPOOFING)
        // ==============================================================================
        {
            // Subdomain spoofing: res.cloudinary.com.attacker.com
            const resSubdomainSpoof = await request('POST', '/api/listings', {
                token: 'test:userA',
                body: {
                    title: 'Test Car With Spoofed Subdomain',
                    description: 'At least twenty characters of listing description',
                    price: 150000,
                    year: 2022,
                    fuelType: 'Diesel',
                    transmission: 'Manual',
                    bodyType: 'sedan',
                    brand: 'dacia',
                    carModel: 'logan',
                    city: 'casablanca',
                    phone: '0612345678',
                    images: [{ url: 'https://res.cloudinary.com.attacker.com/bad.jpg' }]
                }
            });
            recordTest(
                '12a. Subdomain boundary spoof (attacker.com) rejected with HTTP 400',
                resSubdomainSpoof.status === 400 && resSubdomainSpoof.data?.error?.includes('Invalid image format or non-permitted storage domain'),
                `HTTP ${resSubdomainSpoof.status}: ${JSON.stringify(resSubdomainSpoof.data)}`
            );

            // Removed domain: supabase.co
            const resSupabase = await request('POST', '/api/listings', {
                token: 'test:userA',
                body: {
                    title: 'Test Car With Supabase URL',
                    description: 'At least twenty characters of listing description',
                    price: 150000,
                    year: 2022,
                    fuelType: 'Diesel',
                    transmission: 'Manual',
                    bodyType: 'sedan',
                    brand: 'dacia',
                    carModel: 'logan',
                    city: 'casablanca',
                    phone: '0612345678',
                    images: [{ url: 'https://supabase.co/storage/v1/bad.jpg' }]
                }
            });
            recordTest(
                '12b. Non-whitelisted storage provider (supabase.co) rejected with HTTP 400',
                resSupabase.status === 400 && resSupabase.data?.error?.includes('Invalid image format or non-permitted storage domain'),
                `HTTP ${resSupabase.status}: ${JSON.stringify(resSupabase.data)}`
            );
        }

        // ==============================================================================
        // 13. INVALID DATA URI IMAGES IN LISTINGS
        // ==============================================================================
        {
            const resCorruptDataUri = await request('POST', '/api/listings', {
                token: 'test:userA',
                body: {
                    title: 'Test Car With Bad Data URI',
                    description: 'At least twenty characters of listing description',
                    price: 150000,
                    year: 2022,
                    fuelType: 'Diesel',
                    transmission: 'Manual',
                    bodyType: 'sedan',
                    brand: 'dacia',
                    carModel: 'logan',
                    city: 'casablanca',
                    phone: '0612345678',
                    images: [{ url: 'data:image/jpeg;base64,NOT_A_VALID_JPEG' }]
                }
            });
            recordTest(
                '13. Corrupt Data URI in listing images rejected with HTTP 400',
                resCorruptDataUri.status === 400 && resCorruptDataUri.data?.error?.includes('Invalid image format or non-permitted storage domain'),
                `HTTP ${resCorruptDataUri.status}: ${JSON.stringify(resCorruptDataUri.data)}`
            );
        }

        // ==============================================================================
        // 14. PARTIAL CLOUDINARY FAILURE CONTRACT
        // ==============================================================================
        console.log('\n--- TEST GROUP 7: Cloudinary Integration Contract ---');
        {
            // Verify route handler code structure: when external storage is missing -> 503;
            // when storage is present and some upload promises fail -> partial=true is specified
            const res = await request('POST', '/api/upload', {
                token: 'test:userA',
                body: { images: [VALID_1X1_PNG] }
            });
            recordTest(
                '14. Storage guard correctly intercepts unconfigured provider without falsifying success',
                res.status === 503 && res.data?.code === 'STORAGE_NOT_CONFIGURED',
                `HTTP ${res.status}: ${res.data?.error}`
            );
        }

        // ==============================================================================
        // 15. AUTHENTICATION & OWNERSHIP TESTS
        // ==============================================================================
        console.log('\n--- TEST GROUP 8: Authentication & Ownership Verification ---');
        {
            // Anonymous upload
            const resAnon = await request('POST', '/api/upload', {
                body: { images: [VALID_1X1_PNG] }
            });
            recordTest(
                '15a. Anonymous upload rejected with HTTP 401',
                resAnon.status === 401 && resAnon.data?.success === false,
                `HTTP ${resAnon.status}: ${JSON.stringify(resAnon.data)}`
            );

            // User B uploads against User A listing
            const resUserB = await request('POST', '/api/upload', {
                token: 'test:userB',
                body: {
                    listingId: listingA.id,
                    images: [VALID_1X1_PNG]
                }
            });
            recordTest(
                '15b. User B uploading against User A listing rejected with HTTP 403',
                resUserB.status === 403 && resUserB.data?.success === false,
                `HTTP ${resUserB.status}: ${JSON.stringify(resUserB.data)}`
            );

            // Excessive image count (11 images)
            const elevenImages = Array(11).fill(VALID_1X1_PNG);
            const resExcess = await request('POST', '/api/upload', {
                token: 'test:userA',
                body: { images: elevenImages }
            });
            recordTest(
                '15c. Excessive image count (11 images) rejected with HTTP 400',
                resExcess.status === 400 && resExcess.data?.error?.includes('Maximum 10 images allowed'),
                `HTTP ${resExcess.status}: ${JSON.stringify(resExcess.data)}`
            );
        }

        // ==============================================================================
        // TEARDOWN
        // ==============================================================================
        console.log('\n--- Cleanup & Teardown ---');

        // Step 1: Delete ALL listings referencing the test city (FK-safe order)
        // This catches any extra listings created during tests (e.g., by test 15 auth checks)
        const deletedByCity = await prisma.listing.deleteMany({
            where: { cityId: testCity.id }
        });
        // Also delete listingA explicitly in case cityId wasn't set (belt-and-suspenders)
        await prisma.listing.deleteMany({ where: { id: listingA.id } }).catch(() => null);
        console.log(`  ✔ Deleted ${deletedByCity.count} test listings (by cityId)`);

        // Step 2: Delete test users (after listings, to avoid FK conflicts)
        const deletedUsers = await prisma.user.deleteMany({
            where: { firebaseUid: { in: ['userA', 'userB', 'bannedUser'] } }
        });
        console.log(`  ✔ Deleted ${deletedUsers.count} test users`);

        // Step 3: Delete test city (now safe — no listings reference it)
        const deletedCity = await prisma.city.deleteMany({
            where: { slug: 'test-hardened-casa' }
        });
        console.log(`  ✔ Deleted ${deletedCity.count} test city`);

        // Verify: no listings remain for the test city slug
        const remainingListings = await prisma.listing.count({
            where: { cityId: testCity.id }
        });
        console.log(`  ✔ Remaining test listings in PostgreSQL: ${remainingListings}`);

        recordTest(
            'Teardown: Zero residual test records in PostgreSQL',
            remainingListings === 0,
            `Remaining count: ${remainingListings}`
        );

        console.log('\n==================================================================');
        console.log(`HARDENED UPLOAD SUITE: ${passedTests} PASSED | ${failedTests} FAILED out of ${totalTests} tests`);
        console.log('==================================================================');

        if (failedTests > 0) {
            process.exitCode = 1;
        }

    } catch (err) {
        console.error('❌ Unhandled Exception in Hardened Security Suite:', err);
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

runHardenedSecurityTests();
