/**
 * test-seo-growth-phase4a1.ts
 *
 * Dedicated test suite for Phase 4A.1: Contextual Internal Linking
 *
 * Covers:
 *  1. Budget Range Mapping (getBudgetRangeForPrice)
 *     - Boundary values (49999, 50000, 99999, 100000, 199999, 200000)
 *     - Missing, zero, invalid, negative, NaN prices
 *     - Localized short labels (AR & FR)
 *  2. Brand-City Qualification (getBrandCityQualification)
 *     - Threshold tests: 0, 1, 2, exactly 3, >3 listings
 *     - Catalog validation & alias resolution (e.g. Salé -> sale)
 *     - Invalid/missing brands and cities
 *  3. ListingDetail UI & Component Verification
 *     - Contextual link rendering conditions
 *     - Conditional hiding when 0 links qualify
 *     - Canonical destination paths
 *     - SimilarListings untouched preservation
 */

import assert from 'assert';
import fs from 'fs';
import path from 'path';

import {
    getBudgetRangeForPrice,
    getBudgetShortLabel,
    VALID_BUDGET_RANGES,
} from '../src/lib/seo/budget-seo';

import {
    getBrandCityQualification,
    BRAND_CITY_INDEX_MIN_LISTINGS,
    isBrandCityIndexable,
} from '../src/lib/brand-city-seo';

let passed = 0;
let failed = 0;

function it(desc: string, fn: () => void) {
    try {
        fn();
        console.log(`  ✅ PASS: ${desc}`);
        passed++;
    } catch (err: any) {
        console.error(`  ❌ FAIL: ${desc}`);
        console.error(`     ${err.message}`);
        failed++;
    }
}

async function itAsync(desc: string, fn: () => Promise<void>) {
    try {
        await fn();
        console.log(`  ✅ PASS: ${desc}`);
        passed++;
    } catch (err: any) {
        console.error(`  ❌ FAIL: ${desc}`);
        console.error(`     ${err.message}`);
        failed++;
    }
}

async function runTests() {
    console.log('=============================================================');
    console.log('🧪 SEO GROWTH PHASE 4A.1 — CONTEXTUAL INTERNAL LINKING SUITE');
    console.log('=============================================================\n');

    // -------------------------------------------------------------------------
    // 1. Budget Mapping Tests
    // -------------------------------------------------------------------------
    console.log('--- 1. Budget Range Mapping (getBudgetRangeForPrice) ---');

    it('Price 0 returns null', () => {
        assert.strictEqual(getBudgetRangeForPrice(0), null);
    });

    it('Missing price (undefined) returns null', () => {
        assert.strictEqual(getBudgetRangeForPrice(undefined), null);
    });

    it('Missing price (null) returns null', () => {
        assert.strictEqual(getBudgetRangeForPrice(null), null);
    });

    it('Invalid price (NaN) returns null', () => {
        assert.strictEqual(getBudgetRangeForPrice(NaN), null);
    });

    it('Negative price (-500) returns null', () => {
        assert.strictEqual(getBudgetRangeForPrice(-500), null);
    });

    it('Non-number string price returns null', () => {
        assert.strictEqual(getBudgetRangeForPrice('50000' as any), null);
    });

    it('Boundary: 49,999 DH maps to under-50000', () => {
        assert.strictEqual(getBudgetRangeForPrice(49999), 'under-50000');
    });

    it('Boundary: 1 DH maps to under-50000', () => {
        assert.strictEqual(getBudgetRangeForPrice(1), 'under-50000');
    });

    it('Boundary: 50,000 DH maps to 50000-100000', () => {
        assert.strictEqual(getBudgetRangeForPrice(50000), '50000-100000');
    });

    it('Boundary: 99,999 DH maps to 50000-100000', () => {
        assert.strictEqual(getBudgetRangeForPrice(99999), '50000-100000');
    });

    it('Boundary: 100,000 DH maps to 100000-200000', () => {
        assert.strictEqual(getBudgetRangeForPrice(100000), '100000-200000');
    });

    it('Boundary: 199,999 DH maps to 100000-200000', () => {
        assert.strictEqual(getBudgetRangeForPrice(199999), '100000-200000');
    });

    it('Boundary: 200,000 DH maps to over-200000', () => {
        assert.strictEqual(getBudgetRangeForPrice(200000), 'over-200000');
    });

    it('High value: 450,000 DH maps to over-200000', () => {
        assert.strictEqual(getBudgetRangeForPrice(450000), 'over-200000');
    });

    it('All mapped values belong to VALID_BUDGET_RANGES', () => {
        const testPrices = [10000, 50000, 75000, 100000, 150000, 200000, 500000];
        testPrices.forEach(p => {
            const range = getBudgetRangeForPrice(p);
            assert.ok(range && (VALID_BUDGET_RANGES as readonly string[]).includes(range));
        });
    });

    it('getBudgetShortLabel returns correct localized labels for Arabic', () => {
        assert.strictEqual(getBudgetShortLabel('under-50000', 'ar'), 'أقل من 50,000 درهم');
        assert.strictEqual(getBudgetShortLabel('50000-100000', 'ar'), 'بين 50,000 و 100,000 درهم');
        assert.strictEqual(getBudgetShortLabel('100000-200000', 'ar'), 'بين 100,000 و 200,000 درهم');
        assert.strictEqual(getBudgetShortLabel('over-200000', 'ar'), 'أكثر من 200,000 درهم');
    });

    it('getBudgetShortLabel returns correct localized labels for French', () => {
        assert.strictEqual(getBudgetShortLabel('under-50000', 'fr'), 'Moins de 50 000 DH');
        assert.strictEqual(getBudgetShortLabel('50000-100000', 'fr'), 'Entre 50k et 100k DH');
        assert.strictEqual(getBudgetShortLabel('100000-200000', 'fr'), 'Entre 100k et 200k DH');
        assert.strictEqual(getBudgetShortLabel('over-200000', 'fr'), 'Plus de 200 000 DH');
    });

    // -------------------------------------------------------------------------
    // 2. Brand-City Qualification Tests
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Brand-City Qualification (getBrandCityQualification) ---');

    it('Threshold constant is exactly 3', () => {
        assert.strictEqual(BRAND_CITY_INDEX_MIN_LISTINGS, 3);
    });

    it('Centralized policy invariant: 0, 1, 2 not indexable; >=3 indexable', () => {
        assert.strictEqual(isBrandCityIndexable(0), false);
        assert.strictEqual(isBrandCityIndexable(1), false);
        assert.strictEqual(isBrandCityIndexable(2), false);
        assert.strictEqual(isBrandCityIndexable(3), true);
        assert.strictEqual(isBrandCityIndexable(10), true);
    });

    await itAsync('Missing brand returns null', async () => {
        const res = await getBrandCityQualification(null, 'casablanca');
        assert.strictEqual(res, null);
    });

    await itAsync('Missing city returns null', async () => {
        const res = await getBrandCityQualification('dacia', null);
        assert.strictEqual(res, null);
    });

    await itAsync('Invalid brand slug returns null', async () => {
        const res = await getBrandCityQualification('nonexistent-brand-xyz', 'casablanca');
        assert.strictEqual(res, null);
    });

    await itAsync('Invalid city slug returns null', async () => {
        const res = await getBrandCityQualification('dacia', 'nonexistent-city-xyz');
        assert.strictEqual(res, null);
    });

    await itAsync('0 listings -> isQualified is false', async () => {
        const mockDb = {
            listing: {
                count: async () => 0,
            },
        };
        const res = await getBrandCityQualification('dacia', 'casablanca', mockDb);
        assert.ok(res);
        assert.strictEqual(res.isQualified, false);
        assert.strictEqual(res.count, 0);
    });

    await itAsync('1 listing -> isQualified is false', async () => {
        const mockDb = {
            listing: {
                count: async () => 1,
            },
        };
        const res = await getBrandCityQualification('dacia', 'casablanca', mockDb);
        assert.ok(res);
        assert.strictEqual(res.isQualified, false);
        assert.strictEqual(res.count, 1);
    });

    await itAsync('2 listings -> isQualified is false', async () => {
        const mockDb = {
            listing: {
                count: async () => 2,
            },
        };
        const res = await getBrandCityQualification('dacia', 'casablanca', mockDb);
        assert.ok(res);
        assert.strictEqual(res.isQualified, false);
        assert.strictEqual(res.count, 2);
    });

    await itAsync('Exactly 3 listings -> isQualified is true', async () => {
        const mockDb = {
            listing: {
                count: async () => 3,
            },
        };
        const res = await getBrandCityQualification('dacia', 'casablanca', mockDb);
        assert.ok(res);
        assert.strictEqual(res.isQualified, true);
        assert.strictEqual(res.count, 3);
        assert.strictEqual(res.canonicalBrandSlug, 'dacia');
        assert.strictEqual(res.canonicalCitySlug, 'casablanca');
    });

    await itAsync('More than 3 listings (15) -> isQualified is true', async () => {
        const mockDb = {
            listing: {
                count: async () => 15,
            },
        };
        const res = await getBrandCityQualification('dacia', 'casablanca', mockDb);
        assert.ok(res);
        assert.strictEqual(res.isQualified, true);
        assert.strictEqual(res.count, 15);
    });

    await itAsync('Resolves accented city aliases (e.g. Salé -> sale)', async () => {
        const mockDb = {
            listing: {
                count: async () => 4,
            },
        };
        const res = await getBrandCityQualification('dacia', 'salé', mockDb);
        assert.ok(res);
        assert.strictEqual(res.isQualified, true);
        assert.strictEqual(res.canonicalCitySlug, 'sale');
    });

    // -------------------------------------------------------------------------
    // 3. Component & UI Integration Checks
    // -------------------------------------------------------------------------
    console.log('\n--- 3. ListingDetail UI & Component Verification ---');

    const listingDetailPath = path.resolve(__dirname, '../src/components/listings/ListingDetail.tsx');
    const listingDetailCode = fs.readFileSync(listingDetailPath, 'utf8');

    it('ListingDetail imports getBrandCityQualification from brand-city-seo', () => {
        assert.ok(listingDetailCode.includes("import { getBrandCityQualification } from '@/lib/brand-city-seo';"));
    });

    it('ListingDetail imports budget helpers from budget-seo', () => {
        assert.ok(listingDetailCode.includes("import { getBudgetRangeForPrice, getBudgetShortLabel } from '@/lib/seo/budget-seo';"));
    });

    it('ListingDetail calls getBrandCityQualification with brandSlug and citySlug', () => {
        assert.ok(listingDetailCode.includes('await getBrandCityQualification(brandSlug, citySlug)'));
    });

    it('ListingDetail calls getBudgetRangeForPrice with listing price', () => {
        assert.ok(listingDetailCode.includes('getBudgetRangeForPrice(l.price)'));
    });

    it('ListingDetail defines hasContextualLinks gate', () => {
        assert.ok(listingDetailCode.includes('const hasContextualLinks = Boolean('));
    });

    it('Contextual block is placed immediately before SimilarListings section', () => {
        const contextualIdx = listingDetailCode.indexOf('{hasContextualLinks && (');
        const similarIdx = listingDetailCode.indexOf('<div id="similar-section">');
        assert.ok(contextualIdx > 0, 'Contextual block not found');
        assert.ok(similarIdx > 0, 'SimilarListings section not found');
        assert.ok(contextualIdx < similarIdx, 'Contextual block must be placed before SimilarListings');
    });

    it('Brand-City link points to canonical /cars/brand/[brand]/city/[city]', () => {
        assert.ok(listingDetailCode.includes('/cars/brand/${brandCityQualification.canonicalBrandSlug}/city/${brandCityQualification.canonicalCitySlug}'));
    });

    it('Budget link points to canonical /cars/budget/[range]', () => {
        assert.ok(listingDetailCode.includes('/cars/budget/${budgetRange}'));
    });

    it('Contextual links use Link from @/navigation to preserve locale', () => {
        assert.ok(listingDetailCode.includes("import { Link } from '@/navigation';"));
    });

    it('SimilarListings component is preserved and untouched', () => {
        assert.ok(listingDetailCode.includes('<SimilarListings currentListing={l} locale={locale} />'));
    });

    // -------------------------------------------------------------------------
    // Summary
    // -------------------------------------------------------------------------
    console.log('\n=============================================================');
    console.log(`📊 RESULTS: ${passed} / ${passed + failed} tests passed`);
    console.log('=============================================================');

    if (failed > 0) {
        process.exit(1);
    } else {
        console.log('\n✅ ALL PHASE 4A.1 TESTS PASSED SUCCESSFULLY!\n');
    }
}

runTests().catch(err => {
    console.error('Fatal test error:', err);
    process.exit(1);
});
