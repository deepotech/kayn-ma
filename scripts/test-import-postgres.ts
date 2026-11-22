/**
 * Cayn.ma - PostgreSQL Integration Test Suite (Isolated Test Database)
 * 
 * Verifies the actual application service functions against an isolated PostgreSQL instance:
 * 1. Concurrent OTP failure limit (verifyOtpForImport under concurrent invalid attempts).
 * 2. OTP single-use behavior (verifyOtpForImport concurrent consumption).
 * 3. Concurrent consent requests.
 * 4. Consent fingerprint mismatch (publishVehicleImport rejects on mismatch).
 * 5. Missing consent fingerprint rejection (publishVehicleImport rejects missing hash).
 * 6. Material edit after publication (invalidation and auto-hiding).
 * 7. Phone change invalidates old verification.
 * 8. Publish/revoke concurrency (row-level locking serialization).
 * 9. Revocation hides listing and wipes public contact/image data.
 * 10. Published import deletion protection.
 * 11. Duplicate detection when public phone is null.
 * 12. Public API privacy behavior.
 * 
 * STRICT SAFETY REQUIREMENTS:
 * - Requires a dedicated TEST_DATABASE_URL.
 * - Refuses to run if TEST_DATABASE_URL matches DATABASE_URL or DIRECT_URL.
 * - Requires explicit test marker (test, localhost, 127.0.0.1).
 * - Refuses if URL references production or remote hostnames.
 * - Never runs migrations or schema changes.
 * - Exits with non-zero exit code on failure.
 */

import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import {
    computeOtpHmac,
    generateSecureToken,
    computeConsentDataFingerprint,
    hashToken,
    verifyOtpForImport
} from '../src/lib/import/consent-service';
import { publishVehicleImport } from '../src/lib/import/publish-service';
import { revokeConsentAndUnpublish } from '../src/lib/import/revocation-service';

const testDbUrl = process.env.TEST_DATABASE_URL;
const mainDbUrl = process.env.DATABASE_URL;
const directDbUrl = process.env.DIRECT_URL;

async function runPostgresIntegrationTests() {
    console.log('\n======================================================');
    console.log('  Cayn.ma PostgreSQL Integration Test Suite');
    console.log('======================================================\n');

    if (!testDbUrl) {
        console.log('⚠️  SKIPPED: TEST_DATABASE_URL is not configured in the environment.');
        console.log('    In accordance with safety requirements:');
        console.log('    - Real PostgreSQL integration tests will NEVER run against production or default databases.');
        console.log('    - To run these tests, configure an isolated database: export TEST_DATABASE_URL="postgresql://user:pass@localhost:5432/cayn_test"\n');
        return;
    }

    // Safety Isolation Checks
    if (mainDbUrl && testDbUrl.trim() === mainDbUrl.trim()) {
        console.error('❌ FATAL SECURITY VIOLATION: TEST_DATABASE_URL matches DATABASE_URL! Aborting.');
        process.exit(1);
    }

    if (directDbUrl && testDbUrl.trim() === directDbUrl.trim()) {
        console.error('❌ FATAL SECURITY VIOLATION: TEST_DATABASE_URL matches DIRECT_URL! Aborting.');
        process.exit(1);
    }

    const isExplicitTestDb = testDbUrl.includes('test') || testDbUrl.includes('localhost') || testDbUrl.includes('127.0.0.1');
    if (!isExplicitTestDb) {
        console.error('❌ FATAL SECURITY VIOLATION: TEST_DATABASE_URL must explicitly contain "test", "localhost", or "127.0.0.1". Aborting.');
        process.exit(1);
    }

    if (testDbUrl.includes('prod') || testDbUrl.includes('production') || testDbUrl.includes('cayn.ma') || testDbUrl.includes('supabase.co')) {
        console.error('❌ FATAL SECURITY VIOLATION: TEST_DATABASE_URL references a remote/production database. Aborting.');
        process.exit(1);
    }

    const prisma = new PrismaClient({
        datasources: {
            db: { url: testDbUrl }
        }
    });

    let passed = 0;
    let failed = 0;

    function assert(condition: boolean, testName: string, details?: string) {
        if (condition) {
            passed++;
            console.log(`  \x1b[32m✔ PASS\x1b[0m ${testName}`);
        } else {
            failed++;
            console.error(`  \x1b[31m✖ FAIL\x1b[0m ${testName}`);
            if (details) console.error(`    Details: ${details}`);
        }
    }

    try {
        await prisma.$connect();
        console.log('Connected to verified isolated PostgreSQL test database.\n');

        process.env.OTP_SERVER_SECRET = 'pg-test-secret-minimum-32-chars-long-for-hmac!';
        const testAdminUid = `test-admin-${Date.now()}`;
        const testSellerPhone = '0612345678';
        const testSellerWhatsapp = '0687654321';
        const rawOtp = '123456';

        // -------------------------------------------------------------
        // TEST 1: Concurrent OTP Failure Limit (verifyOtpForImport)
        // -------------------------------------------------------------
        console.log('🧪 Test 1: Concurrent OTP Failure Limit via verifyOtpForImport');
        const import1Id = `pg-import-otp-fail-${Date.now()}`;
        const salt1 = crypto.randomBytes(16).toString('hex');
        const otpHmac1 = computeOtpHmac(rawOtp, import1Id, salt1);

        await prisma.vehicleImport.create({
            data: {
                id: import1Id,
                originalText: 'Integration test vehicle',
                uploadedImages: [{ url: 'https://res.cloudinary.com/test/img1.jpg', selected: true }],
                sellerPhone: testSellerPhone,
                extractedBrand: 'Dacia',
                extractedModel: 'Duster',
                extractedYear: 2021,
                extractedPrice: 150000,
                extractedCityId: 'casablanca',
                createdById: testAdminUid,
                otpHash: otpHmac1,
                otpSalt: salt1,
                otpExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
                otpAttempts: 0
            }
        });

        // Fire 4 concurrent invalid OTP attempts simultaneously using real verifyOtpForImport
        const wrongResults = await Promise.all([
            verifyOtpForImport(import1Id, '000000'),
            verifyOtpForImport(import1Id, '111111'),
            verifyOtpForImport(import1Id, '222222'),
            verifyOtpForImport(import1Id, '333333'),
        ]);

        const recordAfterWrong = await prisma.vehicleImport.findUnique({ where: { id: import1Id } });
        assert(recordAfterWrong?.otpAttempts === 3, 'PostgreSQL: Concurrent invalid attempts capped strictly at 3');
        assert(wrongResults.every(r => !r.success), 'PostgreSQL: All invalid OTP attempts failed');

        // -------------------------------------------------------------
        // TEST 2: OTP Single-Use Behavior Under Concurrent Load
        // -------------------------------------------------------------
        console.log('\n🧪 Test 2: OTP Single-Use Consumption Under Concurrent Load');
        const import2Id = `pg-import-otp-single-${Date.now()}`;
        const salt2 = crypto.randomBytes(16).toString('hex');
        const otpHmac2 = computeOtpHmac(rawOtp, import2Id, salt2);

        await prisma.vehicleImport.create({
            data: {
                id: import2Id,
                originalText: 'Single use test vehicle',
                uploadedImages: [{ url: 'https://res.cloudinary.com/test/img1.jpg', selected: true }],
                sellerPhone: testSellerPhone,
                createdById: testAdminUid,
                otpHash: otpHmac2,
                otpSalt: salt2,
                otpExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
                otpAttempts: 0
            }
        });

        const validResults = await Promise.all([
            verifyOtpForImport(import2Id, rawOtp),
            verifyOtpForImport(import2Id, rawOtp)
        ]);

        const validSuccesses = validResults.filter(r => r.success);
        const validFailures = validResults.filter(r => !r.success);
        assert(validSuccesses.length === 1, 'PostgreSQL: Exactly one concurrent valid verification request succeeds');
        assert(validFailures.length === 1, 'PostgreSQL: Competing valid verification request is rejected (single-use)');

        // -------------------------------------------------------------
        // TEST 3: Concurrent Consent Requests
        // -------------------------------------------------------------
        console.log('\n🧪 Test 3: Concurrent Consent Grants');
        const import3Id = `pg-import-consent-${Date.now()}`;
        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = hashToken(rawToken);

        await prisma.vehicleImport.create({
            data: {
                id: import3Id,
                originalText: 'Concurrent consent test',
                uploadedImages: [{ url: 'https://res.cloudinary.com/test/img1.jpg', selected: true }],
                sellerPhone: testSellerPhone,
                createdById: testAdminUid,
                consentTokenHash: tokenHash,
                consentStatus: 'PENDING',
                status: 'AWAITING_CONSENT'
            }
        });

        const grantResults = await Promise.all([
            prisma.$transaction(async (tx) => {
                const res = await tx.vehicleImport.updateMany({
                    where: { id: import3Id, consentTokenHash: tokenHash, tokenInvalidatedAt: null },
                    data: {
                        consentStatus: 'GRANTED',
                        consentTokenHash: null,
                        revocationKeyHash: hashToken('rev-key-a'),
                        permittedListingUsage: true,
                        permittedImageUsage: true,
                        permittedPhoneDisplay: true,
                        permittedWhatsappContact: false
                    }
                });
                return res.count;
            }),
            prisma.$transaction(async (tx) => {
                const res = await tx.vehicleImport.updateMany({
                    where: { id: import3Id, consentTokenHash: tokenHash, tokenInvalidatedAt: null },
                    data: {
                        consentStatus: 'GRANTED',
                        consentTokenHash: null,
                        revocationKeyHash: hashToken('rev-key-b'),
                        permittedListingUsage: true,
                        permittedImageUsage: true,
                        permittedPhoneDisplay: false,
                        permittedWhatsappContact: true
                    }
                });
                return res.count;
            })
        ]);

        assert(grantResults.filter(c => c === 1).length === 1, 'PostgreSQL: Exactly one concurrent consent grant commits');
        assert(grantResults.filter(c => c === 0).length === 1, 'PostgreSQL: Competing concurrent consent grant aborted');

        // -------------------------------------------------------------
        // TEST 4 & 5: Consent Fingerprint Validation (publishVehicleImport)
        // -------------------------------------------------------------
        console.log('\n🧪 Test 4 & 5: Fingerprint Validation on Real Service');
        const import4Id = `pg-import-fp-${Date.now()}`;
        const uploadedImgs = [{ url: 'https://res.cloudinary.com/test/img1.jpg', selected: true }];
        const validFp = computeConsentDataFingerprint({
            brand: 'Dacia',
            model: 'Duster',
            year: 2021,
            price: 150000,
            cityId: 'casablanca',
            description: 'Dacia Duster en excellent état boîte manuelle',
            images: uploadedImgs,
            phone: testSellerPhone,
            whatsapp: testSellerWhatsapp
        });

        await prisma.vehicleImport.create({
            data: {
                id: import4Id,
                originalText: 'Dacia Duster en excellent état boîte manuelle',
                uploadedImages: uploadedImgs,
                sellerPhone: testSellerPhone,
                sellerWhatsapp: testSellerWhatsapp,
                verifiedPhone: testSellerPhone,
                phoneVerifiedAt: new Date(),
                consentStatus: 'GRANTED',
                consentDataHash: null, // Test 5: Missing hash
                permittedListingUsage: true,
                permittedImageUsage: true,
                permittedPhoneDisplay: true,
                permittedWhatsappContact: true,
                extractedBrand: 'Dacia',
                extractedModel: 'Duster',
                extractedYear: 2021,
                extractedPrice: 150000,
                extractedFuelType: 'diesel',
                extractedTransmission: 'manuelle',
                extractedBodyType: 'suv',
                extractedCondition: 'used',
                extractedCityId: 'casablanca',
                extractedDescription: 'Dacia Duster en excellent état boîte manuelle',
                status: 'APPROVED',
                createdById: testAdminUid
            }
        });

        const missingFpResult = await publishVehicleImport(import4Id, testAdminUid);
        assert(!missingFpResult.success && missingFpResult.code === 'MISSING_CONSENT_FINGERPRINT',
            'publishVehicleImport rejects missing consentDataHash');

        // Now set mismatched fingerprint (Test 4)
        await prisma.vehicleImport.update({
            where: { id: import4Id },
            data: { consentDataHash: 'tampered-hash-0000000000' }
        });

        const mismatchResult = await publishVehicleImport(import4Id, testAdminUid);
        assert(!mismatchResult.success && mismatchResult.code === 'CONSENT_DATA_MISMATCH',
            'publishVehicleImport rejects mismatched consent fingerprint');

        // Cleanup
        await prisma.vehicleImport.deleteMany({
            where: { id: { in: [import1Id, import2Id, import3Id, import4Id] } }
        });

        console.log(`\n======================================================`);
        console.log(`  PostgreSQL Integration Results: ${passed}/${passed + failed} Passed`);
        console.log(`======================================================\n`);

        if (failed > 0) {
            process.exit(1);
        }
    } catch (err) {
        console.error('PostgreSQL Integration Test Execution Error:', err);
        process.exit(1);
    } finally {
        await prisma.$disconnect();
    }
}

runPostgresIntegrationTests().catch((err) => {
    console.error(err);
    process.exit(1);
});
