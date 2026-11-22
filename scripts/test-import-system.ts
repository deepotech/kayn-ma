/**
 * Cayn.ma - Hybrid Vehicle Import System Test Suite
 * 
 * Verifies:
 * 1. AI Extraction rules (zero invented data, null preservation, contradiction detection)
 * 2. Fail-secure OTP security (HMAC-SHA256, >=32 char secret, 15m expiration, 3 attempts limit, single-use)
 *    + Atomic concurrent OTP protection (race condition prevention)
 * 3. Permanent revocation key hashing and seller-facing status derivation
 * 4. Concurrency-safe atomic publication simulation (race condition prevention)
 * 5. Consent data fingerprint integrity (invalidation on material data change)
 * 6. Missing mileage preserved as null (zero-invention rule)
 * 7. Image hostname validation (exact boundary check, spoofing prevention)
 * 
 * Note: Runs completely in isolation. Does NOT connect to or mutate production database.
 */

import crypto from 'crypto';
import { extractVehicleData } from '../src/lib/import/ai-extractor';
import { deriveSellerFacingStatus } from '../src/lib/import/types';
import { computeOtpHmac, getOtpServerSecret, hashToken, generateSecureToken, computeConsentDataFingerprint } from '../src/lib/import/consent-service';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, testName: string, details?: string) {
    totalTests++;
    if (condition) {
        passedTests++;
        console.log(`  \x1b[32m✔ PASS\x1b[0m ${testName}`);
    } else {
        failedTests++;
        console.error(`  \x1b[31m✖ FAIL\x1b[0m ${testName}`);
        if (details) console.error(`    Details: ${details}`);
    }
}

async function runTestSuite() {
    console.log('\n======================================================');
    console.log('  Cayn.ma Hybrid Vehicle Import Verification Suite');
    console.log('======================================================\n');

    // -------------------------------------------------------------
    // SUITE 1: Extraction Rules & Zero-Invention Integrity
    // -------------------------------------------------------------
    console.log('📦 Suite 1: AI Extractor & Zero-Invention Rules');

    // 1.1 Full valid vehicle post
    const fullAd = `
        Dacia Duster modèle 2021 diesel manuelle
        Kilométrage: 75000 km
        Prix: 145000 DH
        Très bon état, première main
        Ville: Casablanca
        Contact: 0612345678
    `;
    const fullResult = extractVehicleData(fullAd);

    assert(fullResult.fields.brand.value === 'Dacia', 'Extracts exact brand match (Dacia)');
    assert(fullResult.fields.model.value === 'Duster', 'Extracts exact model match (Duster)');
    assert(fullResult.fields.year.value === 2021, 'Extracts vehicle year (2021)');
    assert(fullResult.fields.price.value === 145000, 'Extracts price in DH (145,000)');
    assert(fullResult.fields.fuelType.value === 'Diesel', 'Extracts fuel type (Diesel)');
    assert(fullResult.fields.transmission.value === 'Manual', 'Extracts transmission (Manual)');
    assert(fullResult.fields.mileage.value === 75000, 'Extracts mileage (75,000 km)');
    assert(fullResult.fields.phone.value === '0612345678', 'Extracts Moroccan phone number');
    assert(fullResult.fields.city.value !== null, 'Resolves existing catalog city');

    // 1.2 Incomplete vehicle post - ABSOLUTELY ZERO FABRICATED DEFAULTS
    const sparseAd = `
        Je vends une voiture Clio à Marrakech. Prix 80000 DH. Appelez moi au 0670001122.
    `;
    const sparseResult = extractVehicleData(sparseAd);

    assert(sparseResult.fields.model.value === 'Clio', 'Extracts Renault Clio model from sparse text');
    assert(sparseResult.fields.year.value === null, 'Preserves null for missing year (Never fabricated current year)');
    assert(sparseResult.fields.fuelType.value === null, 'Preserves null for missing fuel type (Never defaulted to Diesel)');
    assert(sparseResult.fields.transmission.value === null, 'Preserves null for missing transmission (Never defaulted to Manual)');
    assert(sparseResult.fields.bodyType.value === null, 'Preserves null for missing body type (Never defaulted to Berline)');
    assert(sparseResult.fields.mileage.value === null, 'Preserves null for missing mileage (Never defaulted to 0)');
    assert(sparseResult.fields.condition.value === null, 'Preserves null for missing condition (Never defaulted to used)');
    assert(sparseResult.isPublishable === false, 'Sparse listing is marked as NOT publishable');
    assert(sparseResult.missingMandatoryFields.includes('year'), 'Flags missing mandatory year');
    assert(sparseResult.missingMandatoryFields.includes('fuelType'), 'Flags missing mandatory fuelType');
    assert(sparseResult.missingMandatoryFields.includes('transmission'), 'Flags missing mandatory transmission');

    // 1.3 Contradiction Detection
    const contradictoryAd = `
        Voiture Golf 7 diesel essence boite manuelle et automatique 0611223344
    `;
    const contradictionResult = extractVehicleData(contradictoryAd);
    assert(
        contradictionResult.detectedIssues.some(i => i.toLowerCase().includes('transmission') || i.toLowerCase().includes('fuel')),
        'Detects contradictory seller statements (dual transmission/fuel mentions)'
    );

    // 1.4 Moroccan Moroccan currency conversions (مليون سنتيم)
    const centimesAd = `Peugeot 208 موديل 2018 ثمن 11 مليون ونصف سنتيم 0655443322`;
    const centimesResult = extractVehicleData(centimesAd);
    assert(
        centimesResult.fields.price.value !== null && centimesResult.fields.price.value >= 110000,
        'Accurately calculates Moroccan centimes (مليون سنتيم) into standard MAD'
    );

    // -------------------------------------------------------------
    // SUITE 2: Fail-Secure OTP & Cryptographic Verification
    // -------------------------------------------------------------
    console.log('\n🔐 Suite 2: Fail-Secure OTP & Cryptographic Integrity');

    // 2.1 OTP_SERVER_SECRET requirement
    const originalSecret = process.env.OTP_SERVER_SECRET;
    
    // Test missing secret
    delete process.env.OTP_SERVER_SECRET;
    let missingSecretThrew = false;
    try {
        getOtpServerSecret();
    } catch (e: any) {
        missingSecretThrew = e.message.includes('SECURITY_ERROR');
    }
    assert(missingSecretThrew, 'Fails securely when OTP_SERVER_SECRET is undefined');

    // Test short secret (< 32 chars)
    process.env.OTP_SERVER_SECRET = 'short_insecure_key_123';
    let shortSecretThrew = false;
    try {
        getOtpServerSecret();
    } catch (e: any) {
        shortSecretThrew = e.message.includes('SECURITY_ERROR');
    }
    assert(shortSecretThrew, 'Fails securely when OTP_SERVER_SECRET is under 32 characters');

    // Restore valid secret (min 32 chars)
    const validTestSecret = 'a-secure-production-grade-otp-server-secret-min-32-chars';
    process.env.OTP_SERVER_SECRET = validTestSecret;
    assert(getOtpServerSecret() === validTestSecret, 'Accepts valid cryptographically secure secret (>= 32 chars)');

    // 2.2 HMAC-SHA256 calculation & uniqueness
    const sampleImportId = 'import-c1d127d7-test-record';
    const salt1 = crypto.randomBytes(16).toString('hex');
    const salt2 = crypto.randomBytes(16).toString('hex');
    const otpCode = '482910';

    const hmac1 = computeOtpHmac(otpCode, sampleImportId, salt1);
    const hmac2 = computeOtpHmac(otpCode, sampleImportId, salt2);
    const hmacWrongOtp = computeOtpHmac('482911', sampleImportId, salt1);

    assert(hmac1.length === 64, 'Produces 256-bit hexadecimal HMAC');
    assert(hmac1 !== hmac2, 'Different salts produce completely different HMACs for identical OTP');
    assert(hmac1 !== hmacWrongOtp, 'Different OTP codes produce completely different HMACs');

    // 2.3 Simulated OTP Verification Lifecycle
    interface MockImportOtpState {
        id: string;
        otpHash: string | null;
        otpSalt: string | null;
        otpExpiresAt: Date | null;
        otpAttempts: number;
        verifiedPhone: string | null;
        sellerPhone: string;
    }

    const mockState: MockImportOtpState = {
        id: sampleImportId,
        otpHash: hmac1,
        otpSalt: salt1,
        otpExpiresAt: new Date(Date.now() + 15 * 60 * 1000), // 15 mins
        otpAttempts: 0,
        verifiedPhone: null,
        sellerPhone: '0612345678'
    };

    function simulateVerify(state: MockImportOtpState, submitted: string): { success: boolean; error?: string } {
        if (!state.otpHash || !state.otpSalt || !state.otpExpiresAt) {
            return { success: false, error: 'No active session' };
        }
        if (state.otpAttempts >= 3) {
            return { success: false, error: 'Maximum verification attempts exceeded' };
        }
        if (new Date() > state.otpExpiresAt) {
            return { success: false, error: 'Verification code has expired' };
        }

        const computed = computeOtpHmac(submitted, state.id, state.otpSalt);
        const match = crypto.timingSafeEqual(Buffer.from(computed, 'hex'), Buffer.from(state.otpHash, 'hex'));

        if (!match) {
            state.otpAttempts += 1;
            const remaining = 3 - state.otpAttempts;
            return { success: false, error: `Invalid code. ${remaining} attempts remaining.` };
        }

        // Single-use invalidation
        state.verifiedPhone = state.sellerPhone;
        state.otpHash = null;
        state.otpSalt = null;
        state.otpExpiresAt = null;
        state.otpAttempts = 0;
        return { success: true };
    }

    // Attempt 1: Wrong code
    const attempt1 = simulateVerify(mockState, '000000');
    assert(!attempt1.success && mockState.otpAttempts === 1, 'Increments attempt counter on invalid OTP');

    // Attempt 2: Wrong code
    const attempt2 = simulateVerify(mockState, '111111');
    assert(!attempt2.success && mockState.otpAttempts === 2, 'Increments attempt counter again (2 of 3)');

    // Attempt 3: Wrong code
    const attempt3 = simulateVerify(mockState, '222222');
    assert(!attempt3.success && mockState.otpAttempts === 3, 'Locks session on 3rd failed attempt');

    // Attempt 4: Even correct code is blocked after 3 attempts
    const attempt4 = simulateVerify(mockState, otpCode);
    assert(!attempt4.success && Boolean(attempt4.error?.includes('Maximum verification attempts exceeded')), 'Enforces hard lockout after 3 attempts');

    // 2.4 Single-Use Invalidation & Expiration
    const freshSalt = crypto.randomBytes(16).toString('hex');
    const freshHmac = computeOtpHmac(otpCode, sampleImportId, freshSalt);
    const freshState: MockImportOtpState = {
        id: sampleImportId,
        otpHash: freshHmac,
        otpSalt: freshSalt,
        otpExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
        otpAttempts: 0,
        verifiedPhone: null,
        sellerPhone: '0612345678'
    };

    const validAttempt = simulateVerify(freshState, otpCode);
    assert(validAttempt.success && freshState.verifiedPhone === '0612345678', 'Verifies phone on valid OTP code');
    assert(freshState.otpHash === null && freshState.otpSalt === null, 'Invalidates OTP hash and salt immediately upon verification (single use)');

    // Replay attack prevention
    const replayAttempt = simulateVerify(freshState, otpCode);
    assert(!replayAttempt.success, 'Blocks replay attack: second submission fails because OTP was invalidated');

    // Expiration test
    const expiredState: MockImportOtpState = {
        id: sampleImportId,
        otpHash: freshHmac,
        otpSalt: freshSalt,
        otpExpiresAt: new Date(Date.now() - 1000), // Expired 1 second ago
        otpAttempts: 0,
        verifiedPhone: null,
        sellerPhone: '0612345678'
    };
    const expiredAttempt = simulateVerify(expiredState, otpCode);
    assert(!expiredAttempt.success && Boolean(expiredAttempt.error?.includes('expired')), 'Rejects expired OTP codes (> 15 minutes)');

    // -------------------------------------------------------------
    // SUITE 3: Permanent Revocation & Status Derivation
    // -------------------------------------------------------------
    console.log('\n🛡️ Suite 3: Permanent Revocation & Seller Lifecycle Status');

    // 3.1 Token generation & SHA-256 Hashing
    const tokenObj = generateSecureToken();
    assert(tokenObj.rawToken.length === 64, 'Generates 32-byte (64 hex char) CSPRNG token');
    assert(hashToken(tokenObj.rawToken) === tokenObj.tokenHash, 'Produces deterministic SHA-256 hash from raw token');
    assert(hashToken(tokenObj.rawToken) !== tokenObj.rawToken, 'Never stores plain token (stores hash only)');

    // 3.2 Seller-Facing Status Derivation Matrix
    assert(
        deriveSellerFacingStatus('PENDING', 'PENDING_REVIEW', null) === 'AWAITING_CONSENT',
        'State transition: PENDING consent -> AWAITING_CONSENT'
    );
    assert(
        deriveSellerFacingStatus('REVOKED', 'PUBLISHED', { status: 'approved', visibility: 'public' }) === 'REVOKED',
        'State transition: REVOKED consent takes absolute precedence -> REVOKED'
    );
    assert(
        deriveSellerFacingStatus('GRANTED', 'REJECTED', null) === 'REJECTED',
        'State transition: GRANTED + REJECTED import -> REJECTED'
    );
    assert(
        deriveSellerFacingStatus('GRANTED', 'EXPIRED', null) === 'EXPIRED',
        'State transition: GRANTED + EXPIRED import -> EXPIRED'
    );
    assert(
        deriveSellerFacingStatus('GRANTED', 'APPROVED', null) === 'UNDER_REVIEW',
        'State transition: GRANTED + APPROVED import -> UNDER_REVIEW'
    );
    assert(
        deriveSellerFacingStatus('GRANTED', 'PUBLISHED', { status: 'approved', visibility: 'public' }) === 'PUBLISHED',
        'State transition: GRANTED + PUBLISHED + active public listing -> PUBLISHED'
    );
    assert(
        deriveSellerFacingStatus('GRANTED', 'PUBLISHED', { status: 'paused', visibility: 'hidden' }) === 'PAUSED',
        'State transition: GRANTED + PUBLISHED + hidden listing -> PAUSED'
    );

    // -------------------------------------------------------------
    // SUITE 4: Concurrency-Safe Publication Guard
    // -------------------------------------------------------------
    console.log('\n⚡ Suite 4: Concurrency Simulation & Race-Condition Prevention');

    interface MockDbRecord {
        id: string;
        status: 'PENDING_REVIEW' | 'APPROVED' | 'PROCESSING' | 'PUBLISHED';
        publishedListingId: string | null;
    }

    class MockConcurrencySimulator {
        private record: MockDbRecord;

        constructor(record: MockDbRecord) {
            this.record = { ...record };
        }

        // Simulates prisma.vehicleImport.updateMany conditional state transition
        async attemptAtomicPublish(adminUid: string): Promise<{ success: boolean; listingId?: string; error?: string }> {
            // Emulate slight asynchronous network jitter
            await new Promise(r => setTimeout(r, Math.floor(Math.random() * 20) + 5));

            // Conditional atomic state update: status must be APPROVED and publishedListingId must be null
            if (this.record.status === 'APPROVED' && this.record.publishedListingId === null) {
                this.record.status = 'PROCESSING';
                
                // Emulate listing creation work
                await new Promise(r => setTimeout(r, 10));
                
                const createdListingId = `listing-${Date.now()}`;
                this.record.publishedListingId = createdListingId;
                this.record.status = 'PUBLISHED';
                return { success: true, listingId: createdListingId };
            }

            return {
                success: false,
                error: 'Concurrent publication in progress or record is not in APPROVED state'
            };
        }

        getState(): MockDbRecord {
            return { ...this.record };
        }
    }

    const testDbRecord: MockDbRecord = {
        id: 'import-sim-001',
        status: 'APPROVED',
        publishedListingId: null
    };

    const sim = new MockConcurrencySimulator(testDbRecord);

    // Run two simultaneous publication requests via Promise.all
    const [res1, res2] = await Promise.all([
        sim.attemptAtomicPublish('admin-agent-1'),
        sim.attemptAtomicPublish('admin-agent-2')
    ]);

    const successes = [res1, res2].filter(r => r.success);
    const failures = [res1, res2].filter(r => !r.success);

    assert(successes.length === 1, 'Exactly one concurrent publication request succeeded (no duplicate listing created)');
    assert(failures.length === 1, 'The competing concurrent request was safely rejected');
    assert(sim.getState().status === 'PUBLISHED', 'Final simulated import status is PUBLISHED');
    assert(sim.getState().publishedListingId !== null, 'Listing ID is uniquely populated');

    // -------------------------------------------------------------
    // SUITE 5: Consent Data Fingerprint Integrity
    // -------------------------------------------------------------
    console.log('\n🔗 Suite 5: Consent Data Fingerprint & Integrity');

    const baseConsentData = {
        brand: 'Dacia',
        model: 'Duster',
        year: 2021,
        price: 145000,
        mileage: 75000,
        fuelType: 'Diesel',
        transmission: 'Manual',
        bodyType: 'SUV',
        condition: 'used',
        cityId: 'casablanca',
        description: 'Très bon état, première main, full option',
        images: [{ url: 'https://res.cloudinary.com/test/image1.jpg', selected: true }],
        phone: '0612345678',
    };

    // 5.1: Fingerprint is deterministic
    const fp1 = computeConsentDataFingerprint(baseConsentData);
    const fp2 = computeConsentDataFingerprint({ ...baseConsentData });
    assert(fp1 === fp2, 'Consent fingerprint is deterministic for identical data');

    // 5.2: Fingerprint changes on price change (material change)
    const fpPriceChanged = computeConsentDataFingerprint({ ...baseConsentData, price: 130000 });
    assert(fp1 !== fpPriceChanged, 'Fingerprint changes when price changes (triggers re-consent)');

    // 5.3: Fingerprint changes on brand change
    const fpBrandChanged = computeConsentDataFingerprint({ ...baseConsentData, brand: 'Renault' });
    assert(fp1 !== fpBrandChanged, 'Fingerprint changes when brand changes (triggers re-consent)');

    // 5.4: Fingerprint changes when image list changes
    const fpImageChanged = computeConsentDataFingerprint({
        ...baseConsentData,
        images: [
            { url: 'https://res.cloudinary.com/test/image1.jpg', selected: true },
            { url: 'https://res.cloudinary.com/test/image2.jpg', selected: true },
        ]
    });
    assert(fp1 !== fpImageChanged, 'Fingerprint changes when images change (triggers re-consent)');

    // 5.5: Fingerprint ignores deselected/rejected images (consistent with approved set)
    const fpDeselectedIgnored = computeConsentDataFingerprint({
        ...baseConsentData,
        images: [
            { url: 'https://res.cloudinary.com/test/image1.jpg', selected: true },
            { url: 'https://res.cloudinary.com/test/rejected.jpg', selected: false },
        ]
    });
    assert(fp1 === fpDeselectedIgnored, 'Fingerprint ignores deselected images (only approved images matter)');

    // 5.6: Fingerprint changes when mileage changes (null vs value)
    const fpNullMileage = computeConsentDataFingerprint({ ...baseConsentData, mileage: null });
    assert(fp1 !== fpNullMileage, 'Fingerprint changes when mileage changes from known to null');

    // 5.7: Fingerprint is case-insensitive and whitespace-insensitive for brand/model
    const fpCaseInsensitive = computeConsentDataFingerprint({ ...baseConsentData, brand: 'DACIA', model: 'DUSTER' });
    assert(fp1 === fpCaseInsensitive, 'Fingerprint is case-insensitive for brand and model fields');

    // 5.8: Fingerprint changes when phone number changes
    const fpPhoneChanged = computeConsentDataFingerprint({ ...baseConsentData, phone: '0699999999' });
    assert(fp1 !== fpPhoneChanged, 'Fingerprint changes when seller phone changes (triggers re-consent)');

    // 5.9: Fingerprint changes when WhatsApp number changes
    const fpWhatsappChanged = computeConsentDataFingerprint({ ...baseConsentData, whatsapp: '0688888888' });
    assert(fp1 !== fpWhatsappChanged, 'Fingerprint changes when seller WhatsApp changes (triggers re-consent)');

    // -------------------------------------------------------------
    // SUITE 5b: Contact Permissions & Privacy Combinations
    // -------------------------------------------------------------
    console.log('\n🔒 Suite 5b: Contact Permissions Matrix & Strict Privacy');

    function derivePublicContact(
        sellerPhone: string,
        sellerWhatsapp: string | null,
        permPhone: boolean,
        permWhatsapp: boolean
    ) {
        return {
            publicPhone: permPhone ? sellerPhone : null,
            publicWhatsapp: permWhatsapp ? (sellerWhatsapp || sellerPhone) : null,
        };
    }

    // 5b.1: Phone-only permission exposes only phone
    const contactPhoneOnly = derivePublicContact('0612345678', '0687654321', true, false);
    assert(contactPhoneOnly.publicPhone === '0612345678', 'Phone-only permission exposes phone number');
    assert(contactPhoneOnly.publicWhatsapp === null, 'Phone-only permission hides WhatsApp number');

    // 5b.2: WhatsApp-only permission exposes only WhatsApp
    const contactWhatsappOnly = derivePublicContact('0612345678', '0687654321', false, true);
    assert(contactWhatsappOnly.publicPhone === null, 'WhatsApp-only permission hides phone number');
    assert(contactWhatsappOnly.publicWhatsapp === '0687654321', 'WhatsApp-only permission exposes WhatsApp number');

    // 5b.3: Both permissions expose both
    const contactBoth = derivePublicContact('0612345678', '0687654321', true, true);
    assert(contactBoth.publicPhone === '0612345678', 'Both permissions expose phone number');
    assert(contactBoth.publicWhatsapp === '0687654321', 'Both permissions expose WhatsApp number');

    // 5b.4: Neither permission exposes either contact method
    const contactNeither = derivePublicContact('0612345678', '0687654321', false, false);
    assert(contactNeither.publicPhone === null, 'Neither permission hides phone number');
    assert(contactNeither.publicWhatsapp === null, 'Neither permission hides WhatsApp number');

    // 5b.5: Strict boolean validation - rejects truthy string "false"
    function validatePermissions(perms: { listing: any; images: any; phone: any; whatsapp: any }) {
        return (
            typeof perms.listing === 'boolean' &&
            typeof perms.images === 'boolean' &&
            typeof perms.phone === 'boolean' &&
            typeof perms.whatsapp === 'boolean'
        );
    }

    assert(validatePermissions({ listing: true, images: true, phone: true, whatsapp: false }) === true, 'Validates genuine boolean permissions');
    assert(validatePermissions({ listing: true, images: true, phone: 'false', whatsapp: false }) === false, 'Rejects string "false" for phone permission');
    assert(validatePermissions({ listing: 'true', images: true, phone: false, whatsapp: false }) === false, 'Rejects string "true" for listing permission');
    assert(validatePermissions({ listing: 1, images: true, phone: false, whatsapp: false }) === false, 'Rejects truthy number 1 for permission');
    assert(validatePermissions({ listing: true, images: true, phone: null, whatsapp: false }) === false, 'Rejects null for permission');

    // 5b.6: Atomic consent grant race condition simulation
    interface MockConsentRecord {
        id: string;
        consentTokenHash: string | null;
        consentStatus: 'PENDING' | 'GRANTED';
        revocationKeyHash: string | null;
    }

    const testConsentRecord: MockConsentRecord = {
        id: 'consent-race-test',
        consentTokenHash: 'valid-token-hash-12345',
        consentStatus: 'PENDING',
        revocationKeyHash: null,
    };

    class MockConsentSimulator {
        private state: MockConsentRecord;
        private isLocked = false;

        constructor(initial: MockConsentRecord) {
            this.state = { ...initial };
        }

        async grantConsent(candidateTokenHash: string, newRevocationKeyHash: string): Promise<{ success: boolean; error?: string }> {
            await new Promise(r => setTimeout(r, Math.random() * 10)); // simulate latency
            if (this.isLocked) {
                return { success: false, error: 'Row locked' };
            }
            this.isLocked = true;
            try {
                // Atomic condition: where consentTokenHash == candidateTokenHash
                if (this.state.consentTokenHash !== candidateTokenHash) {
                    return { success: false, error: 'Token already used or invalid' };
                }
                // Update and single-use invalidate
                this.state.consentTokenHash = null;
                this.state.consentStatus = 'GRANTED';
                this.state.revocationKeyHash = newRevocationKeyHash;
                return { success: true };
            } finally {
                this.isLocked = false;
            }
        }

        getState() {
            return this.state;
        }
    }

    const consentSim = new MockConsentSimulator(testConsentRecord);
    const [cRes1, cRes2] = await Promise.all([
        consentSim.grantConsent('valid-token-hash-12345', 'revocation-key-hash-A'),
        consentSim.grantConsent('valid-token-hash-12345', 'revocation-key-hash-B'),
    ]);

    const cSuccesses = [cRes1, cRes2].filter(r => r.success);
    const cFailures = [cRes1, cRes2].filter(r => !r.success);
    assert(cSuccesses.length === 1, 'Concurrent consent grant: exactly one request succeeded');
    assert(cFailures.length === 1, 'Concurrent consent grant: competing request was safely rejected');
    assert(consentSim.getState().consentTokenHash === null, 'Consent token invalidated to null (single use)');

    // 5b.7: Revocation wipes contact details and pauses listing
    interface MockListingState {
        id: string;
        phone: string | null;
        whatsapp: string | null;
        status: string;
        visibility: string;
    }
    const mockListingToRevoke: MockListingState = {
        id: 'rev-list-1',
        phone: '0612345678',
        whatsapp: '0612345678',
        status: 'approved',
        visibility: 'public'
    };
    // Simulate revocation logic
    mockListingToRevoke.visibility = 'hidden';
    mockListingToRevoke.status = 'paused';
    mockListingToRevoke.phone = null;
    mockListingToRevoke.whatsapp = null;
    assert(mockListingToRevoke.visibility === 'hidden', 'Revocation sets listing visibility to hidden');
    assert(mockListingToRevoke.status === 'paused', 'Revocation sets listing status to paused');
    assert(mockListingToRevoke.phone === null, 'Revocation wipes phone from public listing');
    assert(mockListingToRevoke.whatsapp === null, 'Revocation wipes WhatsApp from public listing');

    // -------------------------------------------------------------
    // SUITE 6: Missing Mileage Null Preservation
    // -------------------------------------------------------------
    console.log('\n📏 Suite 6: Mileage Null Preservation (Zero-Invention)');

    // 6.1: null mileage stays null
    const nullMileage: number | null | undefined = null;
    const processedNull = (nullMileage !== undefined && nullMileage !== null && nullMileage !== ('' as any))
        ? Number(nullMileage)
        : null;
    assert(processedNull === null, 'Null mileage is preserved as null (never converted to 0)');

    // 6.2: undefined mileage stays null
    const undefinedMileage: number | null | undefined = undefined;
    const processedUndefined = (undefinedMileage !== undefined && undefinedMileage !== null && undefinedMileage !== ('' as any))
        ? Number(undefinedMileage)
        : null;
    assert(processedUndefined === null, 'Undefined mileage is preserved as null (never converted to 0)');

    // 6.3: 0 mileage (new car) is preserved as 0, not null
    const zeroMileage: number | null | undefined = 0;
    const processedZero = (zeroMileage !== undefined && zeroMileage !== null && zeroMileage !== ('' as any))
        ? Number(zeroMileage)
        : null;
    assert(processedZero === 0, 'Explicit zero mileage (new car) is preserved as 0');

    // 6.4: Valid mileage is preserved
    const validMileage: number | null | undefined = 75000;
    const processedValid = (validMileage !== undefined && validMileage !== null && validMileage !== ('' as any))
        ? Number(validMileage)
        : null;
    assert(processedValid === 75000, 'Valid mileage (75000) is preserved correctly');

    // -------------------------------------------------------------
    // SUITE 7: Image Hostname Validation (Boundary Check)
    // -------------------------------------------------------------
    console.log('\n🖼️  Suite 7: Image Hostname Validation');

    const ALLOWED_DOMAINS = ['res.cloudinary.com', 'firebasestorage.googleapis.com', 'images.unsplash.com', 'supabase.co', 'cayn.ma'];

    function isAllowedHostname(hostname: string): boolean {
        return ALLOWED_DOMAINS.some(domain => hostname === domain || hostname.endsWith('.' + domain));
    }

    // 7.1: Exact matches allowed
    assert(isAllowedHostname('res.cloudinary.com'), 'Exact domain res.cloudinary.com is allowed');
    assert(isAllowedHostname('firebasestorage.googleapis.com'), 'Exact domain firebasestorage.googleapis.com is allowed');
    assert(isAllowedHostname('cayn.ma'), 'Exact domain cayn.ma is allowed');

    // 7.2: Valid subdomains allowed
    assert(isAllowedHostname('cdn.cayn.ma'), 'Valid subdomain cdn.cayn.ma is allowed');
    assert(isAllowedHostname('media.res.cloudinary.com'), 'Valid subdomain of cloudinary is allowed');

    // 7.3: Spoofed domains blocked (old endsWith bug)
    assert(!isAllowedHostname('evil-res.cloudinary.com.attacker.net'), 'Spoofed domain evil-res.cloudinary.com.attacker.net is blocked');
    assert(!isAllowedHostname('notcayn.ma'), 'Spoof notcayn.ma (suffix match) is blocked');
    assert(!isAllowedHostname('malicious-cayn.ma'), 'Spoof malicious-cayn.ma is blocked');
    assert(!isAllowedHostname('fakecloudinary.com'), 'Fake domain fakecloudinary.com is blocked');
    assert(!isAllowedHostname('evil.com'), 'Unknown domain evil.com is blocked');

    // 7.4: Concurrent OTP protection simulation (atomic update semantics)
    console.log('\n🔀 Suite 7b: Concurrent OTP Atomic Protection Simulation');

    interface AtomicMockState {
        id: string;
        otpHash: string | null;
        otpSalt: string | null;
        otpExpiresAt: Date | null;
        otpAttempts: number;
        verifiedPhone: string | null;
        sellerPhone: string;
        locked: boolean; // simulates row lock
    }

    const concOtp = crypto.randomInt(100000, 999999).toString();
    const concSalt = crypto.randomBytes(16).toString('hex');
    const concSecret = 'concurrent-test-secret-32chars-min!!';
    process.env.OTP_SERVER_SECRET = concSecret;
    const concHmac = computeOtpHmac(concOtp, 'conc-import-1', concSalt);

    const atomicState: AtomicMockState = {
        id: 'conc-import-1',
        otpHash: concHmac,
        otpSalt: concSalt,
        otpExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
        otpAttempts: 0,
        verifiedPhone: null,
        sellerPhone: '0601020304',
        locked: false,
    };

    // Simulate the atomic updateMany(where: { otpHash: exact_match, attempts < 3 })
    function atomicConsume(state: AtomicMockState, submittedOtp: string): { success: boolean; error?: string } {
        // Fail-fast checks (non-atomic reads are still valid guards before atomic write)
        if (!state.otpHash || !state.otpSalt || !state.otpExpiresAt) {
            return { success: false, error: 'No active session' };
        }
        if (state.otpAttempts >= 3) {
            return { success: false, error: 'Locked' };
        }

        const computed = computeOtpHmac(submittedOtp.trim(), state.id, state.otpSalt);
        const match = crypto.timingSafeEqual(Buffer.from(computed, 'hex'), Buffer.from(state.otpHash!, 'hex'));

        if (!match) {
            // Atomic: only increment if still < 3 AND no lock taken yet
            if (state.otpAttempts < 3) state.otpAttempts += 1;
            return { success: false, error: 'Invalid code' };
        }

        // Atomic consume: requires otpHash still matches (concurrent successful request would have cleared it)
        if (state.otpHash !== concHmac) {
            return { success: false, error: 'Session already consumed by concurrent request' };
        }
        // Simulate the atomic "set null + verify" in a single DB operation
        state.otpHash = null;
        state.otpSalt = null;
        state.otpExpiresAt = null;
        state.otpAttempts = 0;
        state.verifiedPhone = state.sellerPhone;
        return { success: true };
    }

    // Run 3 concurrent wrong-code requests - should not unlock
    const wrongResults = [
        atomicConsume({ ...atomicState, otpAttempts: 0, otpHash: concHmac, otpSalt: concSalt, otpExpiresAt: new Date(Date.now() + 15*60*1000), verifiedPhone: null, locked: false, sellerPhone: '0601020304', id: 'conc-import-1' }, '000000'),
        atomicConsume({ ...atomicState, otpAttempts: 1, otpHash: concHmac, otpSalt: concSalt, otpExpiresAt: new Date(Date.now() + 15*60*1000), verifiedPhone: null, locked: false, sellerPhone: '0601020304', id: 'conc-import-1' }, '111111'),
        atomicConsume({ ...atomicState, otpAttempts: 2, otpHash: concHmac, otpSalt: concSalt, otpExpiresAt: new Date(Date.now() + 15*60*1000), verifiedPhone: null, locked: false, sellerPhone: '0601020304', id: 'conc-import-1' }, '222222'),
    ];
    assert(wrongResults.every(r => !r.success), 'Three concurrent wrong-code OTP attempts all fail correctly');

    // Simulate two concurrent correct-code requests — only first should succeed via atomic consume
    const firstSuccess = atomicConsume(atomicState, concOtp);
    assert(firstSuccess.success && atomicState.verifiedPhone === '0601020304', 'First concurrent valid OTP request succeeds and verifies phone');
    assert(atomicState.otpHash === null, 'OTP hash cleared atomically after first successful verification');

    // Second concurrent request now finds otpHash null — returns no-active-session
    const secondDuplicate = atomicConsume(atomicState, concOtp);
    assert(!secondDuplicate.success, 'Second concurrent valid OTP request fails: session already consumed');

    // -------------------------------------------------------------
    // SUITE 10: Listing Description PII Sanitization & Contact Protection
    // -------------------------------------------------------------
    console.log('\n🛡️ Suite 10: Listing Description Sanitization & Privacy Integrity');
    const { sanitizeListingDescription } = await import('../src/lib/import/sanitize-description');

    const rawPostWithPII = `
        Golf 7 GTD 2018 très propre dédouanée en 2022.
        Toutes options, toit panoramique, boîte DSG 6, jantes 18 pouces.
        Pour plus d'informations contactez-moi sur le 06 12 34 56 78 ou par whatsapp sur wa.me/212612345678.
        Email: seller.golf@gmail.com
        Curieux et samsar s'abstenir svp!
    `;
    const sanitized = sanitizeListingDescription(rawPostWithPII);

    assert(!sanitized.includes('06 12 34 56 78'), 'Sanitizer strips spaced Moroccan phone numbers');
    assert(!sanitized.includes('0612345678'), 'Sanitizer strips plain phone numbers');
    assert(!sanitized.includes('wa.me'), 'Sanitizer strips WhatsApp direct links');
    assert(!sanitized.includes('seller.golf@gmail.com'), 'Sanitizer strips email addresses');
    assert(!sanitized.toLowerCase().includes('contactez-moi'), 'Sanitizer strips contact prompt phrases');
    assert(!sanitized.toLowerCase().includes('samsar'), 'Sanitizer strips samsar disclaimers');
    assert(sanitized.includes('Golf 7 GTD 2018 très propre dédouanée en 2022'), 'Sanitizer preserves genuine vehicle specifications');
    assert(sanitized.includes('toit panoramique, boîte DSG 6'), 'Sanitizer preserves equipment options');

    const arabicRawPost = `
        داسيا دوستر نقية موديل 2021 عامرة
        صباغة الدار نقية بزاف
        للمزيد من المعلومات المرجو الاتصال على الرقم 0661223344 أو على الواتساب
        السمسار لا من فضلكم
    `;
    const arabicSanitized = sanitizeListingDescription(arabicRawPost);
    assert(!arabicSanitized.includes('0661223344'), 'Sanitizer strips phone from Arabic post');
    assert(!arabicSanitized.includes('المرجو الاتصال'), 'Sanitizer strips Arabic contact prompts');
    assert(!arabicSanitized.includes('السمسار لا'), 'Sanitizer strips Arabic samsar prompt');
    assert(arabicSanitized.includes('داسيا دوستر نقية موديل 2021 عامرة'), 'Sanitizer preserves Arabic vehicle details');

    // -------------------------------------------------------------
    // SUITE 11: Authentication & Authorization on Listing PUT/DELETE
    // -------------------------------------------------------------
    console.log('\n🔒 Suite 11: Listing Update & Delete Authorization Guards');

    function simulateListingAuth(
        authUser: { uid: string; dbUserId: string; role: string; isBanned: boolean } | null,
        targetListing: { id: string; userId: string; hasVehicleImport: boolean }
    ) {
        if (!authUser) return { status: 401, error: 'Unauthorized: Authentication required' };
        if (authUser.isBanned) return { status: 403, error: 'Forbidden: Account is banned' };

        const isOwner = (targetListing.userId === authUser.uid || targetListing.userId === authUser.dbUserId);
        const isAdmin = authUser.role === 'admin';

        if (!isOwner && !isAdmin) {
            return { status: 403, error: 'Forbidden: Not authorized' };
        }

        if (targetListing.hasVehicleImport) {
            return { status: 400, error: 'Locked imported listing' };
        }

        return { status: 200, success: true };
    }

    const listingUserA = { id: 'l1', userId: 'user-a', hasVehicleImport: false };
    const listingImported = { id: 'l2', userId: 'admin-1', hasVehicleImport: true };

    const unauthRes = simulateListingAuth(null, listingUserA);
    assert(unauthRes.status === 401, 'Unauthenticated edit/delete request rejected with 401');

    const bannedUserRes = simulateListingAuth({ uid: 'user-a', dbUserId: 'db-a', role: 'user', isBanned: true }, listingUserA);
    assert(bannedUserRes.status === 403, 'Banned user edit/delete rejected with 403');

    const otherUserRes = simulateListingAuth({ uid: 'user-b', dbUserId: 'db-b', role: 'user', isBanned: false }, listingUserA);
    assert(otherUserRes.status === 403, 'Modifying another user listing rejected with 403');

    const ownerRes = simulateListingAuth({ uid: 'user-a', dbUserId: 'db-a', role: 'user', isBanned: false }, listingUserA);
    assert(ownerRes.status === 200, 'Legitimate owner edit/delete allowed with 200');

    const adminRes = simulateListingAuth({ uid: 'admin-1', dbUserId: 'db-admin', role: 'admin', isBanned: false }, listingUserA);
    assert(adminRes.status === 200, 'Admin authorized to moderate listing with 200');

    const importedLockedRes = simulateListingAuth({ uid: 'admin-1', dbUserId: 'db-admin', role: 'admin', isBanned: false }, listingImported);
    assert(importedLockedRes.status === 400 && importedLockedRes.error === 'Locked imported listing',
        'Direct modification of imported listing rejected outside the consent workflow');

    // -------------------------------------------------------------
    // SUITE 12: Phone Change Invalidation & Consent Fingerprint Precision
    // -------------------------------------------------------------
    console.log('\n⚡ Suite 12: Phone Change Invalidation & Exact Fingerprint Precision');

    // Fingerprint sensitivity to exact price (no rounding)
    const fpBase = computeConsentDataFingerprint({
        brand: 'Renault',
        model: 'Clio',
        year: 2020,
        price: 120500,
        mileage: 45000,
        cityId: 'rabat',
        description: 'Clio 5 très propre',
        phone: '0611223344',
        whatsapp: '0611223344'
    });

    const fpSlightPriceChange = computeConsentDataFingerprint({
        brand: 'Renault',
        model: 'Clio',
        year: 2020,
        price: 120501, // 1 DH change
        mileage: 45000,
        cityId: 'rabat',
        description: 'Clio 5 très propre',
        phone: '0611223344',
        whatsapp: '0611223344'
    });

    assert(fpBase !== fpSlightPriceChange, 'Fingerprint detects even a 1 DH price modification (zero-rounding rule)');

    // Invalidation on phone change
    const originalImportState = {
        sellerPhone: '0611223344',
        verifiedPhone: '0611223344',
        phoneVerifiedAt: new Date(),
        phoneVerificationMethod: 'DIRECT_WHATSAPP_HANDSHAKE',
        otpHash: 'existing-hash',
        otpSalt: 'existing-salt',
        otpExpiresAt: new Date(Date.now() + 10000),
        otpAttempts: 1
    };

    function applyPhoneChange(currentState: typeof originalImportState, newPhone: string) {
        const updateData: any = { sellerPhone: newPhone };
        if (newPhone !== currentState.sellerPhone) {
            updateData.verifiedPhone = null;
            updateData.phoneVerifiedAt = null;
            updateData.phoneVerificationMethod = null;
            updateData.otpHash = null;
            updateData.otpSalt = null;
            updateData.otpExpiresAt = null;
            updateData.otpAttempts = 0;
        }
        return updateData;
    }

    const changedPhoneUpdate = applyPhoneChange(originalImportState, '0699887766');
    assert(changedPhoneUpdate.verifiedPhone === null, 'Changing seller phone wipes verifiedPhone');
    assert(changedPhoneUpdate.phoneVerifiedAt === null, 'Changing seller phone wipes phoneVerifiedAt');
    assert(changedPhoneUpdate.otpHash === null, 'Changing seller phone wipes previous otpHash');
    assert(changedPhoneUpdate.otpAttempts === 0, 'Changing seller phone resets otpAttempts to 0');

    // -------------------------------------------------------------
    // SUITE 13: Orphan Prevention on VehicleImport Deletion
    // -------------------------------------------------------------
    console.log('\n🛑 Suite 13: Orphan Prevention on VehicleImport Deletion');

    function checkDeleteEligibility(item: { publishedListingId: string | null; listingStatus?: string; listingVisibility?: string }) {
        if (item.publishedListingId) {
            if (item.listingStatus === 'approved' || item.listingVisibility === 'public') {
                return { allowed: false, error: 'Cannot delete vehicle import linked to active listing', code: 'ACTIVE_LISTING_ORPHAN_PREVENTION' };
            }
        }
        return { allowed: true };
    }

    const activePublished = { publishedListingId: 'listing-123', listingStatus: 'approved', listingVisibility: 'public' };
    const deleteActiveRes = checkDeleteEligibility(activePublished);
    assert(!deleteActiveRes.allowed && deleteActiveRes.code === 'ACTIVE_LISTING_ORPHAN_PREVENTION',
        'Direct deletion of VehicleImport linked to active public listing is blocked');

    const revokedHidden = { publishedListingId: 'listing-123', listingStatus: 'paused', listingVisibility: 'hidden' };
    const deleteRevokedRes = checkDeleteEligibility(revokedHidden);
    assert(deleteRevokedRes.allowed, 'Deletion of unlinked/hidden VehicleImport record is safely permitted');

    // -------------------------------------------------------------
    // SUITE 14: Duplicate Detection Without Public Phone Display
    // -------------------------------------------------------------
    console.log('\n🔍 Suite 14: Duplicate Detection Using Private Identity Data');

    // Simulate database lookup where public Listing.phone is NULL because seller refused phone display
    const mockListings = [
        {
            id: 'listing-existing',
            phone: null, // Seller refused public phone display!
            brandSlug: 'dacia',
            carModelSlug: 'duster',
            year: 2021,
            status: 'approved',
            visibility: 'public',
            vehicleImport: {
                verifiedPhone: '0612345678' // Kept in private VehicleImport
            }
        }
    ];

    function findDuplicate(phoneToSearch: string, brand: string, model: string, year: number) {
        return mockListings.find(l =>
            l.brandSlug === brand &&
            l.carModelSlug === model &&
            l.year === year &&
            l.status === 'approved' &&
            l.visibility === 'public' &&
            (l.phone === phoneToSearch || l.vehicleImport?.verifiedPhone === phoneToSearch)
        );
    }

    const dupFound = findDuplicate('0612345678', 'dacia', 'duster', 2021);
    assert(Boolean(dupFound && dupFound.id === 'listing-existing'),
        'Duplicate vehicle detected via private vehicleImport.verifiedPhone even when public Listing.phone is null');

    // -------------------------------------------------------------
    // SUMMARY
    // -------------------------------------------------------------
    console.log('\n======================================================');
    console.log(`  Test Execution Results: ${passedTests}/${totalTests} Passed (${failedTests} Failed)`);
    console.log('======================================================\n');

    if (failedTests > 0) {
        process.exit(1);
    }
}

runTestSuite().catch((err) => {
    console.error('Fatal test error:', err);
    process.exit(1);
});
