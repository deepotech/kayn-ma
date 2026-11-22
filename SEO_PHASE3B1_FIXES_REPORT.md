# Cayn.ma — Phase 3B.1 Targeted City SEO Fixes Report

**Date:** November 2026  
**Status:** ✅ COMPLETED & FULLY VERIFIED  
**Scope:** Strict P0-only targeted fixes (T1: Khénifra city alias redirect audit & T2: SeoContent city links)

---

## 1. Canonical Khénifra Slug Confirmation

- **Catalog Entry:** Line 40 of `src/constants/cities.ts`
  ```typescript
  { slug: 'khanifra', name: { ar: 'خنيفرة', fr: 'Khénifra' } },
  ```
- **Confirmed Canonical ASCII Slug:** `khanifra` (with an `a`, not an `e`).
- **Audit Finding:** The Phase 3B audit document noted a potential bug where `'khénifra'` mapped to `'khenifra'` (which would return 404). Verification of `src/constants/cities.ts` confirmed that the mapping was already correctly configured:
  ```typescript
  'khénifra': 'khanifra',
  ```
- **NFD Normalization Safety:** Stripping diacritics via standard NFD Unicode normalization on `"khénifra"` yields `"khenifra"`. Because `"khenifra"` does **not** exist in the canonical `CITIES` catalog, step 2 of `getCanonicalCitySlug` safely skips it. The explicit dictionary lookup (step 1) takes precedence, ensuring 100% correct resolution to canonical `'khanifra'`.

---

## 2. Full City Alias Audit & Destination Verification

All 11 entries in `CITY_SLUG_ALIASES` (`src/constants/cities.ts`) were audited against the authoritative 45-city catalog (`CITIES`):

| Source Alias | Destination Slug | In `CITIES` Catalog? | Redirect HTTP Code | Locale Preserved? | Loop Risk |
|---|---|:---:|:---:|:---:|:---:|
| `salé` | `sale` | ✅ Yes | 308 | ✅ Yes (`/ar/`, `/fr/`) | None |
| `fès` | `fes` | ✅ Yes | 308 | ✅ Yes (`/ar/`, `/fr/`) | None |
| `tétouan` | `tetouan` | ✅ Yes | 308 | ✅ Yes (`/ar/`, `/fr/`) | None |
| `kénitra` | `kenitra` | ✅ Yes | 308 | ✅ Yes (`/ar/`, `/fr/`) | None |
| `béni-mellal` | `beni-mellal` | ✅ Yes | 308 | ✅ Yes (`/ar/`, `/fr/`) | None |
| `meknès` | `meknes` | ✅ Yes | 308 | ✅ Yes (`/ar/`, `/fr/`) | None |
| `témara` | `temara` | ✅ Yes | 308 | ✅ Yes (`/ar/`, `/fr/`) | None |
| `khémisset` | `khemisset` | ✅ Yes | 308 | ✅ Yes (`/ar/`, `/fr/`) | None |
| `khénifra` | `khanifra` | ✅ Yes | 308 | ✅ Yes (`/ar/`, `/fr/`) | None |
| `al-hoceïma` | `al-hoceima` | ✅ Yes | 308 | ✅ Yes (`/ar/`, `/fr/`) | None |
| `laâyoune` | `laayoune` | ✅ Yes | 308 | ✅ Yes (`/ar/`, `/fr/`) | None |

### Key Guarantees Verified:
1. **Zero 404 Targets:** Every mapped destination exists in the canonical catalog.
2. **Zero Redirect Loops:** No canonical city slug is an alias key (`CITY_SLUG_ALIASES[canonicalSlug] === undefined`).
3. **No Redundant Redirects:** Valid canonical slugs return `null` from `getCanonicalCitySlug()`.
4. **URL Encoding & Case Resilience:** Decodes percent-encoded URIs (e.g., `%c3%a9`) and normalizes case before matching.
5. **Idempotent:** Successive calls on canonical targets return `null`.

---

## 3. Files Modified

| File | Change Status | Description |
|---|---|---|
| `src/components/seo/SeoContent.tsx` | **Modified** | Replaced dead `<span>` city tags with valid `<Link>` elements with locale-prefixed canonical routes; removed invalid client hook `useTranslations` from server component. |
| `scripts/test-seo-growth-phase3b1.ts` | **Created** | Comprehensive automated test suite with 193 assertions verifying T1 alias integrity, canonical safety, and T2 link resolution. |
| `src/constants/cities.ts` | **Unchanged** | Verified intact; `'khénifra': 'khanifra'` was already correctly mapped to the canonical slug. |

---

## 4. `SeoContent.tsx` Audit & Behavior Transformation

### Discovery
- `SeoContent.tsx` is an orphaned SEO helper component currently not imported by any page route.
- It contained an invalid client-hook import (`useTranslations` from `'next-intl'`) in what is intended to be a server component, along with mock clickable `<span>` elements without `href` attributes.

### Before
```tsx
// Removed invalid import
// import { useTranslations } from 'next-intl';
...
{['Casablanca', 'Rabat', 'Marrakech', 'Tanger'].map((city) => (
  <span
    key={city}
    className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-white border border-gray-200 text-gray-700 hover:border-emerald-500 hover:text-emerald-600 transition-colors cursor-pointer"
  >
    {city}
  </span>
))}
```

### After
```tsx
import Link from 'next/link';
...
{([
  { name: 'Casablanca', slug: 'casablanca' },
  { name: 'Rabat', slug: 'rabat' },
  { name: 'Marrakech', slug: 'marrakech' },
  { name: 'Tanger', slug: 'tanger' },
] as const).map(({ name, slug }) => (
  <Link
    key={slug}
    href={`/${locale}/cars/city/${slug}`}
    className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-white border border-gray-200 text-gray-700 hover:border-emerald-500 hover:text-emerald-600 transition-colors"
  >
    {name}
  </Link>
))}
```

### Preservation Decisions:
- **Body-Type Elements (`SUV`, `Sedan`, `Citadine`, `Luxe`):** Retained as `<span>` labels because body types do not map to city routes and filter URLs were not requested in this scope.
- **Top 4 Cities:** Points exclusively to reliably indexable major Moroccan automotive hubs (`casablanca`, `rabat`, `marrakech`, `tanger`).

---

## 5. Verification & Test Results

All test suites and TypeScript checks executed cleanly:

| Suite | Scope | Result | Status |
|---|---|:---:|:---:|
| `npx tsc --noEmit` | Project-wide TypeScript Compilation | 0 errors | ✅ PASS |
| `scripts/test-seo-growth-phase3b1.ts` | Phase 3B.1 T1 & T2 Assertions | **193 / 193** | ✅ PASS |
| `scripts/test-seo-growth-phase3a.ts` | Phase 3A P0 City SEO Regressions | **94 / 94** | ✅ PASS |
| `scripts/test-seo-p0-targeted-corrections.ts` | P0 SEO Core Regressions | **86 / 86** | ✅ PASS |
| `scripts/test-seo-growth-phase1.ts` | Phase 1 Sitemap, Budget, Hreflang | **70 / 70** | ✅ PASS |
| `src/tests/model-landing.test.ts` | Phase 2A Model Landing Pages | **69 / 69** | ✅ PASS |

**Total Tests Passed:** **512 / 512** across all suites.

---

## 6. Protection of Previous Phases

- **Phase 3A P0 Fixes:** 100% preserved. Verified by 94/94 passing tests in `scripts/test-seo-growth-phase3a.ts`. Homepage qualification, footer eligibility, and 308 redirect middleware remain intact.
- **Phase 2A Model Landing Pages:** 100% preserved. Verified by 69/69 passing tests in `src/tests/model-landing.test.ts`. `src/lib/model-seo.ts` and model catalog qualification remain completely untouched.
- **Scope Discipline:** No database schema alterations, no premature `city-seo.ts` refactoring, and no inventory threshold changes were made.
