/**
 * agency-vehicle-security.test.ts
 *
 * Regression tests for Batch C5-B:
 * - POST /api/agency/vehicles
 * - PUT/PATCH/DELETE /api/agency/vehicles/[id]
 * - PATCH /api/agency/vehicles/[id]/status
 *
 * Run with:
 *   node --experimental-strip-types src/tests/agency-vehicle-security.test.ts
 */

import * as assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MOCK_DB_SPECIFIER = 'mock://c5b-db';
const MOCK_AGENCY_AUTH_SPECIFIER = 'mock://c5b-agency-auth';

let currentUser: any = { id: 'owner-1', firebaseUid: 'fb-1', email: 'owner@kayn.ma', role: 'user' };
let ownedAgency: any = { id: 'agency-1', ownerId: 'owner-1', name: 'Atlas Rent' };
let mockVehicle: any = {
    id: 'veh-1',
    agencyId: 'agency-1',
    brand: 'Dacia',
    model: 'Duster',
    year: 2023,
    dailyPrice: 350,
    status: 'AVAILABLE',
    agency: { id: 'agency-1', ownerId: 'owner-1' },
};
let forceDbError = false;
let createCalled = false;
let updateCalled = false;
let deleteCalled = false;
let lastUpdateData: any = null;

(globalThis as any).__mockPrismaC5B = {
    business: {
        findFirst: async ({ where }: any) => {
            if (forceDbError) throw new Error('SECRET_PRISMA_DB_ERR: findFirst');
            if (ownedAgency && where?.ownerId === ownedAgency.ownerId) return ownedAgency;
            return null;
        },
    },
    agencyVehicle: {
        findUnique: async ({ where }: any) => {
            if (forceDbError) throw new Error('SECRET_PRISMA_DB_ERR: findUnique');
            if (where?.id && mockVehicle && where.id === mockVehicle.id) {
                return mockVehicle;
            }
            return null;
        },
        create: async ({ data }: any) => {
            if (forceDbError) throw new Error('SECRET_PRISMA_DB_ERR: create');
            createCalled = true;
            return { id: 'veh-new', ...data };
        },
        update: async ({ data }: any) => {
            if (forceDbError) throw new Error('SECRET_PRISMA_DB_ERR: update');
            updateCalled = true;
            lastUpdateData = data;
            return { ...mockVehicle, ...data };
        },
        delete: async () => {
            deleteCalled = true;
            return mockVehicle;
        },
    },
};

(globalThis as any).__mockAgencyAuthC5B = {
    getAuthenticatedUser: async () => currentUser,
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
            return { format: 'module', shortCircuit: true, source: 'export default globalThis.__mockPrismaC5B;' };
        }
        if (url === MOCK_AGENCY_AUTH_SPECIFIER) {
            return {
                format: 'module',
                shortCircuit: true,
                source: 'export const getAuthenticatedUser = globalThis.__mockAgencyAuthC5B.getAuthenticatedUser;',
            };
        }
        return nextLoad(url, context);
    },
});

async function main() {
    const { NextRequest } = await import('next/server');
    const vehiclesPath = '../app/api/agency/vehicles/route.ts';
    const vehicleByIdPath = '../app/api/agency/vehicles/[id]/route.ts';
    const vehicleStatusPath = '../app/api/agency/vehicles/[id]/status/route.ts';

    const { POST: createVehicle } = await import(vehiclesPath);
    const {
        GET: getVehicleById,
        PUT: updateVehicle,
        PATCH: patchVehicle,
        DELETE: deleteVehicle,
    } = await import(vehicleByIdPath);
    const { PATCH: updateVehicleStatus } = await import(vehicleStatusPath);

    function makeJsonReq(url: string, method: string, body: unknown) {
        return new NextRequest(url, {
            method,
            headers: { 'content-type': 'application/json' },
            body: typeof body === 'string' ? body : JSON.stringify(body),
        });
    }

    const basePayload = {
        brand: 'Dacia',
        model: 'Duster',
        year: 2023,
        dailyPrice: 350,
    };

    const validCloudinaryImage = {
        url: 'https://res.cloudinary.com/demo/image/upload/v1/car.jpg',
        publicId: 'car',
    };

    let passed = 0;
    let failed = 0;

    async function test(name: string, fn: () => Promise<void> | void) {
        currentUser = { id: 'owner-1', firebaseUid: 'fb-1', email: 'owner@kayn.ma', role: 'user' };
        ownedAgency = { id: 'agency-1', ownerId: 'owner-1', name: 'Atlas Rent' };
        mockVehicle = {
            id: 'veh-1',
            agencyId: 'agency-1',
            brand: 'Dacia',
            model: 'Duster',
            year: 2023,
            dailyPrice: 350,
            status: 'AVAILABLE',
            agency: { id: 'agency-1', ownerId: 'owner-1' },
        };
        forceDbError = false;
        createCalled = false;
        updateCalled = false;
        deleteCalled = false;
        lastUpdateData = null;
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

    console.log('\nRunning C5-B Agency Vehicle Validation & Security tests...');

    await test('1. Rejects more than 10 images on POST and PUT', async () => {
        const elevenImages = Array.from({ length: 11 }, () => validCloudinaryImage);

        const postRes = await createVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles', 'POST', {
                ...basePayload,
                images: elevenImages,
            })
        );
        assert.equal(postRes.status, 400);

        const putRes = await updateVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PUT', {
                images: elevenImages,
            }),
            { params: { id: 'veh-1' } }
        );
        assert.equal(putRes.status, 400);
        assert.equal(createCalled, false);
        assert.equal(updateCalled, false);
    });

    await test('2. Rejects invalid image objects and unsafe URLs', async () => {
        const badImagePayloads = [
            'not-an-array',
            [{ url: 'javascript:alert(1)' }],
            [{ url: 'http://res.cloudinary.com/demo/image/upload/car.jpg' }],
            [{ url: 'https://evil.example.com/car.jpg' }],
            [{ url: 'data:text/html,<script>alert(1)</script>' }],
            [{ noUrl: true }],
        ];

        for (const badImages of badImagePayloads) {
            const res1 = await createVehicle(
                makeJsonReq('http://localhost:3000/api/agency/vehicles', 'POST', {
                    ...basePayload,
                    images: badImages,
                })
            );
            assert.equal(res1.status, 400, `POST should reject images=${JSON.stringify(badImages)}`);

            const res2 = await patchVehicle(
                makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PATCH', {
                    images: badImages,
                }),
                { params: { id: 'veh-1' } }
            );
            assert.equal(res2.status, 400, `PATCH should reject images=${JSON.stringify(badImages)}`);
        }
    });

    await test('3. Accepts valid Cloudinary HTTPS images', async () => {
        const res = await createVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles', 'POST', {
                ...basePayload,
                images: [validCloudinaryImage],
            })
        );
        assert.equal(res.status, 201);
        const body = await res.json();
        assert.equal(body.success, true);
        assert.equal(body.vehicle.featuredImage, validCloudinaryImage.url);
        assert.equal(body.vehicle.images.length, 1);
    });

    await test('4. Rejects invalid vehicle statuses and accepts valid Prisma statuses', async () => {
        for (const badStatus of ['UNKNOWN', 'active', 'pending', 123, '']) {
            if (badStatus !== '') {
                const postRes = await createVehicle(
                    makeJsonReq('http://localhost:3000/api/agency/vehicles', 'POST', {
                        ...basePayload,
                        status: badStatus,
                    })
                );
                assert.equal(postRes.status, 400, `POST should reject status=${String(badStatus)}`);
            }

            const putRes = await updateVehicle(
                makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PUT', {
                    status: badStatus,
                }),
                { params: { id: 'veh-1' } }
            );
            assert.equal(putRes.status, 400, `PUT should reject status=${String(badStatus)}`);

            const statusRes = await updateVehicleStatus(
                makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1/status', 'PATCH', {
                    status: badStatus,
                }),
                { params: { id: 'veh-1' } }
            );
            assert.equal(statusRes.status, 400, `PATCH /status should reject status=${String(badStatus)}`);
        }

        for (const okStatus of ['AVAILABLE', 'RENTED', 'MAINTENANCE', 'HIDDEN']) {
            const res = await updateVehicle(
                makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PUT', { status: okStatus }),
                { params: { id: 'veh-1' } }
            );
            assert.equal(res.status, 200);
        }
    });

    await test('5 & 6. Rejects negative, zero, non-finite, malformed, and coerced (array/object/boolean) numeric inputs', async () => {
        const badDailyPrices = [0, -100, '0', '-50', 'abc', '100abc', '', null, true, false, [350], { v: 350 }];
        for (const badPrice of badDailyPrices) {
            const res = await createVehicle(
                makeJsonReq('http://localhost:3000/api/agency/vehicles', 'POST', {
                    ...basePayload,
                    dailyPrice: badPrice,
                })
            );
            assert.equal(res.status, 400, `POST should reject dailyPrice=${JSON.stringify(badPrice)}`);

            const putRes = await updateVehicle(
                makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PUT', {
                    dailyPrice: badPrice,
                }),
                { params: { id: 'veh-1' } }
            );
            assert.equal(putRes.status, 400, `PUT should reject dailyPrice=${JSON.stringify(badPrice)}`);
        }

        for (const field of ['weeklyPrice', 'monthlyPrice', 'securityDeposit', 'deliveryFee', 'airportDeliveryFee', 'extraMileagePrice']) {
            for (const badVal of [-1, 'abc', true, [100], { x: 1 }]) {
                const res = await createVehicle(
                    makeJsonReq('http://localhost:3000/api/agency/vehicles', 'POST', {
                        ...basePayload,
                        [field]: badVal,
                    })
                );
                assert.equal(res.status, 400, `POST should reject ${field}=${JSON.stringify(badVal)}`);
            }
        }
    });

    await test('7. Rejects invalid year and integer fields', async () => {
        for (const badYear of [1989, 2099, 2022.5, '2022.5', true, [2022]]) {
            const res = await createVehicle(
                makeJsonReq('http://localhost:3000/api/agency/vehicles', 'POST', {
                    ...basePayload,
                    year: badYear,
                })
            );
            assert.equal(res.status, 400, `POST should reject year=${JSON.stringify(badYear)}`);
        }

        const badIntCases = [
            { seats: 0 },
            { seats: 5.5 },
            { seats: [5] },
            { doors: -1 },
            { luggage: 99 },
            { minRentalDays: 0 },
            { order: -1 },
        ];
        for (const payload of badIntCases) {
            const res = await updateVehicle(
                makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PUT', payload),
                { params: { id: 'veh-1' } }
            );
            assert.equal(res.status, 400, `PUT should reject ${JSON.stringify(payload)}`);
        }
    });

    await test('8. Rejects oversized or malformed seasonPricing and accepts valid seasonPricing', async () => {
        const okRes = await createVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles', 'POST', {
                ...basePayload,
                seasonPricing: { summer: 450, winter: 300 },
            })
        );
        assert.equal(okRes.status, 201);

        const badSeasonCases = [
            'summer',
            [450],
            { summer: -10 },
            { summer: 'abc' },
            { summer: true },
        ];
        for (const sp of badSeasonCases) {
            const res = await updateVehicle(
                makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PUT', {
                    seasonPricing: sp,
                }),
                { params: { id: 'veh-1' } }
            );
            assert.equal(res.status, 400, `PUT should reject seasonPricing=${JSON.stringify(sp)}`);
        }

        const oversized: Record<string, number> = {};
        for (let i = 0; i < 300; i++) {
            oversized[`season_long_name_key_${i}`] = 400;
        }
        const oversizedRes = await updateVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PUT', {
                seasonPricing: oversized,
            }),
            { params: { id: 'veh-1' } }
        );
        assert.equal(oversizedRes.status, 400);
    });

    await test('9. Non-owner cannot update another agency vehicle (403)', async () => {
        currentUser = { id: 'other-user-999', firebaseUid: 'fb-999', email: 'other@kayn.ma', role: 'user' };

        const putRes = await updateVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PUT', { dailyPrice: 500 }),
            { params: { id: 'veh-1' } }
        );
        assert.equal(putRes.status, 403);

        const statusRes = await updateVehicleStatus(
            makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1/status', 'PATCH', { status: 'HIDDEN' }),
            { params: { id: 'veh-1' } }
        );
        assert.equal(statusRes.status, 403);
        assert.equal(updateCalled, false);
    });

    await test('10. HTTP 500 does not expose internal Prisma error messages', async () => {
        forceDbError = true;

        const post500 = await createVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles', 'POST', basePayload)
        );
        assert.equal(post500.status, 500);
        const postBody = await post500.json();
        assert.equal(JSON.stringify(postBody).includes('SECRET_PRISMA'), false);

        const put500 = await updateVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PUT', { dailyPrice: 400 }),
            { params: { id: 'veh-1' } }
        );
        assert.equal(put500.status, 500);
        const putBody = await put500.json();
        assert.equal(JSON.stringify(putBody).includes('SECRET_PRISMA'), false);
    });

    await test('11. PATCH partial update only writes modified fields and preserves omitted fields', async () => {
        const res = await patchVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PATCH', {
                dailyPrice: 420,
            }),
            { params: { id: 'veh-1' } }
        );
        assert.equal(res.status, 200);
        assert.ok(lastUpdateData);
        assert.deepEqual(Object.keys(lastUpdateData).sort(), ['dailyPrice', 'lastConfirmedAt']);
        assert.equal(lastUpdateData.dailyPrice, 420);
        assert.equal(lastUpdateData.brand, undefined);
        assert.equal(lastUpdateData.status, undefined);
    });

    await test('12. Optional fields (seasonPricing, weeklyPrice, color, description) can be cleared with null/empty', async () => {
        const res = await patchVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PATCH', {
                seasonPricing: null,
                weeklyPrice: null,
                color: '',
                description: null,
            }),
            { params: { id: 'veh-1' } }
        );
        assert.equal(res.status, 200);
        assert.equal(lastUpdateData.seasonPricing, null);
        assert.equal(lastUpdateData.weeklyPrice, null);
        assert.equal(lastUpdateData.color, null);
        assert.equal(lastUpdateData.description, null);
    });

    await test('13. Malformed JSON returns HTTP 400 on POST, PUT, and PATCH', async () => {
        const postRes = await createVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles', 'POST', '{bad-json')
        );
        assert.equal(postRes.status, 400);

        const putRes = await updateVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PUT', '{bad-json'),
            { params: { id: 'veh-1' } }
        );
        assert.equal(putRes.status, 400);

        const patchRes = await patchVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PATCH', '{bad-json'),
            { params: { id: 'veh-1' } }
        );
        assert.equal(patchRes.status, 400);
    });

    await test('14. Non-owner GET and DELETE return 403 while admin access is preserved', async () => {
        currentUser = { id: 'other-user-999', firebaseUid: 'fb-999', email: 'other@kayn.ma', role: 'user' };

        const getRes = await getVehicleById(
            new NextRequest('http://localhost:3000/api/agency/vehicles/veh-1'),
            { params: { id: 'veh-1' } }
        );
        assert.equal(getRes.status, 403);

        const delRes = await deleteVehicle(
            new NextRequest('http://localhost:3000/api/agency/vehicles/veh-1', { method: 'DELETE' }),
            { params: { id: 'veh-1' } }
        );
        assert.equal(delRes.status, 403);
        assert.equal(deleteCalled, false);

        // Admin access preserved
        currentUser = { id: 'admin-1', firebaseUid: 'fb-admin', email: 'admin@kayn.ma', role: 'admin' };

        const adminGetRes = await getVehicleById(
            new NextRequest('http://localhost:3000/api/agency/vehicles/veh-1'),
            { params: { id: 'veh-1' } }
        );
        assert.equal(adminGetRes.status, 200);

        const adminPatchRes = await patchVehicle(
            makeJsonReq('http://localhost:3000/api/agency/vehicles/veh-1', 'PATCH', { dailyPrice: 500 }),
            { params: { id: 'veh-1' } }
        );
        assert.equal(adminPatchRes.status, 200);

        const adminDelRes = await deleteVehicle(
            new NextRequest('http://localhost:3000/api/agency/vehicles/veh-1', { method: 'DELETE' }),
            { params: { id: 'veh-1' } }
        );
        assert.equal(adminDelRes.status, 200);
        assert.equal(deleteCalled, true);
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
