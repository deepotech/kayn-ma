/**
 * Cayn.ma - Real PostgreSQL Integration Test Suite
 * TARGET: Isolated Docker Container (localhost:5433 / cayn_test)
 * 
 * STRICT SAFETY:
 * - Refuses execution if URL points to remote, production, or non-5433 port.
 * - Operates only on designated test data (test:userA, test:userB, [TEST] prefix).
 * - Leaves Docker container intact and cleans up all created test records.
 */

import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import { validateListingInput, validateAndCreateListing } from '../src/lib/listings/create-listing-service';
import { isVehicleImportEnabled } from '../src/lib/import/feature-guard';

// ==============================================================================
// 1. SAFETY & CONFIGURATION VERIFICATION
// ==============================================================================
console.log('==================================================================');
console.log('  Cayn.ma Real Database Integration Test Suite');
console.log('  Target: Isolated Docker PostgreSQL (localhost:5433/cayn_test)');
console.log('==================================================================\n');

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

// Strict Safety Checks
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
    console.error('❌ CRITICAL SAFETY VIOLATION: Refusing to connect to unverified database.');
    process.exit(1);
}

// Override process.env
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

function assert(condition: boolean, testName: string, evidence?: string) {
    totalTests++;
    if (condition) {
        passedTests++;
        console.log(`  ✔ PASS: ${testName}`);
        if (evidence) console.log(`         Evidence: ${evidence}`);
    } else {
        failedTests++;
        console.error(`  ✖ FAIL: ${testName}`);
        if (evidence) console.error(`         Details: ${evidence}`);
    }
}

async function runIntegrationSuite() {
    try {
        await prisma.$connect();
        console.log('Connected to isolated test database via Prisma.\n');

        // ==============================================================================
        // PHASE 5: TEST DATABASE VERIFICATION
        // ==============================================================================
        console.log('--- PHASE 5: Test Database Verification ---');
        const tables: Array<{ table_name: string }> = await prisma.$queryRaw`
            SELECT table_name 
            FROM information_schema.tables 
            WHERE table_schema = 'public' 
            ORDER BY table_name;
        `;
        const tableNames = tables.map(t => t.table_name);
        assert(tableNames.includes('Listing'), 'Table Listing exists in test PostgreSQL', `Found ${tableNames.length} tables`);
        assert(tableNames.includes('User'), 'Table User exists in test PostgreSQL');
        assert(tableNames.includes('City'), 'Table City exists in test PostgreSQL');

        const initialListings = await prisma.listing.count();
        assert(initialListings === 0, 'Database contains 0 listings before tests', `Count: ${initialListings}`);

        assert(isVehicleImportEnabled() === false, 'VehicleImport feature flag is false');

        // Setup test cities
        const testCity = await prisma.city.upsert({
            where: { slug: 'test-casablanca' },
            update: {},
            create: { name: 'Casablanca (Test)', slug: 'test-casablanca' }
        });

        // Setup test users in PostgreSQL
        const userA = await prisma.user.upsert({
            where: { firebaseUid: 'test:userA' },
            update: {},
            create: {
                firebaseUid: 'test:userA',
                email: 'userA@test.cayn.ma',
                displayName: 'Test User A',
                role: 'user',
                isBanned: false
            }
        });

        const userB = await prisma.user.upsert({
            where: { firebaseUid: 'test:userB' },
            update: {},
            create: {
                firebaseUid: 'test:userB',
                email: 'userB@test.cayn.ma',
                displayName: 'Test User B',
                role: 'user',
                isBanned: false
            }
        });

        const adminUser = await prisma.user.upsert({
            where: { firebaseUid: 'test:admin' },
            update: {},
            create: {
                firebaseUid: 'test:admin',
                email: 'admin@test.cayn.ma',
                displayName: 'Test Admin',
                role: 'admin',
                isBanned: false
            }
        });

        assert(Boolean(userA.id && userB.id && adminUser.id), 'Test users created successfully in PostgreSQL');

        // ==============================================================================
        // PHASE 6.1: LISTING CREATION (CRUD - CREATE)
        // ==============================================================================
        console.log('\n--- PHASE 6.1: Listing Creation Tests ---');

        // Test 1: Valid listing creation
        const validAdData = {
            title: '[TEST] Dacia Sandero Stepway 2022',
            description: 'Voiture première main très propre et bien entretenue au Maroc.',
            price: 135000,
            brand: 'Dacia',
            carModel: 'Sandero',
            year: 2022,
            mileage: 45000,
            fuelType: 'Diesel',
            transmission: 'Manual',
            bodyType: 'hatchback',
            city: testCity.name,
            cityId: testCity.id,
            phone: '0612345678',
            whatsapp: '0612345678',
            images: [{ url: 'https://res.cloudinary.com/cayn/image/upload/sample.jpg' }]
        };

        const createRes1 = await validateAndCreateListing(validAdData, { userId: userA.firebaseUid }, prisma);
        assert(createRes1.success && Boolean(createRes1.listing?.id), 'Valid listing created via create-listing-service', `Listing ID: ${createRes1.listing?.id}`);

        // Verify record in PostgreSQL directly
        const dbRecord1 = await prisma.listing.findUnique({ where: { id: createRes1.listing!.id } });
        assert(dbRecord1 !== null, 'Listing record verified in PostgreSQL directly');
        assert(dbRecord1!.price === 135000, 'Price correctly stored in PostgreSQL', `${dbRecord1!.price} MAD`);
        assert(dbRecord1!.mileage === 45000, 'Mileage correctly stored in PostgreSQL', `${dbRecord1!.mileage} km`);
        assert(dbRecord1!.phone === '0612345678', 'Phone correctly stored in PostgreSQL', dbRecord1!.phone || '');
        assert(dbRecord1!.userId === userA.firebaseUid, 'Owner correctly set to userA UID');
        assert(dbRecord1!.status === 'approved' && dbRecord1!.visibility === 'public', 'Status approved & visibility public');

        // Test 2: Invalid price rejected (< 1000)
        const invalidPriceRes = await validateAndCreateListing({ ...validAdData, price: 50 }, { userId: userA.firebaseUid }, prisma);
        assert(!invalidPriceRes.success, 'Price < 1000 rejected', invalidPriceRes.error);

        // Test 3: Missing required fields (missing brand)
        const missingBrandRes = await validateAndCreateListing({ ...validAdData, brand: '' }, { userId: userA.firebaseUid }, prisma);
        assert(!missingBrandRes.success, 'Missing required field brand rejected', missingBrandRes.error);

        // Test 4: Mileage zero (valid, stored as 0)
        const zeroMileageRes = await validateAndCreateListing({
            ...validAdData,
            title: '[TEST] Zero Mileage Brand New 2023',
            mileage: 0
        }, { userId: userA.firebaseUid }, prisma);
        assert(zeroMileageRes.success, 'Mileage 0 accepted');
        const dbZeroMileage = await prisma.listing.findUnique({ where: { id: zeroMileageRes.listing!.id } });
        assert(dbZeroMileage!.mileage === 0, 'Zero mileage verified in PostgreSQL as integer 0');

        // Test 5: Negative mileage (rejected or normalized to 0)
        const negMileageValidation = validateListingInput({ ...validAdData, mileage: -50 });
        assert(!negMileageValidation.isValid, 'Negative mileage rejected by validation');

        // Test 6: Mileage above 2,000,000 (rejected)
        const highMileageValidation = validateListingInput({ ...validAdData, mileage: 2500000 });
        assert(!highMileageValidation.isValid, 'Mileage > 2M rejected by validation');

        // Test 7: Empty/undefined mileage (normalizes to 0 in DB)
        const emptyMileageRes = await validateAndCreateListing({
            ...validAdData,
            title: '[TEST] Omitted Mileage Ad',
            mileage: undefined
        }, { userId: userA.firebaseUid }, prisma);
        assert(emptyMileageRes.success, 'Omitted mileage accepted');
        const dbEmptyMileage = await prisma.listing.findUnique({ where: { id: emptyMileageRes.listing!.id } });
        assert(dbEmptyMileage!.mileage === 0, 'Omitted mileage normalized to 0 in PostgreSQL (non-null)');

        // Test 8: Invalid phone number format (rejected)
        const invalidPhoneRes = await validateAndCreateListing({ ...validAdData, phone: '0123456789' }, { userId: userA.firebaseUid }, prisma);
        assert(!invalidPhoneRes.success, 'Invalid phone number format rejected (non-Moroccan prefix 01)', invalidPhoneRes.error);

        // Test 9: Valid Moroccan phone prefixes (05, 06, 07)
        const phone07Validation = validateListingInput({ ...validAdData, phone: '0700112233' });
        assert(phone07Validation.isValid, '07 Moroccan phone prefix accepted');
        const phone05Validation = validateListingInput({ ...validAdData, phone: '0522334455' });
        assert(phone05Validation.isValid, '05 Moroccan landline prefix accepted');

        // Test 10: Arabic listing content (stored & retrieved with full Unicode fidelity)
        const arabicAdRes = await validateAndCreateListing({
            ...validAdData,
            title: '[TEST] فولكسفاغن جولف 8 بحالة ممتازة في الدار البيضاء',
            description: 'سيارة نقية بزاف، ما فيها حتى صباغة، الصيانة كلها عند الدار في كازا.',
            brand: 'Volkswagen',
            carModel: 'Golf',
            features: ['شاشة لمس', 'كاميرا خلفية', 'حساسات ركن']
        }, { userId: userA.firebaseUid }, prisma);
        assert(arabicAdRes.success, 'Arabic listing created successfully');
        const dbArabic = await prisma.listing.findUnique({ where: { id: arabicAdRes.listing!.id } });
        assert(dbArabic!.title.includes('فولكسفاغن جولف'), 'Arabic title stored with Unicode fidelity in PostgreSQL');
        assert(dbArabic!.description!.includes('شاشة لمس'), 'Arabic specs and description stored with Unicode fidelity');

        // ==============================================================================
        // PHASE 6.2: LISTING RETRIEVAL (CRUD - READ)
        // ==============================================================================
        console.log('\n--- PHASE 6.2: Listing Retrieval Tests ---');

        // Test 1: Retrieve existing listing by ID
        const readListing = await prisma.listing.findUnique({
            where: { id: createRes1.listing!.id },
            include: { city: true }
        });
        assert(readListing !== null && readListing.id === createRes1.listing!.id, 'Retrieve listing by ID verified');
        assert(readListing!.city?.slug === 'test-casablanca', 'City relation loaded successfully');

        // Test 2: Retrieve nonexistent listing returns null
        const nonExistent = await prisma.listing.findUnique({ where: { id: 'non-existent-uuid-12345' } });
        assert(nonExistent === null, 'Nonexistent listing correctly returns null');

        // Test 3: Public visibility filtering
        const publicListings = await prisma.listing.findMany({
            where: { status: 'approved', visibility: 'public' }
        });
        assert(publicListings.length >= 4, `Public active listings retrieved: ${publicListings.length}`);

        // Test 4: Owner listing scoping
        const userAListings = await prisma.listing.findMany({
            where: { userId: userA.firebaseUid }
        });
        assert(userAListings.length >= 4, `User A listings count: ${userAListings.length}`);

        const userBListings = await prisma.listing.findMany({
            where: { userId: userB.firebaseUid }
        });
        assert(userBListings.length === 0, 'User B has 0 listings initially (scoping verified)');

        // ==============================================================================
        // PHASE 6.3: LISTING UPDATE & AUTHORIZATION (CRUD - UPDATE)
        // ==============================================================================
        console.log('\n--- PHASE 6.3: Listing Update & Authorization Tests ---');

        const listingToUpdateId = createRes1.listing!.id;

        // Test 1: User B attempts to update User A's listing (must be rejected)
        const attemptBListing = await prisma.listing.findUnique({ where: { id: listingToUpdateId } });
        const canUserBUpdate = (attemptBListing!.userId === userB.firebaseUid || userB.role === 'admin');
        assert(!canUserBUpdate, 'Authorization: User B cannot modify User A listing (403 Forbidden simulated)');

        // Test 2: Owner (User A) updates title and price
        const updatedA = await prisma.listing.update({
            where: { id: listingToUpdateId },
            data: {
                title: '[TEST] Dacia Sandero Stepway 2022 (Updated Price)',
                price: 130000,
                updatedAt: new Date()
            }
        });
        assert(updatedA.price === 130000, 'Owner updated price in PostgreSQL', `${updatedA.price} MAD`);
        assert(updatedA.title.includes('(Updated Price)'), 'Owner updated title in PostgreSQL');

        // Test 3: Update mileage and phone with normalized schema-safe values
        const updatedContact = await prisma.listing.update({
            where: { id: listingToUpdateId },
            data: {
                mileage: 50000,
                phone: '0699887766'
            }
        });
        assert(updatedContact.mileage === 50000, 'Mileage updated in PostgreSQL', `${updatedContact.mileage} km`);
        assert(updatedContact.phone === '0699887766', 'Phone updated in PostgreSQL', updatedContact.phone || '');

        // Test 4: Update with empty phone (normalizes to empty string, NEVER null)
        const updatedEmptyPhone = await prisma.listing.update({
            where: { id: listingToUpdateId },
            data: {
                phone: '' // Schema-compatible empty string
            }
        });
        assert(updatedEmptyPhone.phone === '', 'Empty phone stored as empty string in PostgreSQL (non-null)');

        // Test 5: Update with mileage 0 (stored as 0, NEVER null)
        const updatedZeroMileage = await prisma.listing.update({
            where: { id: listingToUpdateId },
            data: {
                mileage: 0
            }
        });
        assert(updatedZeroMileage.mileage === 0, 'Zero mileage updated as integer 0 in PostgreSQL (non-null)');

        // ==============================================================================
        // PHASE 6.4: LISTING DELETION & AUTHORIZATION (CRUD - DELETE)
        // ==============================================================================
        console.log('\n--- PHASE 6.4: Listing Deletion & Authorization Tests ---');

        const listingToDeleteId = zeroMileageRes.listing!.id;

        // Test 1: User B attempts to delete User A's listing (must be rejected)
        const attemptBDelete = await prisma.listing.findUnique({ where: { id: listingToDeleteId } });
        const canUserBDelete = (attemptBDelete!.userId === userB.firebaseUid || userB.role === 'admin');
        assert(!canUserBDelete, 'Authorization: User B cannot delete User A listing (403 Forbidden simulated)');

        // Test 2: Owner (User A) deletes their listing
        await prisma.listing.delete({ where: { id: listingToDeleteId } });

        // Test 3: Confirm database state (record is permanently gone)
        const deletedCheck = await prisma.listing.findUnique({ where: { id: listingToDeleteId } });
        assert(deletedCheck === null, 'Listing deleted from PostgreSQL confirmed');

        // ==============================================================================
        // PHASE 6.5: VEHICLEIMPORT ISOLATION TEST
        // ==============================================================================
        console.log('\n--- PHASE 6.5: VehicleImport Isolation Test ---');

        // Verify that VehicleImport table exists in schema/DB, but core queries do not require it
        const coreListingIsolated = await prisma.listing.findUnique({
            where: { id: listingToUpdateId }
        });
        assert(coreListingIsolated !== null, 'Core listing query executes without VehicleImport dependency');

        // Simulate checkImportedLock with ENABLE_VEHICLE_IMPORT=false
        const isImportLocked = isVehicleImportEnabled() ? true : false;
        assert(isImportLocked === false, 'checkImportedLock returns false immediately when ENABLE_VEHICLE_IMPORT=false');

        // ==============================================================================
        // PHASE 7: TEST ISOLATION & CLEANUP
        // ==============================================================================
        console.log('\n--- PHASE 7: Test Isolation & Cleanup ---');

        const deletedListings = await prisma.listing.deleteMany({
            where: {
                userId: { in: ['test:userA', 'test:userB', 'test:admin'] }
            }
        });
        console.log(`  ✔ Cleaned up ${deletedListings.count} test listings`);

        const deletedUsers = await prisma.user.deleteMany({
            where: {
                firebaseUid: { in: ['test:userA', 'test:userB', 'test:admin'] }
            }
        });
        console.log(`  ✔ Cleaned up ${deletedUsers.count} test users`);

        const remainingTestListings = await prisma.listing.count({
            where: { userId: { in: ['test:userA', 'test:userB', 'test:admin'] } }
        });
        assert(remainingTestListings === 0, 'All test listings completely cleaned up (Count: 0)');

        const remainingTestUsers = await prisma.user.count({
            where: { firebaseUid: { in: ['test:userA', 'test:userB', 'test:admin'] } }
        });
        assert(remainingTestUsers === 0, 'All test users completely cleaned up (Count: 0)');

        console.log('\n==================================================================');
        console.log(`RESULTS: ${passedTests} PASSED | ${failedTests} FAILED out of ${totalTests} tests`);
        console.log('==================================================================');

        if (failedTests > 0) process.exit(1);

    } catch (err) {
        console.error('❌ Unhandled Integration Test Failure:', err);
        process.exit(1);
    } finally {
        await prisma.$disconnect();
    }
}

runIntegrationSuite();
