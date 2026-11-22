# Cayn.ma — SEO Growth Phase 1: Technical Foundations Report

**Document Date:** November 2026  
**Project:** Cayn.ma (`kayn-ma`)  
**Scope:** Phase 1 Technical Foundations (Sitemap/Robots Consistency, Budget Landing Pages SEO, Hreflang Consistency)  
**Status:** **ALL 3 TASKS PASS**

---

## 1. Executive Summary

In accordance with the SEO Growth Phase 1 directives, only the three verified technical improvements were implemented:
1. **Sitemap / Robots consistency:** Removed disallowed ad-submission routes (`/post`) from `sitemap.ts`, added wildcard disallow rules in `robots.ts` for localized private/admin/form paths (`/*/post`, `/*/admin/`, `/*/dashboard/`), and guaranteed that zero sitemap URLs conflict with robots rules.
2. **Budget landing page SEO:** Created a dedicated budget SEO helper (`src/lib/seo/budget-seo.ts`), implemented rich localized metadata and canonical URLs, added reciprocal hreflang alternates (`ar-MA`, `fr-MA`, `x-default`), protected empty budget pages with `noindex, follow`, ensured strict 404 behavior on invalid ranges, and added active budget pages to `sitemap.ts`.
3. **Hreflang consistency:** Standardized international language and regional targeting across the entire platform to `ar-MA` (Moroccan Arabic), `fr-MA` (Moroccan French), and `x-default` (defaulting to Arabic). Eliminated all un-suffixed `ar` and `fr` occurrences in metadata alternates across all page types.

---

## 2. Task 1: Sitemap / Robots Consistency

### Root Cause
- `src/app/sitemap.ts` previously pushed `${BASE_URL}/${locale}/post` with monthly change frequency and 0.6 priority.
- `src/app/robots.ts` explicitly disallowed `/post`.
- `/post` is a transactional, multi-step ad submission form (`'use client'`), requiring user interaction and authentication, rather than a publicly indexable search landing page.
- Submitting a disallowed URL in a sitemap triggers Google Search Console warnings: *"Submitted URL blocked by robots.txt"*.
- Furthermore, localized variants (`/fr/post`, `/ar/post`, `/fr/admin/`, `/ar/admin/`, `/fr/dashboard/`, `/ar/dashboard/`) were not protected from crawlers in `robots.ts`.

### Files Modified
- [`src/app/sitemap.ts`](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/sitemap.ts)
- [`src/app/robots.ts`](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/robots.ts)

### Before vs. After Behavior
- **Before:**
  - `sitemap.ts` submitted `https://www.cayn.ma/ar/post` and `https://www.cayn.ma/fr/post`.
  - `robots.ts` disallowed only `/post`, allowing crawl attempts on `/ar/post` and `/fr/post`.
- **After:**
  - Removed `/post` entirely from `sitemap.ts`.
  - `robots.ts` disallows `/post`, `/*/post`, `/admin/`, `/*/admin/`, `/dashboard/`, `/*/dashboard/`, and `/api/`.
  - 100% of sitemap URLs are crawlable, canonical, and indexable.
  - Zero sitemap URLs match any robots disallow directive.

---

## 3. Task 2: Budget Landing Pages SEO

### Root Cause
- `src/app/[locale]/cars/budget/[range]/page.tsx` previously returned a static generic metadata title (`'سيارات حسب الميزانية'` / `'Voitures par budget'`) regardless of the price tier.
- It lacked meta descriptions, canonical URLs, and hreflang alternates.
- It did not differentiate between populated and empty budget pages (allowing thin pages to be indexed).
- When given an invalid range parameter, `generateMetadata` returned a 200 OK title instead of empty metadata.
- Budget landing pages were omitted from `sitemap.ts`.

### Files Modified & Created
- [`src/lib/seo/budget-seo.ts`](file:///c:/Users/HP/Desktop/Kayn.ma/src/lib/seo/budget-seo.ts) (Created: Authoritative budget SEO module)
- [`src/app/[locale]/cars/budget/[range]/page.tsx`](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/[locale]/cars/budget/[range]/page.tsx) (Modified: Metadata, canonicals, hreflang, caching, noindex)
- [`src/app/sitemap.ts`](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/sitemap.ts) (Modified: Dynamically appends valid budget ranges with active listings)

### Before vs. After Behavior
- **Before:**
  - `/cars/budget/[range]` had generic metadata without range information.
  - No canonical URLs or hreflang tags.
  - Empty budget pages were indexable.
  - Invalid budget ranges generated 200 metadata.
  - Omitted from sitemap.
- **After:**
  - Implemented localized titles reflecting the actual budget range:
    - `under-50000`: *"Voitures d'occasion à moins de 50 000 DH au Maroc | Cayn.ma"* / *"سيارات مستعملة للبيع بأقل من 50,000 درهم في المغرب | Cayn.ma"*
    - `50000-100000`: *"Voitures d'occasion entre 50 000 et 100 000 DH au Maroc | Cayn.ma"* / *"سيارات مستعملة للبيع بين 50,000 و 100,000 درهم في المغرب | Cayn.ma"*
    - `100000-200000`: *"Voitures d'occasion entre 100 000 et 200 000 DH au Maroc | Cayn.ma"* / *"سيارات مستعملة للبيع بين 100,000 و 200,000 درهم في المغرب | Cayn.ma"*
    - `over-200000`: *"Voitures haut de gamme à plus de 200 000 DH au Maroc | Cayn.ma"* / *"سيارات فاخرة للبيع بأكثر من 200,000 درهم في المغرب | Cayn.ma"*
  - Injected localized descriptions tailored to each price bracket.
  - Set canonical URL to `https://www.cayn.ma/${locale}/cars/budget/${range}`.
  - Added reciprocal hreflang alternates (`ar-MA`, `fr-MA`, `x-default`).
  - Wrapped listing queries in React `cache()` for request deduplication.
  - Applied `robots: { index: false, follow: true }` when active listing count is 0.
  - Invalid ranges return `{}` from `generateMetadata` and trigger `notFound()` in the page component.
  - Added dynamic sitemap inclusion for valid budget ranges with active approved inventory.

---

## 4. Task 3: Hreflang Consistency

### Root Cause
- The homepage (`src/app/[locale]/page.tsx`) and rental agency pages (`src/app/[locale]/rent-agencies/*`) previously used generic language codes (`'ar'`, `'fr'`) or lacked alternates entirely.
- In contrast, vehicle listing detail pages, brand pages, city pages, and brand-city pages used regional BCP-47 codes (`'ar-MA'`, `'fr-MA'`).
- This discrepancy produced conflicting language/regional targeting signals in search engines.

### Files Modified
- [`src/lib/seo-utils.ts`](file:///c:/Users/HP/Desktop/Kayn.ma/src/lib/seo-utils.ts) (Added `getAlternateLanguages` helper)
- [`src/app/[locale]/page.tsx`](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/[locale]/page.tsx) (Standardized to `ar-MA`, `fr-MA`)
- [`src/app/[locale]/rent-agencies/page.tsx`](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/[locale]/rent-agencies/page.tsx) (Added dynamic metadata, canonical, and `ar-MA`, `fr-MA`)
- [`src/app/[locale]/rent-agencies/[city]/page.tsx`](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/[locale]/rent-agencies/[city]/page.tsx) (Standardized to `ar-MA`, `fr-MA`, `x-default`)
- [`src/app/[locale]/rent-agencies/[city]/[slug]/page.tsx`](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/[locale]/rent-agencies/[city]/[slug]/page.tsx) (Standardized both intent & agency branches to `ar-MA`, `fr-MA`, `x-default`)
- [`src/app/[locale]/rent-agencies/[city]/[slug]/[vehicleSlug]/page.tsx`](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/[locale]/rent-agencies/[city]/[slug]/[vehicleSlug]/page.tsx) (Standardized to `ar-MA`, `fr-MA`, `x-default`)

### Before vs. After Behavior
- **Before:**
  - Homepage used `'ar'` and `'fr'`.
  - Rental agency landing page had no alternates or canonical.
  - Rental city and detail pages used `'ar'` and `'fr'` without `x-default`.
- **After:**
  - 100% of indexable routes now use consistent `ar-MA` and `fr-MA` alternates.
  - Every alternate includes `x-default` pointing to the canonical default destination.
  - Zero un-suffixed `'ar'` or `'fr'` alternate keys exist in application metadata.
  - Every hreflang link is fully reciprocal between Arabic and French versions.

---

## 5. Verification & Test Execution Results

All verification suites were run locally using offline testing infrastructure.

### Test Suite 1: TypeScript Static Typecheck
- **Command:** `npx tsc --noEmit`
- **Exit Code:** `0`
- **Output:** Clean compilation with 0 errors.

### Test Suite 2: SEO P0 Targeted Corrections Regression Suite
- **Command:** `npx sucrase-node scripts/test-seo-p0-targeted-corrections.ts`
- **Exit Code:** `0`
- **Results:** `86 / 86 tests passed` (JSON-LD output, single authoritative schema, status availability mappings, paused OutOfStock status, Salé redirect to ASCII /sale, brand/city empty page noindex).

### Test Suite 3: SEO Growth Phase 1 Verification Suite
- **Command:** `npx sucrase-node scripts/test-seo-growth-phase1.ts`
- **Exit Code:** `0`
- **Results:** `70 / 70 tests passed`
  - **Sitemap / Robots:**
    - Verified `robots()` explicitly disallows `/post`, `/*/post`, `/admin/`, `/*/admin/`, `/dashboard/`, `/*/dashboard/`, `/api/`.
    - Verified `sitemap()` does NOT include `/post` or any disallowed routes.
    - Verified zero sitemap URLs match robots disallow rules.
    - Verified all sitemap URLs start with `https://www.cayn.ma/` and are unique (no duplicates).
    - Verified database outage resilience in sitemap generation.
  - **Budget SEO:**
    - Verified all 4 budget ranges parse to valid Prisma queries.
    - Verified invalid budget ranges return `null` and safe empty metadata.
    - Verified localized titles in Arabic and French reflect the budget range.
    - Verified localized descriptions.
    - Verified canonical URLs and `ar-MA`/`fr-MA`/`x-default` hreflang tags.
    - Verified `noindex, follow` is applied when listing count is 0.
    - Verified React `cache()` wrapping on listing queries.
  - **Hreflang Consistency:**
    - Verified `getAlternateLanguages` utility.
    - Verified homepage metadata defines `ar-MA`, `fr-MA`, and `x-default`.
    - Verified rental agency pages define `ar-MA`, `fr-MA`, and `x-default`.
    - Verified automated AST/string scan across all `src/app` routes: **0 occurrences of un-suffixed `ar` or `fr`**.

---

## 6. Verdict Summary

| Task | Component | Verdict |
|---|---|---|
| **Task 1** | Sitemap / Robots Consistency | **PASS** |
| **Task 2** | Budget Landing Page SEO | **PASS** |
| **Task 3** | Hreflang Consistency | **PASS** |

### Remaining Issues
- None within the scope of Phase 1 Technical Foundations.
- Future phases (Model landing page routes, local editorial city guides, legal guides) remain scheduled for subsequent rollout as defined in `SEO_GROWTH_ROADMAP.md`.
