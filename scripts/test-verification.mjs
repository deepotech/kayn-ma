// Static security & data integrity verification
// Run with: node scripts/test-verification.mjs
// No Next.js runtime needed.

import fs from 'fs';
import path from 'path';

const src = (relPath) => fs.readFileSync(path.join('src', relPath), 'utf-8');

let passed = 0, failed = 0;

function assert(condition, testName, evidence) {
    if (condition) {
        console.log(`  [PASS] ${testName}`);
        passed++;
    } else {
        console.error(`  [FAIL] ${testName}`);
        if (evidence) console.error(`         Evidence: ${evidence}`);
        failed++;
    }
}

function contains(source, pattern) {
    return typeof pattern === 'string' ? source.includes(pattern) : pattern.test(source);
}

console.log('=== CAYN.MA SECURITY & DATA INTEGRITY VERIFICATION ===\n');

// ─────────────────────────────────────────────
// 1. AUTHENTICATION – /api/my-listings/route.ts
// ─────────────────────────────────────────────
console.log('--- 1. /api/my-listings/route.ts (GET + POST security) ---');
{
    const f = src('app/api/my-listings/route.ts');
    assert(contains(f, 'verifyAuth(request)'), 'verifyAuth called in route');
    assert(contains(f, 'status: 401'), '401 status present');
    assert(contains(f, 'status: 403'), '403 status present');
    assert(!contains(f, "userId = req"), 'Does not trust client userId from query string');
    assert(contains(f, 'authUser.uid'), 'Server-derived uid used for scoping');
    assert(contains(f, 'isBanned'), 'Ban check present');
    // POST should not let client set arbitrary userId
    assert(contains(f, 'effectiveUserId'), 'effectiveUserId pattern used (not raw body userId)');
}

// ─────────────────────────────────────────────
// 2. AUTHENTICATION – /api/my-listings/[id]/route.ts
// ─────────────────────────────────────────────
console.log('\n--- 2. /api/my-listings/[id]/route.ts (GET/PATCH/DELETE security) ---');
{
    const f = src('app/api/my-listings/[id]/route.ts');
    assert(contains(f, 'verifyAuth(request)'), 'verifyAuth called');
    assert(contains(f, 'status: 401'), '401 response present');
    assert(contains(f, 'status: 403'), '403 response for ownership violation');
    assert(contains(f, 'userId === authUser'), 'Ownership check compares stored userId to authUser');
    // Confirm stripped fields
    assert(contains(f, "delete rest.userId"), 'Strips client-supplied userId before update');
    assert(contains(f, "delete rest.id"), 'Strips client-supplied id before update');
    assert(contains(f, "delete rest.createdAt"), 'Strips client-supplied createdAt before update');
    assert(contains(f, "Record<string, unknown>"), 'updateData uses typed Record instead of any');
}

// ─────────────────────────────────────────────
// 3. AUTHENTICATION – /api/my-listings/[id]/status/route.ts
// ─────────────────────────────────────────────
console.log('\n--- 3. /api/my-listings/[id]/status/route.ts ---');
{
    const f = src('app/api/my-listings/[id]/status/route.ts');
    assert(contains(f, 'verifyAuth(request)'), 'verifyAuth called');
    assert(contains(f, 'status: 401'), '401 response present');
    assert(!contains(f, 'mongoose') && !contains(f, 'Mongoose'), 'No Mongoose usage (fully Prisma)');
    assert(contains(f, 'prisma.listing.findUnique'), 'Uses Prisma findUnique');
    assert(contains(f, 'prisma.listing.update'), 'Uses Prisma update');
    assert(contains(f, 'userId === authUser'), 'Ownership enforced');
}

// ─────────────────────────────────────────────
// 4. FAVORITES – /api/favorites/[id]/route.ts
// ─────────────────────────────────────────────
console.log('\n--- 4. /api/favorites/[id]/route.ts ---');
{
    const f = src('app/api/favorites/[id]/route.ts');
    assert(contains(f, 'verifyAuth(request)'), 'verifyAuth called');
    assert(!contains(f, 'mongoose') && !contains(f, 'Mongoose') && !contains(f, 'Favorite.'), 'No Mongoose model usage');
    assert(contains(f, 'prisma.favorite'), 'Uses Prisma favorite model');
    assert(contains(f, 'status: 401'), '401 response present');
}

// ─────────────────────────────────────────────
// 5. FAVORITES – /api/favorites/sync/route.ts
// ─────────────────────────────────────────────
console.log('\n--- 5. /api/favorites/sync/route.ts ---');
{
    const f = src('app/api/favorites/sync/route.ts');
    assert(contains(f, 'verifyAuth(request)'), 'verifyAuth called');
    assert(!contains(f, 'bulkWrite') && !contains(f, 'Favorite.'), 'No Mongoose bulkWrite');
    assert(contains(f, 'prisma.favorite.createMany') || contains(f, 'prisma.favorite.upsert'), 'Uses Prisma createMany or upsert');
    assert(contains(f, 'skipDuplicates'), 'skipDuplicates used to prevent duplicate inserts');
    assert(contains(f, 'status: 401'), '401 response present');
}

// ─────────────────────────────────────────────
// 6. FOLLOW – /api/follow/[userId]/route.ts
// ─────────────────────────────────────────────
console.log('\n--- 6. /api/follow/[userId]/route.ts ---');
{
    const f = src('app/api/follow/[userId]/route.ts');
    assert(contains(f, 'verifyAuth(request)'), 'verifyAuth called');
    assert(!contains(f, 'Follow.'), 'No Mongoose Follow model');
    assert(contains(f, 'prisma.follow'), 'Uses Prisma follow model');
    assert(contains(f, 'status: 401'), '401 response present');
}

// ─────────────────────────────────────────────
// 7. FOLLOWING – /api/following/route.ts
// ─────────────────────────────────────────────
console.log('\n--- 7. /api/following/route.ts ---');
{
    const f = src('app/api/following/route.ts');
    assert(contains(f, 'verifyAuth(request)'), 'verifyAuth called');
    assert(!contains(f, 'Follow.find'), 'No Mongoose Follow.find');
    assert(contains(f, 'prisma.follow.findMany'), 'Uses Prisma follow.findMany');
    assert(contains(f, 'status: 401'), '401 response present');
}

// ─────────────────────────────────────────────
// 8. TRUST / DATA INTEGRITY
// ─────────────────────────────────────────────
console.log('\n--- 8. Trust & Data Integrity ---');
{
    const sellerCard   = src('components/listings/SellerCard.tsx');
    const listingDetail = src('components/listings/ListingDetail.tsx');
    const listingCard  = src('components/listings/ListingCard.tsx');

    // SellerCard defaults
    assert(contains(sellerCard, 'isVerified = false'), 'SellerCard: isVerified defaults to false');
    assert(!contains(sellerCard, 'isVerified = true'), 'SellerCard: no hardcoded isVerified=true default');

    // ListingDetail passes real value (not hardcoded true)
    assert(!contains(listingDetail, 'isVerified={true}'), 'ListingDetail: does not hardcode isVerified={true}');
    assert(contains(listingDetail, 'isVerified={false}'), 'ListingDetail: explicitly passes isVerified={false}');

    // No synthetic view hashing
    assert(!contains(sellerCard, 'getHashedViews'), 'SellerCard: no getHashedViews');
    assert(!contains(listingDetail, 'getHashedViews'), 'ListingDetail: no getHashedViews');
    assert(!contains(listingCard, 'getHashedViews'), 'ListingCard: no getHashedViews');

    // Views are gated (only shown if real data exists)
    assert(contains(listingDetail, "typeof views === 'number'"), 'ListingDetail: views only shown when real (typeof guard)');
    assert(contains(listingCard, "typeof"), 'ListingCard: views gated with typeof guard');
}

// ─────────────────────────────────────────────
// 9. VALIDATION LOGIC (pure JS – no runtime needed)
// ─────────────────────────────────────────────
console.log('\n--- 9. Create-Listing Validation Logic (domain whitelist, price, year) ---');
{
    // Extract the ALLOWED_IMAGE_DOMAINS and isAllowedImageHostname logic by reading source
    const svc = src('lib/listings/create-listing-service.ts');
    assert(contains(svc, 'res.cloudinary.com'), 'Allowed domain: res.cloudinary.com present');
    assert(contains(svc, 'firebasestorage.googleapis.com'), 'Allowed domain: firebasestorage.googleapis.com present');
    assert(contains(svc, "hostname.endsWith('.' + domain)"), 'Subdomain spoofing prevention logic present');
    assert(contains(svc, "hostname === domain"), 'Exact domain match check present');

    // Check price bounds appear in route
    const myListingsRoute = src('app/api/my-listings/route.ts');
    assert(contains(myListingsRoute, '500000000') || contains(myListingsRoute, '500_000_000'), 'POST: upper price bound 500M enforced');
    assert(contains(myListingsRoute, '1950'), 'POST: lower year bound 1950 enforced');

    // Check year upper bound (currentYear + 1)
    assert(contains(myListingsRoute, 'getFullYear()'), 'POST: upper year bound is dynamic (getFullYear)');
}

// ─────────────────────────────────────────────
// 10. REMAINING MONGOOSE USAGE CHECK
// ─────────────────────────────────────────────
console.log('\n--- 10. Remaining Mongoose Runtime Usage in Active Routes ---');
{
    const routesToCheck = [
        'app/api/my-listings/route.ts',
        'app/api/my-listings/[id]/route.ts',
        'app/api/my-listings/[id]/status/route.ts',
        'app/api/favorites/[id]/route.ts',
        'app/api/favorites/sync/route.ts',
        'app/api/follow/[userId]/route.ts',
        'app/api/following/route.ts',
        'app/actions/agency-admin.ts',
    ];

    for (const relPath of routesToCheck) {
        const content = src(relPath);
        const hasMongoose = /import.*mongoose|require.*mongoose|\.find\(|\.findById\(|\.findOne\(|\.save\(|\.findOneAndUpdate\(|\.findByIdAndUpdate\(/.test(content);
        assert(!hasMongoose, `No Mongoose runtime ops in ${relPath}`);
    }
}

// ─────────────────────────────────────────────
// SUMMARY
// ─────────────────────────────────────────────
console.log(`\n${'='.repeat(55)}`);
console.log(`RESULTS: ${passed} PASSED | ${failed} FAILED`);
console.log('='.repeat(55));
if (failed > 0) process.exit(1);
