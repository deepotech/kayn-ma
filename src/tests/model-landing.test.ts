/**
 * model-landing.test.ts
 *
 * Standalone Node.js test suite for model landing page pure-logic functions.
 * Run with: npx ts-node --project tsconfig.json -e "require('./src/tests/model-landing.test.ts')"
 * OR compile with tsc first and run with node.
 *
 * Tests actual function behavior, not source-file text search.
 * Does NOT require a database connection.
 */

import * as assert from 'assert';

// ── Import the module under test ──────────────────────────────────────────────
// We use path aliasing via ts-node's moduleNameMapper equivalent.
// If running ts-node without path alias support, run from project root with
// tsconfig-paths registered: ts-node -r tsconfig-paths/register src/tests/...
import {
    validateModelPage,
    getModelPageMeta,
    getModelRobots,
    isModelPageSitemapEligible,
    isModelInventoryQualified,
    filterQualifyingBrandModels,
    getRelatedModels,
    SUPPORTED_MODEL_SLUGS,
    getBrandFromCatalog,
    getModelFromCatalog,
    INDEX_MIN_LISTINGS,
    MODEL_PAGE_CITIES,
} from '../lib/model-seo';

// ─────────────────────────────────────────────────────────────────────────────
let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
    try {
        fn();
        console.log(`  ✓ ${name}`);
        passed++;
    } catch (err: any) {
        console.error(`  ✗ ${name}`);
        console.error(`    ${err.message}`);
        failed++;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Catalog lookups
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[1] Catalog lookups');

test('getBrandFromCatalog returns dacia', () => {
    const b = getBrandFromCatalog('dacia');
    assert.ok(b, 'Expected dacia brand');
    assert.strictEqual(b!.slug, 'dacia');
});

test('getBrandFromCatalog is case-insensitive', () => {
    const b = getBrandFromCatalog('DACIA');
    assert.ok(b, 'Expected dacia brand (uppercase)');
});

test('getBrandFromCatalog returns null for unknown brand', () => {
    assert.strictEqual(getBrandFromCatalog('unknown-xyz'), null);
});

test('getModelFromCatalog returns dacia/logan', () => {
    const m = getModelFromCatalog('dacia', 'logan');
    assert.ok(m, 'Expected logan model');
    assert.strictEqual(m!.slug, 'logan');
});

test('getModelFromCatalog returns null for unknown model', () => {
    assert.strictEqual(getModelFromCatalog('dacia', 'nonexistent-model'), null);
});

test('getModelFromCatalog returns null for wrong brand', () => {
    assert.strictEqual(getModelFromCatalog('renault', 'logan'), null);
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. validateModelPage – valid combinations
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[2] validateModelPage – valid whitelist combos');

const validCombos: Array<[string, string]> = [
    ['dacia', 'logan'],
    ['dacia', 'sandero'],
    ['dacia', 'duster'],
    ['renault', 'clio'],
    ['renault', 'megane'],
    ['peugeot', '208'],
    ['volkswagen', 'golf'],
    ['volkswagen', 'polo'],
];

validCombos.forEach(([brand, model]) => {
    test(`validateModelPage accepts ${brand}/${model}`, () => {
        const result = validateModelPage(brand, model);
        assert.ok(result, `Expected non-null for ${brand}/${model}`);
        assert.strictEqual(result!.brand.slug, brand);
        assert.strictEqual(result!.model.slug, model);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. validateModelPage – invalid combinations → must return null (real 404 path)
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[3] validateModelPage – invalid combos → null');

test('validateModelPage rejects unknown brand', () => {
    assert.strictEqual(validateModelPage('fakebrand', 'logan'), null);
});

test('validateModelPage rejects known brand + unknown model', () => {
    assert.strictEqual(validateModelPage('dacia', 'nonexistent'), null);
});

test('validateModelPage rejects valid brand+model NOT in whitelist', () => {
    // dacia/dokker exists in catalog but NOT in SUPPORTED_MODEL_SLUGS
    assert.strictEqual(validateModelPage('dacia', 'dokker'), null);
});

test('validateModelPage rejects valid brand+model from wrong brand whitelist', () => {
    // golf is in volkswagen whitelist, not dacia
    assert.strictEqual(validateModelPage('dacia', 'golf'), null);
});

test('validateModelPage rejects arbitrary model slug injection', () => {
    assert.strictEqual(validateModelPage('dacia', '../../admin'), null);
});

test('validateModelPage is case-insensitive on input', () => {
    const result = validateModelPage('DACIA', 'LOGAN');
    assert.ok(result, 'Should accept uppercase brand+model');
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Indexing policy (inventory thresholds)
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[4] Indexing policy');

test(`INDEX_MIN_LISTINGS is ${INDEX_MIN_LISTINGS}`, () => {
    assert.strictEqual(INDEX_MIN_LISTINGS, 5);
});

test('getModelRobots(0) → noindex, follow', () => {
    const r = getModelRobots(0);
    assert.deepStrictEqual(r, { index: false, follow: true });
});

test('getModelRobots(1) → noindex, follow', () => {
    const r = getModelRobots(1);
    assert.deepStrictEqual(r, { index: false, follow: true });
});

test('getModelRobots(2) → noindex, follow', () => {
    assert.deepStrictEqual(getModelRobots(2), { index: false, follow: true });
});

test('getModelRobots(4) → noindex, follow', () => {
    assert.deepStrictEqual(getModelRobots(4), { index: false, follow: true });
});

test('getModelRobots(5) → undefined (default index,follow)', () => {
    assert.strictEqual(getModelRobots(5), undefined);
});

test('getModelRobots(100) → undefined (default index,follow)', () => {
    assert.strictEqual(getModelRobots(100), undefined);
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Sitemap eligibility
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[5] Sitemap eligibility');

test('isModelPageSitemapEligible(0) → false (zero inventory excluded from sitemap)', () => {
    assert.strictEqual(isModelPageSitemapEligible(0), false);
});

test('isModelPageSitemapEligible(1) → false', () => {
    assert.strictEqual(isModelPageSitemapEligible(1), false);
});

test('isModelPageSitemapEligible(4) → false', () => {
    assert.strictEqual(isModelPageSitemapEligible(4), false);
});

test('isModelPageSitemapEligible(5) → true', () => {
    assert.strictEqual(isModelPageSitemapEligible(5), true);
});

test('isModelPageSitemapEligible(50) → true', () => {
    assert.strictEqual(isModelPageSitemapEligible(50), true);
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Metadata generation
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[6] Metadata generation');

test('getModelPageMeta returns null for invalid combo', () => {
    assert.strictEqual(getModelPageMeta('fakebrand', 'fakemodel', 'ar'), null);
});

test('getModelPageMeta returns null for non-whitelisted combo', () => {
    assert.strictEqual(getModelPageMeta('dacia', 'dokker', 'ar'), null);
});

test('Arabic metadata for dacia/logan contains brand+model names', () => {
    const meta = getModelPageMeta('dacia', 'logan', 'ar');
    assert.ok(meta, 'Expected meta');
    assert.ok(meta!.title.includes('داسيا'), 'Title should contain Arabic brand name داسيا');
    assert.ok(meta!.title.includes('لوغان'), 'Title should contain Arabic model name لوغان');
    assert.ok(meta!.description.includes('داسيا'), 'Description should contain brand name');
});

test('French metadata for dacia/logan contains brand+model names', () => {
    const meta = getModelPageMeta('dacia', 'logan', 'fr');
    assert.ok(meta, 'Expected meta');
    assert.ok(meta!.title.includes('Dacia'), 'Title should contain French brand name');
    assert.ok(meta!.title.includes('Logan'), 'Title should contain French model name');
    assert.ok(meta!.title.includes('Maroc'), 'Title should mention Maroc');
});

test('Arabic metadata title is different from French metadata title', () => {
    const ar = getModelPageMeta('renault', 'clio', 'ar');
    const fr = getModelPageMeta('renault', 'clio', 'fr');
    assert.ok(ar && fr);
    assert.notStrictEqual(ar!.title, fr!.title);
});

test('Canonical URL is correctly formed', () => {
    const meta = getModelPageMeta('volkswagen', 'golf', 'ar');
    assert.ok(meta);
    assert.ok(meta!.canonicalUrl.includes('/ar/cars/brand/volkswagen/golf'));
    assert.ok(meta!.canonicalUrl.startsWith('https://'));
});

test('hreflang ar-MA points to /ar/ path', () => {
    const meta = getModelPageMeta('peugeot', '208', 'fr');
    assert.ok(meta);
    assert.ok(meta!.alternates['ar-MA'].includes('/ar/cars/brand/peugeot/208'));
});

test('hreflang fr-MA points to /fr/ path', () => {
    const meta = getModelPageMeta('peugeot', '208', 'ar');
    assert.ok(meta);
    assert.ok(meta!.alternates['fr-MA'].includes('/fr/cars/brand/peugeot/208'));
});

test('x-default points to /ar/ path', () => {
    const meta = getModelPageMeta('dacia', 'sandero', 'fr');
    assert.ok(meta);
    assert.ok(meta!.alternates['x-default'].includes('/ar/'));
});

test('hreflang reciprocity: ar alternates contain both ar-MA and fr-MA', () => {
    const meta = getModelPageMeta('dacia', 'duster', 'ar');
    assert.ok(meta);
    assert.ok('ar-MA' in meta!.alternates);
    assert.ok('fr-MA' in meta!.alternates);
    assert.ok('x-default' in meta!.alternates);
});

test('Metadata is unique per model: dacia/logan != dacia/sandero', () => {
    const a = getModelPageMeta('dacia', 'logan', 'ar');
    const b = getModelPageMeta('dacia', 'sandero', 'ar');
    assert.ok(a && b);
    assert.notStrictEqual(a!.title, b!.title);
    assert.notStrictEqual(a!.description, b!.description);
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Related models
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[7] Related models');

test('getRelatedModels for dacia/logan excludes logan itself', () => {
    const related = getRelatedModels('dacia', 'logan');
    const slugs = related.map(m => m.slug);
    assert.ok(!slugs.includes('logan'), 'Should not include current model');
});

test('getRelatedModels for dacia/logan includes sandero and duster', () => {
    const related = getRelatedModels('dacia', 'logan');
    const slugs = related.map(m => m.slug);
    assert.ok(slugs.includes('sandero'), 'Should include sandero');
    assert.ok(slugs.includes('duster'), 'Should include duster');
});

test('getRelatedModels only returns whitelist models (not full catalog)', () => {
    const related = getRelatedModels('dacia', 'logan');
    const slugs = related.map(m => m.slug);
    // dokker is in the dacia catalog but NOT in the whitelist
    assert.ok(!slugs.includes('dokker'), 'Should not include non-whitelisted models');
});

test('getRelatedModels returns empty for single-model brand in whitelist', () => {
    // peugeot only has 208 in the whitelist
    const related = getRelatedModels('peugeot', '208');
    assert.strictEqual(related.length, 0);
});

test('getRelatedModels returns empty for unknown brand', () => {
    const related = getRelatedModels('nonexistent', 'model');
    assert.strictEqual(related.length, 0);
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. Internal linking qualification (SUPPORTED_MODEL_SLUGS & Inventory Thresholds)
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[8] Internal linking qualification');

test('SUPPORTED_MODEL_SLUGS contains all 8 initial models', () => {
    const all = Object.values(SUPPORTED_MODEL_SLUGS).flat();
    const expected = ['logan', 'sandero', 'duster', 'clio', 'megane', '208', 'golf', 'polo'];
    for (const slug of expected) {
        assert.ok(all.includes(slug), `Expected ${slug} in SUPPORTED_MODEL_SLUGS`);
    }
});

test('SUPPORTED_MODEL_SLUGS does not contain non-whitelisted models', () => {
    const all = Object.values(SUPPORTED_MODEL_SLUGS).flat();
    // These are in carCatalog but not in the whitelist
    assert.ok(!all.includes('dokker'), 'dokker should not be in whitelist');
    assert.ok(!all.includes('kangoo'), 'kangoo should not be in whitelist');
    assert.ok(!all.includes('passat'), 'passat should not be in whitelist');
});

test('isModelInventoryQualified(0) returns false', () => {
    assert.strictEqual(isModelInventoryQualified(0), false);
});

test('isModelInventoryQualified(1..4) returns false (1 to 4 listings)', () => {
    assert.strictEqual(isModelInventoryQualified(1), false);
    assert.strictEqual(isModelInventoryQualified(2), false);
    assert.strictEqual(isModelInventoryQualified(3), false);
    assert.strictEqual(isModelInventoryQualified(4), false);
});

test('isModelInventoryQualified(5) returns true (exactly 5 listings)', () => {
    assert.strictEqual(isModelInventoryQualified(5), true);
});

test('isModelInventoryQualified(>5) returns true (more than 5 listings)', () => {
    assert.strictEqual(isModelInventoryQualified(6), true);
    assert.strictEqual(isModelInventoryQualified(25), true);
});

test('filterQualifyingBrandModels returns empty array when brand has 0 listings for all models', () => {
    const emptyCounts = new Map<string, number>();
    const result = filterQualifyingBrandModels('dacia', emptyCounts);
    assert.strictEqual(result.length, 0, 'No models should qualify with 0 listings');
});

test('filterQualifyingBrandModels excludes models with 1-4 listings', () => {
    const counts = new Map([
        ['logan', 4],
        ['sandero', 2],
        ['duster', 1],
    ]);
    const result = filterQualifyingBrandModels('dacia', counts);
    assert.strictEqual(result.length, 0, 'Models with <5 listings must not qualify');
});

test('filterQualifyingBrandModels includes models with exactly 5 listings', () => {
    const counts = new Map([
        ['logan', 5],
        ['sandero', 4],
        ['duster', 0],
    ]);
    const result = filterQualifyingBrandModels('dacia', counts);
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].slug, 'logan');
});

test('filterQualifyingBrandModels includes models with >5 listings', () => {
    const counts = new Map([
        ['clio', 12],
        ['megane', 3],
    ]);
    const result = filterQualifyingBrandModels('renault', counts);
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].slug, 'clio');
});

test('filterQualifyingBrandModels excludes non-whitelisted catalog models even if count >= 5', () => {
    // dokker is in Dacia catalog with 50 listings, but not in SUPPORTED_MODEL_SLUGS
    const counts = new Map([
        ['dokker', 50],
        ['logan', 7],
    ]);
    const result = filterQualifyingBrandModels('dacia', counts);
    const slugs = result.map(m => m.slug);
    assert.ok(!slugs.includes('dokker'), 'Non-whitelisted model must never be returned');
    assert.ok(slugs.includes('logan'), 'Whitelisted model with >= 5 must be returned');
});

test('filterQualifyingBrandModels returns empty array for non-whitelisted brand', () => {
    const counts = new Map([['yaris', 20]]);
    const result = filterQualifyingBrandModels('toyota', counts);
    assert.strictEqual(result.length, 0, 'Non-whitelisted brand must return empty array');
});

test('filterQualifyingBrandModels ensures only qualifying models appear in internal links', () => {
    // Volkswagen: Golf has 8 (qualifies), Polo has 5 (qualifies)
    const counts = new Map([
        ['golf', 8],
        ['polo', 5],
    ]);
    const result = filterQualifyingBrandModels('volkswagen', counts);
    assert.strictEqual(result.length, 2);
    const slugs = result.map(m => m.slug);
    assert.deepStrictEqual(slugs, ['golf', 'polo']);
});

test('Simulating unapproved/non-public filtering: only approved public listings reach the count', () => {
    // Simulate database query filter: status=approved, visibility=public
    const mockDbListings = [
        { model: '208', status: 'approved', visibility: 'public' },
        { model: '208', status: 'approved', visibility: 'public' },
        { model: '208', status: 'approved', visibility: 'public' },
        { model: '208', status: 'approved', visibility: 'public' },
        { model: '208', status: 'pending_review', visibility: 'public' }, // unapproved
        { model: '208', status: 'rejected', visibility: 'public' },       // rejected
        { model: '208', status: 'approved', visibility: 'hidden' },       // private
    ];

    // Filter according to business rule
    const qualifiedListings = mockDbListings.filter(
        l => l.status === 'approved' && l.visibility === 'public'
    );
    assert.strictEqual(qualifiedListings.length, 4, 'Only 4 listings qualify');

    const counts = new Map([['208', qualifiedListings.length]]);
    const result = filterQualifyingBrandModels('peugeot', counts);
    assert.strictEqual(
        result.length,
        0,
        'With only 4 approved public listings, 208 must NOT qualify for internal links'
    );
});

test('Brand with no qualifying models returns empty array (ensuring section not displayed)', () => {
    // When qualifyingModels.length === 0, the brand page JSX condition evaluates false:
    // {qualifyingModels.length > 0 && <section>...}
    const counts = new Map<string, number>();
    const result = filterQualifyingBrandModels('peugeot', counts);
    assert.strictEqual(result.length, 0);
    const shouldRenderSection = result.length > 0;
    assert.strictEqual(shouldRenderSection, false, 'Browse by model section must not render');
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. City links
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[9] City links');

test('MODEL_PAGE_CITIES is a non-empty array', () => {
    assert.ok(Array.isArray(MODEL_PAGE_CITIES));
    assert.ok(MODEL_PAGE_CITIES.length > 0);
});

test('MODEL_PAGE_CITIES contains casablanca', () => {
    assert.ok(MODEL_PAGE_CITIES.includes('casablanca'));
});

// ─────────────────────────────────────────────────────────────────────────────
// 10. URL structure regression — no conflicts with existing routes
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[10] URL structure');

test('Model page URL structure: /[locale]/cars/brand/[brand]/[model]', () => {
    // Validate the canonical URL pattern
    const meta = getModelPageMeta('dacia', 'logan', 'ar');
    assert.ok(meta);
    const url = meta!.canonicalUrl;
    // Should match /ar/cars/brand/dacia/logan — not conflict with /city/[city]
    assert.ok(url.match(/\/ar\/cars\/brand\/dacia\/logan$/));
    // Must NOT be confused with brand-city route
    assert.ok(!url.includes('/city/'));
});

test('Model URLs use lowercase slugs from carCatalog', () => {
    const meta = getModelPageMeta('volkswagen', 'golf', 'fr');
    assert.ok(meta);
    assert.ok(meta!.canonicalUrl.includes('/volkswagen/golf'));
    // Ensure no uppercase leaked
    assert.strictEqual(meta!.canonicalUrl, meta!.canonicalUrl.toLowerCase());
});

// ─────────────────────────────────────────────────────────────────────────────
// 11. Regression: existing SEO routes are unmodified
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n[11] Regression: existing SEO behavior preserved');

test('Brand page data lookup still works (getBrandFromCatalog)', () => {
    const b = getBrandFromCatalog('renault');
    assert.ok(b);
    assert.strictEqual(b!.fr, 'Renault');
    assert.ok(b!.ar.length > 0);
});

test('Non-whitelisted brand returns null from getModelPageMeta', () => {
    // toyota is a valid catalog brand, but not in Phase 2A whitelist at all
    assert.strictEqual(getModelPageMeta('toyota', 'yaris', 'ar'), null);
});

// ─────────────────────────────────────────────────────────────────────────────
// Summary
// ─────────────────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(60)}`);
console.log(`Results: ${passed} passed, ${failed} failed`);
if (failed > 0) {
    console.error('\n✗ SOME TESTS FAILED');
    process.exit(1);
} else {
    console.log('\n✓ ALL TESTS PASSED');
    process.exit(0);
}
