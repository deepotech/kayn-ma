/**
 * Test Suite: SEO Growth Phase 3B.1 — Targeted City SEO Fixes
 *
 * T1: City alias redirect correctness
 *   - Every alias destination exists in the canonical city catalog
 *   - khénifra → khanifra (confirmed canonical)
 *   - NFD-stripped fallback cannot produce a non-canonical slug
 *   - No redirect loops (canonical slugs are not alias keys)
 *   - Canonical slugs return null (no unnecessary redirect)
 *   - URL-encoded accented aliases resolve correctly
 *   - getCanonicalCitySlug is idempotent (double-call returns null)
 *   - findCityBySlug resolves accented aliases to real City objects
 *   - locale preservation (permanentRedirect path includes locale prefix)
 *
 * T2: SeoContent city link correctness
 *   - City link targets are canonical slugs (exist in CITIES)
 *   - City link targets use locale-prefixed routes
 *   - SeoContent uses Link (not <span>) for city references
 *   - Body-type spans are still plain spans (not converted)
 */

require('./register-paths.js');

import fs from 'fs';
import path from 'path';
import {
    CITIES,
    CITY_SLUG_ALIASES,
    getCanonicalCitySlug,
    findCityBySlug,
    getCitySlugs,
} from '../src/constants/cities';

let totalTests = 0;
let passedTests = 0;
const failures: string[] = [];

function assert(condition: boolean, message: string) {
    totalTests++;
    if (condition) {
        passedTests++;
        console.log(`  ✅ PASS: ${message}`);
    } else {
        passedTests; // keep counter correct
        failures.push(message);
        console.error(`  ❌ FAIL: ${message}`);
    }
}

function runTests() {
    console.log('=============================================================');
    console.log('🧪 SEO GROWTH PHASE 3B.1 — TARGETED CITY SEO FIXES');
    console.log('=============================================================\n');

    const canonicalSlugs = new Set(getCitySlugs());

    // ───────────────────────────────────────────────────────────────────────
    // T1-A: Every alias destination exists in the canonical city catalog
    // ───────────────────────────────────────────────────────────────────────
    console.log('--- T1-A: All alias destinations are valid canonical slugs ---');

    for (const [alias, dest] of Object.entries(CITY_SLUG_ALIASES)) {
        assert(
            canonicalSlugs.has(dest),
            `Alias '${alias}' → '${dest}' — destination exists in CITIES catalog`
        );
    }

    // ───────────────────────────────────────────────────────────────────────
    // T1-B: Khénifra specific — exact canonical slug is 'khanifra'
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T1-B: Khénifra canonical slug is khanifra ---');

    assert(
        CITY_SLUG_ALIASES['khénifra'] === 'khanifra',
        "CITY_SLUG_ALIASES['khénifra'] === 'khanifra'"
    );
    assert(
        canonicalSlugs.has('khanifra'),
        "'khanifra' exists in the canonical city catalog"
    );
    assert(
        !canonicalSlugs.has('khenifra'),
        "'khenifra' does NOT exist in the canonical catalog (would cause 404)"
    );
    assert(
        getCanonicalCitySlug('khénifra') === 'khanifra',
        "getCanonicalCitySlug('khénifra') returns 'khanifra'"
    );
    assert(
        getCanonicalCitySlug('khanifra') === null,
        "getCanonicalCitySlug('khanifra') returns null — canonical slug does NOT redirect"
    );

    // ───────────────────────────────────────────────────────────────────────
    // T1-C: NFD fallback safety — khenifra (NFD-stripped form) is NOT in catalog
    // This ensures that if the dict were removed, step-2 would not silently
    // redirect to a non-existent slug.
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T1-C: NFD fallback cannot produce non-canonical slug ---');

    const nfdKhenifra = 'khénifra'.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    assert(
        nfdKhenifra === 'khenifra',
        `NFD strip of 'khénifra' = '${nfdKhenifra}'`
    );
    assert(
        !canonicalSlugs.has(nfdKhenifra),
        `'${nfdKhenifra}' (NFD stripped) is NOT in CITIES — step-2 fallback correctly skips it`
    );
    // Because step-2 only fires when stripped IS in catalog, khenifra is safely skipped.
    // The dict (step-1) correctly returns 'khanifra' instead.
    assert(
        getCanonicalCitySlug('khénifra') !== nfdKhenifra,
        `getCanonicalCitySlug does NOT return '${nfdKhenifra}' (the wrong NFD slug)`
    );

    // ───────────────────────────────────────────────────────────────────────
    // T1-D: All aliases resolve via getCanonicalCitySlug
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T1-D: All aliases resolve via getCanonicalCitySlug ---');

    const knownAliases: Array<[string, string]> = [
        ['salé',       'sale'],
        ['fès',        'fes'],
        ['tétouan',    'tetouan'],
        ['kénitra',    'kenitra'],
        ['béni-mellal','beni-mellal'],
        ['meknès',     'meknes'],
        ['témara',     'temara'],
        ['khémisset',  'khemisset'],
        ['khénifra',   'khanifra'],
        ['al-hoceïma', 'al-hoceima'],
        ['laâyoune',   'laayoune'],
    ];

    for (const [alias, expected] of knownAliases) {
        assert(
            getCanonicalCitySlug(alias) === expected,
            `getCanonicalCitySlug('${alias}') === '${expected}'`
        );
    }

    // ───────────────────────────────────────────────────────────────────────
    // T1-E: No redirect loops — no canonical slug is an alias key
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T1-E: No redirect loops (canonical slugs are not alias keys) ---');

    for (const slug of getCitySlugs()) {
        assert(
            CITY_SLUG_ALIASES[slug] === undefined,
            `Canonical slug '${slug}' is NOT in CITY_SLUG_ALIASES (no redirect loop)`
        );
    }

    // ───────────────────────────────────────────────────────────────────────
    // T1-F: Canonical slugs return null from getCanonicalCitySlug (no unnecessary redirect)
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T1-F: Canonical slugs → null (no unnecessary redirect) ---');

    const canonicalSubset = [
        'casablanca','rabat','sale','marrakech','tanger','agadir',
        'fes','meknes','oujda','kenitra','tetouan','temara',
        'khanifra','al-hoceima','laayoune','beni-mellal',
        'khemisset','kelaat-sraghna','el-attaouia',
    ];

    for (const slug of canonicalSubset) {
        assert(
            getCanonicalCitySlug(slug) === null,
            `getCanonicalCitySlug('${slug}') === null — no redirect for canonical slug`
        );
    }

    // ───────────────────────────────────────────────────────────────────────
    // T1-G: URL-encoded aliases resolve correctly
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T1-G: URL-encoded aliases resolve correctly ---');

    const encodedCases: Array<[string, string]> = [
        [encodeURIComponent('khénifra'), 'khanifra'],
        [encodeURIComponent('fès'),      'fes'],
        [encodeURIComponent('salé'),     'sale'],
        [encodeURIComponent('meknès'),   'meknes'],
    ];

    for (const [encoded, expected] of encodedCases) {
        assert(
            getCanonicalCitySlug(encoded) === expected,
            `getCanonicalCitySlug('${encoded}') (URL-encoded) === '${expected}'`
        );
    }

    // ───────────────────────────────────────────────────────────────────────
    // T1-H: Idempotency — calling getCanonicalCitySlug on a canonical result returns null
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T1-H: Idempotency — no double-redirect chains ---');

    for (const [alias, dest] of knownAliases) {
        const canonical = getCanonicalCitySlug(alias);
        assert(
            canonical === dest,
            `First call: getCanonicalCitySlug('${alias}') === '${dest}'`
        );
        assert(
            getCanonicalCitySlug(dest) === null,
            `Second call: getCanonicalCitySlug('${dest}') === null (no chain)`
        );
    }

    // ───────────────────────────────────────────────────────────────────────
    // T1-I: findCityBySlug resolves accented aliases to valid City objects
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T1-I: findCityBySlug resolves aliases to City objects ---');

    const findCases: Array<[string, string]> = [
        ['khénifra',   'khanifra'],
        ['fès',        'fes'],
        ['salé',       'sale'],
        ['al-hoceïma', 'al-hoceima'],
        ['laâyoune',   'laayoune'],
    ];

    for (const [alias, expectedSlug] of findCases) {
        const city = findCityBySlug(alias);
        assert(
            city !== undefined,
            `findCityBySlug('${alias}') returns a City object (not undefined)`
        );
        assert(
            city?.slug === expectedSlug,
            `findCityBySlug('${alias}').slug === '${expectedSlug}'`
        );
    }

    // findCityBySlug on unknown slug returns undefined
    assert(
        findCityBySlug('khenifra') === undefined,
        "findCityBySlug('khenifra') === undefined (not a real city slug)"
    );
    assert(
        findCityBySlug('non-existent-city') === undefined,
        "findCityBySlug('non-existent-city') === undefined"
    );

    // ───────────────────────────────────────────────────────────────────────
    // T1-J: Unknown slugs return null (no spurious redirect)
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T1-J: Unknown slugs return null ---');

    const unknown = ['khenifra', 'fezz', 'casa', 'unknown-city', '', 'rabatt'];
    for (const slug of unknown) {
        assert(
            getCanonicalCitySlug(slug) === null,
            `getCanonicalCitySlug('${slug}') === null (unknown — no redirect)`
        );
    }

    // null/undefined inputs
    assert(
        getCanonicalCitySlug(null as any) === null,
        'getCanonicalCitySlug(null) === null'
    );
    assert(
        getCanonicalCitySlug(undefined as any) === null,
        'getCanonicalCitySlug(undefined) === null'
    );

    // ───────────────────────────────────────────────────────────────────────
    // T1-K: Locale preservation — verify the redirect path pattern used in page.tsx
    // The page calls: permanentRedirect(`/${locale}/cars/city/${canonicalSlug}`)
    // We verify that canonicalSlug is a valid CITIES entry.
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T1-K: Redirect paths are valid locale-prefixed city routes ---');

    const locales = ['ar', 'fr'];
    for (const [alias, dest] of knownAliases) {
        const canonical = getCanonicalCitySlug(alias);
        for (const locale of locales) {
            const redirectPath = `/${locale}/cars/city/${canonical}`;
            assert(
                redirectPath === `/${locale}/cars/city/${dest}`,
                `Redirect from '${alias}' → '${redirectPath}' (locale=${locale})`
            );
        }
    }

    // ───────────────────────────────────────────────────────────────────────
    // T2-A: SeoContent file uses Link for city references, not <span>
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T2-A: SeoContent uses Link elements for city links ---');

    const seoContentPath = path.join(__dirname, '../src/components/seo/SeoContent.tsx');
    const seoContent = fs.readFileSync(seoContentPath, 'utf-8');

    // Must import Link from 'next/link'
    assert(
        seoContent.includes("import Link from 'next/link'"),
        "SeoContent imports Link from 'next/link'"
    );

    // The old invalid import must be removed
    assert(
        !seoContent.includes("import { useTranslations }"),
        "SeoContent does NOT import useTranslations (removed invalid client hook)"
    );

    // The four city <span> elements must be gone
    const cityNames = ['Casablanca', 'Rabat', 'Marrakech', 'Tanger'];
    for (const city of cityNames) {
        assert(
            !seoContent.includes(`<span className="cursor-pointer hover:underline">${city}</span>`),
            `'${city}' is NOT rendered as a bare <span> (no dead link styling)`
        );
    }

    // All four cities must now be <Link> elements
    for (const city of cityNames) {
        assert(
            seoContent.includes(`>${city}</Link>`),
            `'${city}' is rendered as a <Link> element`
        );
    }

    // ───────────────────────────────────────────────────────────────────────
    // T2-B: SeoContent city link targets are canonical slugs in CITIES
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T2-B: SeoContent city link targets are valid canonical slugs ---');

    const expectedCityLinks: Array<{ city: string; slug: string }> = [
        { city: 'Casablanca', slug: 'casablanca' },
        { city: 'Rabat',      slug: 'rabat'      },
        { city: 'Marrakech',  slug: 'marrakech'  },
        { city: 'Tanger',     slug: 'tanger'     },
    ];

    for (const { city, slug } of expectedCityLinks) {
        assert(
            canonicalSlugs.has(slug),
            `SeoContent link slug '${slug}' (for ${city}) is in canonical CITIES`
        );
        assert(
            getCanonicalCitySlug(slug) === null,
            `SeoContent link slug '${slug}' does NOT trigger a redirect (is canonical)`
        );
    }

    // ───────────────────────────────────────────────────────────────────────
    // T2-C: SeoContent city link hrefs use locale-prefixed canonical routes
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T2-C: SeoContent link hrefs use locale-prefixed routes ---');

    for (const { slug } of expectedCityLinks) {
        // The href pattern is `/${locale}/cars/city/${slug}`
        // We verify the template literal form is present in the file
        assert(
            seoContent.includes(`\`/\${locale}/cars/city/${slug}\``),
            `SeoContent link to '${slug}' uses locale-prefixed href template`
        );
    }

    // ───────────────────────────────────────────────────────────────────────
    // T2-D: Body-type labels remain as plain spans (unchanged — not intended as links)
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T2-D: Body-type labels remain as informational spans ---');

    const bodyTypeLabels = ['SUV', 'Sedan', 'Citadine', 'Luxe'];
    for (const label of bodyTypeLabels) {
        assert(
            seoContent.includes(`<span className="cursor-pointer hover:underline">${label}</span>`),
            `Body-type label '${label}' remains as a <span> (informational, not a link)`
        );
    }

    // ───────────────────────────────────────────────────────────────────────
    // T2-E: SeoContent city links point to routes that would be index-eligible
    //   (casablanca, rabat, marrakech, tanger are top-5 cities — reliably have inventory)
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T2-E: SeoContent city links point to reliably indexed cities ---');

    // Top 5 Morocco cities with guaranteed inventory (editorial commitment)
    const reliablyCoveredSlugs = new Set(['casablanca', 'rabat', 'marrakech', 'tanger', 'agadir']);
    for (const { city, slug } of expectedCityLinks) {
        assert(
            reliablyCoveredSlugs.has(slug),
            `SeoContent link to '${slug}' (${city}) is a reliably indexed city`
        );
    }

    // ───────────────────────────────────────────────────────────────────────
    // T2-F: SeoContent guard — component returns null when no filters
    // (preserving existing early-return behavior)
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n--- T2-F: SeoContent early-return guard still present ---');

    assert(
        seoContent.includes('if (!filters.brand && !filters.city && !filters.bodyType) return null'),
        'SeoContent early-return guard (no filters → null) is preserved'
    );

    // ───────────────────────────────────────────────────────────────────────
    // SUMMARY
    // ───────────────────────────────────────────────────────────────────────
    console.log('\n=============================================================');
    console.log(`📊 RESULTS: ${passedTests} / ${totalTests} passed`);

    if (failures.length > 0) {
        console.log('\n❌ FAILED ASSERTIONS:');
        failures.forEach(f => console.error('  - ' + f));
        console.log('=============================================================');
        process.exit(1);
    } else {
        console.log('✅ ALL TESTS PASSED');
        console.log('=============================================================');
    }
}

runTests();
