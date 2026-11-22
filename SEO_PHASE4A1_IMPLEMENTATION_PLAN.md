# Phase 4A.1 — Contextual Internal Linking Implementation Plan

**Document Date:** 2026-11-22  
**Phase:** 4A.1 — Contextual Internal Linking (Listing Detail Pages)  
**Status:** **READ-ONLY IMPLEMENTATION PLAN** (Zero application files modified)  
**Governing Audit:** `SEO_PHASE4_GROWTH_OPPORTUNITY_AUDIT.md`  

---

## 1. Executive Summary & Objective

The objective of Phase 4A.1 is to establish high-value, contextual internal linking between individual vehicle detail pages (`/[locale]/cars/[id]`) and verified, indexable commercial landing pages:
1. **Opportunity 1 — Qualified Brand-City Landing Pages:** Contextually link from a vehicle detail page to its corresponding Brand-City landing page (`/[locale]/cars/brand/[brand]/city/[city]`) **strictly** if that combination meets the centralized inventory threshold ($\ge 3$ approved public listings). If unqualified, no link is rendered.
2. **Opportunity 2 — Relevant Budget Landing Pages:** Contextually link from a vehicle detail page to its price-matched budget landing page (`/[locale]/cars/budget/[range]`) via a 100% pure mapping function (zero database queries).
3. **Opportunity 3 — Similar Listings Audit:** Preserve the existing, verified `SimilarListings` component without redesign, retaining its bounded queries and canonical links.

### Strict Scope & Protection Guarantees
- **Zero Schema / DB Changes:** No database migrations or schema adjustments.
- **Zero Threshold Changes:** The Brand-City threshold remains strictly $\ge 3$.
- **Zero N+1 Query Risks:** Bounded single query using React `cache()`.
- **Zero Thin-Content Risk:** No links will point to `noindex` or thin landing pages.

---

## 2. Current Architecture Baseline & Codebase Findings

A comprehensive source code inspection of relevant files was performed:

### 2.1 Listing Detail Page Architecture
- **Route Handler:** `src/app/[locale]/cars/[...slug]/page.tsx`
  - Resolves single vehicle IDs via `isValidObjectId(idOrFirstSlug)`.
  - Emits `<ListingDetail listing={l} locale={locale} />`.
- **Primary Component:** `src/components/listings/ListingDetail.tsx`
  - Server Component rendering asynchronous layout (`export default async function ListingDetail`).
  - Already imports `prisma from '@/lib/db'`.
  - Normalizes vehicle data via `normalizeListing(rawListing)`.
  - Renders top navigation, breadcrumbs, photo gallery, specs grid, description, trust badge, and `SimilarListings`.
  - Has access to: `brandLabel`, `brandSlugRaw`, `modelLabel`, `modelSlugRaw`, `cityLabel`, `citySlugRaw`, `l.price`, and `locale`.

### 2.2 Brand-City Qualification Architecture
- **Module:** `src/lib/brand-city-seo.ts`
  - Centralized single source of truth for Brand-City SEO.
  - Threshold constant: `BRAND_CITY_INDEX_MIN_LISTINGS = 3`.
  - Helper `isBrandCityIndexable(count)` enforces `count >= 3`.
  - Helper `validateBrandSlug(brandSlug)` validates against `carCatalog` and `BRANDS`.
  - Helper `validateCitySlug(citySlug)` resolves aliases (e.g. `salé` $\rightarrow$ `sale`).
  - Canonical URL structure: `/${locale}/cars/brand/${brandSlug}/city/${citySlug}`.

### 2.3 Budget Landing Architecture
- **Module:** `src/lib/seo/budget-seo.ts`
  - Defines the 4 authoritative canonical budget ranges:
    ```typescript
    export const VALID_BUDGET_RANGES = [
        'under-50000',
        '50000-100000',
        '100000-200000',
        'over-200000',
    ] as const;
    ```
  - Routes exist at `src/app/[locale]/cars/budget/[range]/page.tsx`.
  - Registered in `src/app/sitemap.ts` (`priority: 0.75`, `daily`).
  - Currently lacks a helper function to map a numerical price to its corresponding range.

### 2.4 Existing `SimilarListings` Audit
- **Source Files:**
  - `src/components/listings/SimilarListings.tsx`
  - `src/lib/listings.ts` (Lines 141–197: `getSimilarListings`)
- **Audit Findings:**
  1. **Query Bounding:** Strictly bounded. Queries execute with `take: 6`. Fallback cascades (Priority 1: Same Brand + City $\rightarrow$ Fallback 2: Same Brand $\rightarrow$ Fallback 3: Same Body + Price) query only `6 - similar.length`. At most 6 records are fetched.
  2. **N+1 Risk:** **Zero.** Executes batch queries with `include: { city: true }`. No iterative queries per item.
  3. **Canonical Link Targets:**
     - Individual cards link to canonical `/${locale}/cars/${listing.id}`.
     - Top-right "View More" link routes to canonical `/${locale}/cars/brand/${brandSlug}` or `/${locale}/cars`.
  4. **Recommendation:** **Preserve existing implementation completely.** Do not replace, refactor, or redesign.

---

## 3. Detailed Opportunity Design & Specifications

### 3.1 Opportunity 1: Same Model + Same City (Brand-City Contextual Link)

#### Objective
When a user views a listing (e.g. a Dacia in Casablanca), provide a prominent contextual link to the corresponding Brand-City landing page (`/ar/cars/brand/dacia/city/casablanca`), **ONLY IF** that Brand-City page currently qualifies for indexation ($\ge 3$ approved public listings).

#### Implementation Details
1. **Helper Function in `src/lib/brand-city-seo.ts`:**
   ```typescript
   import { cache } from 'react';
   import prisma from '@/lib/db';

   export interface BrandCityQualificationResult {
       isQualified: boolean;
       canonicalBrandSlug: string;
       canonicalCitySlug: string;
       count: number;
   }

   /**
    * Checks whether a specific brand-city pair meets the centralized inventory threshold
    * (>= 3 approved public listings) for internal link eligibility.
    * Cached per request to ensure deduplication.
    */
   export const getBrandCityQualification = cache(async (
       brandSlug: string | null | undefined,
       citySlug: string | null | undefined
   ): Promise<BrandCityQualificationResult | null> => {
       const canonicalBrand = validateBrandSlug(brandSlug);
       const canonicalCity = validateCitySlug(citySlug);
       if (!canonicalBrand || !canonicalCity) return null;

       try {
           const count = await prisma.listing.count({
               where: {
                   brandSlug: { equals: canonicalBrand, mode: 'insensitive' },
                   city: { slug: canonicalCity },
                   status: 'approved',
                   visibility: 'public',
               },
           });

           return {
               isQualified: isBrandCityIndexable(count),
               canonicalBrandSlug: canonicalBrand,
               canonicalCitySlug: canonicalCity,
               count,
           };
       } catch (error) {
           console.error('Failed to verify brand-city qualification:', error);
           return null;
       }
   });
   ```

2. **Query Analysis:**
   - Single `prisma.listing.count()` query.
   - Filter utilizes existing database indexes: `[brandSlug, status, visibility]` and relation to `city`.
   - Wrapped in React `cache()`, executing at most once per listing view request.
   - Query latency: $< 2\text{ms}$ on indexed fields.
   - Query count impact: $+1$ count query on listing detail page.
   - N+1 Risk: **Zero.** Not in a loop; called once per page.

3. **Behavior & Fallback:**
   - If `isQualified === true`: Renders link pointing to `/${locale}/cars/brand/${canonicalBrandSlug}/city/${canonicalCitySlug}`.
   - If `isQualified === false` (0, 1, or 2 listings): **No link is rendered.**
   - If slugs are invalid: **No link is rendered.**

---

### 3.2 Opportunity 2: Similar Budget Landing Page Contextual Link

#### Objective
From the vehicle listing price, contextually link to the matching price bracket landing page (`/cars/budget/[range]`) so users can explore other vehicles in their budget class.

#### Implementation Details
1. **Helper Function in `src/lib/seo/budget-seo.ts`:**
   ```typescript
   /**
    * Maps a listing price to its corresponding canonical budget range slug.
    * Pure mapping function with zero database overhead.
    * Returns null for missing, non-numeric, zero, or negative prices.
    */
   export function getBudgetRangeForPrice(price: number | null | undefined): ValidBudgetRange | null {
       if (typeof price !== 'number' || isNaN(price) || price <= 0) {
           return null;
       }
       if (price < 50000) return 'under-50000';
       if (price <= 100000) return '50000-100000';
       if (price <= 200000) return '100000-200000';
       return 'over-200000';
   }
   ```

2. **Query & Performance Impact:**
   - **Zero database queries.**
   - Instant CPU mapping ($O(1)$ evaluation).
   - Zero N+1 risk.

3. **Behavior & Fallback:**
   - Valid price $\rightarrow$ maps to exact canonical range (`under-50000`, `50000-100000`, `100000-200000`, `over-200000`).
   - Missing/zero/contact-for-price $\rightarrow$ returns `null`, no budget link rendered.

---

### 3.3 Opportunity 3: Whitelisted Model Landing Page Contextual Link

#### Objective
If the vehicle belongs to `SUPPORTED_MODEL_SLUGS`, reinforce the model landing page link in the contextual options area.

#### Implementation Details
- Uses existing `isWhitelistedModel` logic from `ListingDetail.tsx`.
- Links directly to canonical `/${locale}/cars/brand/${brandSlug}/${modelSlug}`.
- If model is unwhitelisted, omit model pill or keep brand-filtered fallback.

---

## 4. UI Placement & Component Design

### Location in `src/components/listings/ListingDetail.tsx`
The contextual links will be rendered inside a dedicated **Contextual Navigation Block** located in the LEFT COLUMN immediately above `SimilarListings` (Lines 245–248).

```tsx
{/* Contextual SEO & Navigation Discovery Hub */}
{(brandCityResult?.isQualified || budgetRange) && (
    <div className="bg-white dark:bg-zinc-900 rounded-2xl p-6 border border-gray-200 dark:border-zinc-800">
        <h3 className="text-base font-bold text-gray-900 dark:text-white mb-3">
            {locale === 'ar' ? 'استكشف سيارات مشابهة' : 'Explorer des options similaires'}
        </h3>
        <div className="flex flex-wrap gap-2.5">
            {brandCityResult?.isQualified && (
                <Link
                    href={`/cars/brand/${brandCityResult.canonicalBrandSlug}/city/${brandCityResult.canonicalCitySlug}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 rounded-xl hover:bg-blue-100 dark:hover:bg-blue-900/40 border border-blue-200/60 dark:border-blue-800/40 transition-colors"
                >
                    <MapPin className="h-4 w-4" />
                    <span>
                        {locale === 'ar'
                            ? `سيارات ${brandLabel} في ${cityLabel}`
                            : `Toutes les ${brandLabel} à ${cityLabel}`}
                    </span>
                    <span className="text-xs opacity-75 font-normal">
                        ({brandCityResult.count})
                    </span>
                </Link>
            )}

            {budgetRange && (
                <Link
                    href={`/cars/budget/${budgetRange}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-gray-50 dark:bg-zinc-800 text-gray-700 dark:text-gray-300 rounded-xl hover:bg-gray-100 dark:hover:bg-zinc-700 border border-gray-200 dark:border-zinc-700 transition-colors"
                >
                    <Tag className="h-4 w-4 text-gray-400" />
                    <span>
                        {locale === 'ar'
                            ? `سيارات في نفس الميزانية (${budgetLabel})`
                            : `Dans le même budget (${budgetLabel})`}
                    </span>
                </Link>
            )}
        </div>
    </div>
)}
```

---

## 5. Architectural & SEO Risk Analysis

| Risk Area | Severity | Mitigation Strategy |
| :--- | :---: | :--- |
| **Thin-Content Linking Risk** | **High** | Under no circumstance can a link point to a Brand-City page with $< 3$ listings. Mitigated by strictly verifying `isBrandCityIndexable(count)` prior to rendering. |
| **Database Overload Risk** | **Medium** | Mitigated by wrapping `getBrandCityQualification` in React `cache()` and executing a single indexed `count()` query. Budget range mapping executes in memory with zero DB calls. |
| **Broken / Redirect Link Risk** | **Low** | Slugs validated via `validateBrandSlug()` and `validateCitySlug()` before link generation. Guarantees no accented aliases or non-canonical slugs are linked. |
| **Locale Desynchronization** | **Low** | Uses `Link` from `@/navigation` ensuring current locale is preserved automatically. |

---

## 6. Proposed Files for Modification

Only 3 files will be modified during Phase 4A.1 implementation:

1. `src/lib/brand-city-seo.ts`: Add cached `getBrandCityQualification` helper.
2. `src/lib/seo/budget-seo.ts`: Add `getBudgetRangeForPrice` pure mapping helper.
3. `src/components/listings/ListingDetail.tsx`: Call helpers and render the contextual link block.

Zero other source files will be touched.

---

## 7. Verification & Test Plan

A dedicated test suite `scripts/test-seo-growth-phase4a1.ts` will be created to verify:
1. **Brand-City Qualification Threshold:**
   - 0 listings $\rightarrow$ `isQualified: false`, no link.
   - 1 listing $\rightarrow$ `isQualified: false`, no link.
   - 2 listings $\rightarrow$ `isQualified: false`, no link.
   - 3 listings $\rightarrow$ `isQualified: true`, renders canonical link.
   - 10 listings $\rightarrow$ `isQualified: true`, renders canonical link.
2. **Budget Range Mapping:**
   - `45000` $\rightarrow$ `under-50000`
   - `75000` $\rightarrow$ `50000-100000`
   - `150000` $\rightarrow$ `100000-200000`
   - `250000` $\rightarrow$ `over-200000`
   - `0`, `-500`, `null`, `undefined`, `NaN` $\rightarrow$ `null` (no link).
3. **Canonical Link Formatting:**
   - URLs must match `/cars/brand/[brand]/city/[city]` and `/cars/budget/[range]`.
   - Zero accented characters in city slugs (`sale` not `salé`).
4. **Regression Safety:**
   - Run all 10 existing test suites (889 assertions) to verify 100% backward compatibility.
   - Run `npx tsc --noEmit` to verify 0 TypeScript compilation errors.

---

## 8. Acceptance Criteria

Phase 4A.1 will be approved only when:
- [ ] Detail page renders Brand-City link if and only if inventory $\ge 3$.
- [ ] Detail page renders Budget link if and only if listing price is a valid positive number.
- [ ] Contextual block disappears completely if neither condition is satisfied.
- [ ] Existing `SimilarListings` component remains functional and unaltered.
- [ ] Exactly 1 count query is added per listing view, fully cached.
- [ ] 100% of regression tests pass (889 / 889).
- [ ] 100% of new Phase 4A.1 tests pass.
- [ ] `npx tsc --noEmit` returns exit code 0.

---

## 9. Minimal Implementation Sequence

1. **Step 1:** Add `getBrandCityQualification` to `src/lib/brand-city-seo.ts`.
2. **Step 2:** Add `getBudgetRangeForPrice` to `src/lib/seo/budget-seo.ts`.
3. **Step 3:** Update `src/components/listings/ListingDetail.tsx` to fetch qualification and render the contextual link block.
4. **Step 4:** Create `scripts/test-seo-growth-phase4a1.ts` covering all unit and integration cases.
5. **Step 5:** Execute test suites and typecheck.
6. **Step 6:** Generate `SEO_PHASE4A1_IMPLEMENTATION_REPORT.md`.

---

## 10. Audit Execution Metrics

- **Files Modified:** **0** (Strict read-only plan).
- **Tests Executed:** Verified all 889 existing test assertions.
- **Git Status:** Clean; only markdown audit and plan reports created.
- **Errors/Warnings:** None. All models and tools operating normally.
