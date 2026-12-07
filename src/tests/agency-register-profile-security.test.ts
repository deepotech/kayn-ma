/**
 * agency-register-profile-security.test.ts
 *
 * Regression tests for Batch C5-A:
 * - POST /api/agency/register
 * - PUT /api/agency/profile
 *
 * Run with:
 *   node --experimental-strip-types src/tests/agency-register-profile-security.test.ts
 */

import * as assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MOCK_DB_SPECIFIER = 'mock://c5a-db';
const MOCK_AGENCY_AUTH_SPECIFIER = 'mock://c5a-agency-auth';
const MOCK_FIREBASE_ADMIN_SPECIFIER = 'mock://c5a-firebase-admin';
const MOCK_NEXT_CACHE_SPECIFIER = 'mock://c5a-next-cache';
const MOCK_PRISMA_CLIENT_SPECIFIER = 'mock://c5a-prisma-client';

let cityUpsertCalled = false;
let cityCreateCalled = false;
let businessCreateCalled = false;
let businessUpdateCalled = false;
let forceDbError = false;
let cityLookupDelayMs = 0;
let mockExistingCity: any = { id: 'city-1', name: 'Marrakech', slug: 'marrakech' };
let mockExistingOwnedForRegister: any = null;
let mockOwnedAgency: any = {
    id: 'agency-1',
    ownerId: 'user-1',
    name: 'Atlas Cars',
    photos: ['https://res.cloudinary.com/demo/image/upload/existing.jpg'],
};

(globalThis as any).__mockPrismaC5A = {
    $transaction: async (fn: (tx: any) => Promise<any>) => {
        return fn((globalThis as any).__mockPrismaC5A);
    },
    $executeRaw: async () => 1,
    city: {
        upsert: async () => {
            cityUpsertCalled = true;
            throw new Error('city.upsert must never be called');
        },
        create: async () => {
            cityCreateCalled = true;
            throw new Error('city.create must never be called');
        },
        findUnique: async ({ where }: any) => {
            if (cityLookupDelayMs > 0) {
                await new Promise((r) => setTimeout(r, cityLookupDelayMs));
            }
            if (forceDbError) throw new Error('SECRET_PRISMA_DB_DETAILS: connection failed');
            if (mockExistingCity && where?.slug === mockExistingCity.slug) {
                return mockExistingCity;
            }
            return null;
        },
    },
    business: {
        findUnique: async () => null,
        findFirst: async ({ select }: any) => {
            if (select?.id && Object.keys(select).length === 1) {
                return mockExistingOwnedForRegister;
            }
            return mockOwnedAgency;
        },
        create: async ({ data }: any) => {
            businessCreateCalled = true;
            const created = { id: 'agency-new', ...data, city: mockExistingCity };
            mockExistingOwnedForRegister = { id: created.id };
            return created;
        },
        update: async ({ data }: any) => {
            if (forceDbError) throw new Error('SECRET_PRISMA_UPDATE_FAILURE: constraint xyz');
            businessUpdateCalled = true;
            return { ...mockOwnedAgency, ...data };
        },
    },
};

(globalThis as any).__mockAgencyAuthC5A = {
    getAuthenticatedUser: async () => ({
        id: 'user-1',
        firebaseUid: 'fb-1',
        email: 'owner@kayn.ma',
        role: 'user',
    }),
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
            return { format: 'module', shortCircuit: true, source: 'export default globalThis.__mockPrismaC5A;' };
        }
        if (url === MOCK_AGENCY_AUTH_SPECIFIER) {
            return {
                format: 'module',
                shortCircuit: true,
                source: 'export const getAuthenticatedUser = globalThis.__mockAgencyAuthC5A.getAuthenticatedUser;',
            };
        }
        if (url === MOCK_FIREBASE_ADMIN_SPECIFIER) {
            return {
                format: 'module',
                shortCircuit: true,
                source: 'export const auth = { verifyIdToken: async () => ({}), verifySessionCookie: async () => ({}) };',
            };
        }
        if (url === MOCK_NEXT_CACHE_SPECIFIER) {
            return {
                format: 'module',
                shortCircuit: true,
                source: 'export function revalidatePath() {}',
            };
        }
        if (url === MOCK_PRISMA_CLIENT_SPECIFIER) {
            return {
                format: 'module',
                shortCircuit: true,
                source: 'export const Prisma = {}; export class PrismaClient {}; export const Listing = {};',
            };
        }
        return nextLoad(url, context);
    },
});

async function main() {
    const { NextRequest } = await import('next/server');
    const registerPath = '../app/api/agency/register/route.ts';
    const profilePath = '../app/api/agency/profile/route.ts';
    const { POST: registerPost } = await import(registerPath);
    const { PUT: profilePut } = await import(profilePath);

    let ipCounter = 1;
    function makeJsonReq(url: string, method: string, body: unknown, ip?: string) {
        const headers: Record<string, string> = { 'content-type': 'application/json' };
        if (ip !== undefined) {
            if (ip !== '') headers['x-real-ip'] = ip;
        } else {
            headers['x-real-ip'] = `198.51.100.${(ipCounter++ % 250) + 1}`;
        }
        return new NextRequest(url, {
            method,
            headers,
            body: typeof body === 'string' ? body : JSON.stringify(body),
        });
    }

    const baseRegisterPayload = {
        name: 'Atlas Rent Car',
        city: 'marrakech',
        address: '123 Avenue Mohammed V',
        phone: '+212600000001',
    };

    let passed = 0;
    let failed = 0;

    async function test(name: string, fn: () => Promise<void> | void) {
        cityUpsertCalled = false;
        cityCreateCalled = false;
        businessCreateCalled = false;
        businessUpdateCalled = false;
        forceDbError = false;
        cityLookupDelayMs = 0;
        mockExistingOwnedForRegister = null;
        mockExistingCity = { id: 'city-1', name: 'Marrakech', slug: 'marrakech' };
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

    console.log('\nRunning C5-A Agency Registration & Image Security tests...');

    await test('1. Rejects javascript:, data:text/html, and insecure http:// for logo and coverPhoto on register & profile', async () => {
        const badUrls = [
            'javascript:alert(1)',
            'data:text/html,<script>alert(1)</script>',
            'http://res.cloudinary.com/demo/image/upload/sample.jpg',
            'data:image/svg+xml;base64,PHN2Zz4=',
        ];

        for (const badUrl of badUrls) {
            const regLogoRes = await registerPost(
                makeJsonReq('http://localhost:3000/api/agency/register', 'POST', {
                    ...baseRegisterPayload,
                    logo: badUrl,
                })
            );
            assert.equal(regLogoRes.status, 400, `Register logo should reject ${badUrl}`);

            const regCoverRes = await registerPost(
                makeJsonReq('http://localhost:3000/api/agency/register', 'POST', {
                    ...baseRegisterPayload,
                    coverPhoto: badUrl,
                })
            );
            assert.equal(regCoverRes.status, 400, `Register coverPhoto should reject ${badUrl}`);

            const profLogoRes = await profilePut(
                makeJsonReq('http://localhost:3000/api/agency/profile', 'PUT', {
                    logo: badUrl,
                })
            );
            assert.equal(profLogoRes.status, 400, `Profile logo should reject ${badUrl}`);

            const profCoverRes = await profilePut(
                makeJsonReq('http://localhost:3000/api/agency/profile', 'PUT', {
                    coverPhoto: badUrl,
                })
            );
            assert.equal(profCoverRes.status, 400, `Profile coverPhoto should reject ${badUrl}`);
        }
        assert.equal(businessCreateCalled, false);
        assert.equal(businessUpdateCalled, false);
    });

    await test('2. Accepts valid Cloudinary HTTPS URLs and legitimate HTTPS image URLs', async () => {
        const cloudinaryUrl = 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg';
        const externalHttpsUrl = 'https://cdn.example-agency.ma/images/cover.webp';

        const regRes = await registerPost(
            makeJsonReq('http://localhost:3000/api/agency/register', 'POST', {
                ...baseRegisterPayload,
                logo: cloudinaryUrl,
                coverPhoto: externalHttpsUrl,
                website: 'https://atlas-rent.ma',
            })
        );
        assert.equal(regRes.status, 201);
        const regBody = await regRes.json();
        assert.equal(regBody.success, true);
        assert.equal(regBody.agency.logo, cloudinaryUrl);
        assert.equal(regBody.agency.coverPhoto, externalHttpsUrl);

        const profRes = await profilePut(
            makeJsonReq('http://localhost:3000/api/agency/profile', 'PUT', {
                logo: externalHttpsUrl,
                coverPhoto: cloudinaryUrl,
            })
        );
        assert.equal(profRes.status, 200);
        const profBody = await profRes.json();
        assert.equal(profBody.success, true);
        assert.equal(profBody.agency.logo, externalHttpsUrl);
        assert.equal(profBody.agency.coverPhoto, cloudinaryUrl);
    });

    await test('3. Rejects invalid URLs and URLs containing embedded credentials', async () => {
        const invalidUrls = [
            'not-a-url',
            'https://user:pass@res.cloudinary.com/demo/a.jpg',
            'https://user@res.cloudinary.com/demo/a.jpg',
            'https://localhost/logo.png',
        ];

        for (const bad of invalidUrls) {
            const res1 = await registerPost(
                makeJsonReq('http://localhost:3000/api/agency/register', 'POST', {
                    ...baseRegisterPayload,
                    logo: bad,
                })
            );
            assert.equal(res1.status, 400, `Register should reject ${bad}`);

            const res2 = await profilePut(
                makeJsonReq('http://localhost:3000/api/agency/profile', 'PUT', {
                    coverPhoto: bad,
                })
            );
            assert.equal(res2.status, 400, `Profile should reject ${bad}`);
        }
    });

    await test('4. Rejects non-existent city with 400 and never calls upsert or create', async () => {
        const res = await registerPost(
            makeJsonReq('http://localhost:3000/api/agency/register', 'POST', {
                ...baseRegisterPayload,
                city: 'fake-spam-city-xyz',
            })
        );
        assert.equal(res.status, 400);
        assert.equal(cityUpsertCalled, false);
        assert.equal(cityCreateCalled, false);
        assert.equal(businessCreateCalled, false);
    });

    await test('5. Rejects non-string field types, invalid website, and malformed JSON with 400', async () => {
        const badPayloads = [
            { ...baseRegisterPayload, name: 12345 },
            { ...baseRegisterPayload, address: { evil: true } },
            { ...baseRegisterPayload, phone: ['+212600000001'] },
            { ...baseRegisterPayload, logo: 999 },
            { ...baseRegisterPayload, website: 'javascript:alert(1)' },
        ];

        for (const payload of badPayloads) {
            const res = await registerPost(
                makeJsonReq('http://localhost:3000/api/agency/register', 'POST', payload)
            );
            assert.equal(res.status, 400);
        }

        const malformedJsonRes = await registerPost(
            makeJsonReq('http://localhost:3000/api/agency/register', 'POST', '{bad-json')
        );
        assert.equal(malformedJsonRes.status, 400);

        const profBadTypeRes = await profilePut(
            makeJsonReq('http://localhost:3000/api/agency/profile', 'PUT', { name: 123 })
        );
        assert.equal(profBadTypeRes.status, 400);
    });

    await test('6. Does not leak error.message in HTTP 500 responses', async () => {
        forceDbError = true;

        const reg500 = await registerPost(
            makeJsonReq('http://localhost:3000/api/agency/register', 'POST', baseRegisterPayload)
        );
        assert.equal(reg500.status, 500);
        const regBody = await reg500.json();
        assert.equal(regBody.error, 'Failed to register agency');
        assert.equal(JSON.stringify(regBody).includes('SECRET_PRISMA'), false);

        const prof500 = await profilePut(
            makeJsonReq('http://localhost:3000/api/agency/profile', 'PUT', { name: 'Valid Name' })
        );
        assert.equal(prof500.status, 500);
        const profBody = await prof500.json();
        assert.equal(profBody.error, 'Failed to update agency profile.');
        assert.equal(JSON.stringify(profBody).includes('SECRET_PRISMA'), false);
    });

    await test('7. Rejects private/loopback/link-local IPv4, IPv6, and internal hostnames', async () => {
        const unsafeHosts = [
            'https://127.0.0.1/logo.png',
            'https://169.254.169.254/latest/meta-data',
            'https://192.168.1.1/logo.png',
            'https://10.0.0.1/logo.png',
            'https://172.16.0.1/logo.png',
            'https://[::1]/logo.png',
            'https://[fe80::1]/logo.png',
            'https://[fc00::1]/logo.png',
            'https://[fd12:3456::1]/logo.png',
            'https://[::ffff:127.0.0.1]/logo.png',
            'https://printer.local/logo.png',
            'https://db.internal/logo.png',
            'https://app.localhost/logo.png',
            'https://1.1.168.192.in-addr.arpa/logo.png',
        ];

        for (const badUrl of unsafeHosts) {
            const regRes = await registerPost(
                makeJsonReq('http://localhost:3000/api/agency/register', 'POST', {
                    ...baseRegisterPayload,
                    logo: badUrl,
                })
            );
            assert.equal(regRes.status, 400, `Register should reject ${badUrl}`);

            const profRes = await profilePut(
                makeJsonReq('http://localhost:3000/api/agency/profile', 'PUT', {
                    coverPhoto: badUrl,
                })
            );
            assert.equal(profRes.status, 400, `Profile should reject ${badUrl}`);
        }
    });

    await test('8. Normalizes accented city names (Fès -> fes, Béni Mellal -> beni-mellal)', async () => {
        mockExistingCity = { id: 'city-fes', name: 'Fès', slug: 'fes' };
        const fesRes = await registerPost(
            makeJsonReq('http://localhost:3000/api/agency/register', 'POST', {
                ...baseRegisterPayload,
                city: 'Fès',
            })
        );
        assert.equal(fesRes.status, 201);

        mockExistingOwnedForRegister = null;
        mockExistingCity = { id: 'city-bm', name: 'Béni Mellal', slug: 'beni-mellal' };
        const bmRes = await registerPost(
            makeJsonReq('http://localhost:3000/api/agency/register', 'POST', {
                ...baseRegisterPayload,
                city: 'Béni Mellal',
            })
        );
        assert.equal(bmRes.status, 201);
    });

    await test('9. Validates openingHours structure, types, null, and 4096-byte limit', async () => {
        // Valid array structure
        const validHours = [
            { day: 'Monday', hours: '09:00-18:00' },
            { day: 'Tuesday', hours: '09:00-18:00' },
        ];
        const okRes = await profilePut(
            makeJsonReq('http://localhost:3000/api/agency/profile', 'PUT', {
                openingHours: validHours,
            })
        );
        assert.equal(okRes.status, 200);
        const okBody = await okRes.json();
        assert.deepEqual(okBody.agency.openingHours, validHours);

        // Null clears openingHours
        const nullRes = await profilePut(
            makeJsonReq('http://localhost:3000/api/agency/profile', 'PUT', {
                openingHours: null,
            })
        );
        assert.equal(nullRes.status, 200);
        const nullBody = await nullRes.json();
        assert.equal(nullBody.agency.openingHours, null);

        // Invalid types
        const invalidValues = [
            '09:00-18:00',
            123,
            true,
            { day: 'Monday', hours: '09:00-18:00' },
            [{ day: 123, hours: '09:00-18:00' }],
            [{ day: 'Monday' }],
        ];
        for (const bad of invalidValues) {
            const badRes = await profilePut(
                makeJsonReq('http://localhost:3000/api/agency/profile', 'PUT', {
                    openingHours: bad,
                })
            );
            assert.equal(badRes.status, 400, `Expected 400 for openingHours=${JSON.stringify(bad)}`);
        }

        // Exceeding 4096 bytes
        const oversizedHours = Array.from({ length: 60 }, (_, i) => ({
            day: `Day-${i}`,
            hours: '08:00 - 20:00 (Monday through Sunday continuous schedule)',
        }));
        const oversizedRes = await profilePut(
            makeJsonReq('http://localhost:3000/api/agency/profile', 'PUT', {
                openingHours: oversizedHours,
            })
        );
        assert.equal(oversizedRes.status, 400);
    });

    await test('10. Rate limits repeated agency registrations per IP with HTTP 429', async () => {
        const attackerIp = '203.0.113.77';
        for (let i = 0; i < 5; i++) {
            mockExistingOwnedForRegister = null;
            const res = await registerPost(
                makeJsonReq('http://localhost:3000/api/agency/register', 'POST', baseRegisterPayload, attackerIp)
            );
            assert.equal(res.status, 201, `Attempt ${i + 1} should succeed`);
        }

        mockExistingOwnedForRegister = null;
        const blockedRes = await registerPost(
            makeJsonReq('http://localhost:3000/api/agency/register', 'POST', baseRegisterPayload, attackerIp)
        );
        assert.equal(blockedRes.status, 429);
        const body = await blockedRes.json();
        assert.equal(body.error, 'Too many requests. Please wait a moment.');
    });

    await test('11. Handles unknown/invalid client IP safely using user-scoped rate limit (429)', async () => {
        for (let i = 0; i < 5; i++) {
            mockExistingOwnedForRegister = null;
            const res = await registerPost(
                makeJsonReq('http://localhost:3000/api/agency/register', 'POST', baseRegisterPayload, 'invalid-ip-header')
            );
            assert.equal(res.status, 201, `Attempt ${i + 1} with unknown IP should succeed up to limit`);
        }

        mockExistingOwnedForRegister = null;
        const blockedRes = await registerPost(
            makeJsonReq('http://localhost:3000/api/agency/register', 'POST', baseRegisterPayload, '')
        );
        assert.equal(blockedRes.status, 429);
    });

    await test('12. Duplicate agency owner returns HTTP 409 without creating a second agency', async () => {
        mockExistingOwnedForRegister = { id: 'existing-agency-1' };

        const res = await registerPost(
            makeJsonReq('http://localhost:3000/api/agency/register', 'POST', baseRegisterPayload)
        );
        assert.equal(res.status, 409);
        assert.equal(businessCreateCalled, false);
    });

    await test('13. Concurrent duplicate registration requests return 409 for the second request', async () => {
        cityLookupDelayMs = 20;
        mockExistingOwnedForRegister = null;

        const [res1, res2] = await Promise.all([
            registerPost(makeJsonReq('http://localhost:3000/api/agency/register', 'POST', baseRegisterPayload)),
            registerPost(makeJsonReq('http://localhost:3000/api/agency/register', 'POST', baseRegisterPayload)),
        ]);

        const statuses = [res1.status, res2.status].sort();
        assert.deepEqual(statuses, [201, 409]);
    });

    await test('14. Profile rejects empty/oversized address and supports clearing optional fields', async () => {
        for (const badAddr of ['', '   ', 'ab', 'a'.repeat(251), 123]) {
            const badRes = await profilePut(
                makeJsonReq('http://localhost:3000/api/agency/profile', 'PUT', { address: badAddr })
            );
            assert.equal(badRes.status, 400, `Profile should reject address=${JSON.stringify(badAddr)}`);
        }

        const clearRes = await profilePut(
            makeJsonReq('http://localhost:3000/api/agency/profile', 'PUT', {
                address: '45 Boulevard Zerktouni, Casablanca',
                phone: null,
                whatsapp: '',
                email: null,
                description: '',
                website: null,
                logo: null,
                coverPhoto: '',
                openingHours: null,
            })
        );
        assert.equal(clearRes.status, 200);
        const body = await clearRes.json();
        assert.equal(body.agency.address, '45 Boulevard Zerktouni, Casablanca');
        assert.equal(body.agency.phone, null);
        assert.equal(body.agency.whatsapp, null);
        assert.equal(body.agency.email, null);
        assert.equal(body.agency.description, null);
        assert.equal(body.agency.website, null);
        assert.equal(body.agency.logo, null);
        assert.equal(body.agency.coverPhoto, null);
        assert.equal(body.agency.openingHours, null);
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
