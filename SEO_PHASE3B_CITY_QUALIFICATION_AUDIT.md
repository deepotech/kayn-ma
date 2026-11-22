# Cayn.ma — SEO Phase 3B: City SEO Qualification Audit

**Date:** 2026-11-21
**Type:** READ-ONLY Audit
**Scope:** City SEO qualification system — all sources, rules, inconsistencies, and architecture
**Status:** No files modified.

---

## Table of Contents

1. [Current City SEO Architecture](#1-current-city-seo-architecture)
2. [All Qualification Rules with Exact File Locations](#2-all-qualification-rules-with-exact-file-locations)
3. [Sitemap Eligibility Logic](#3-sitemap-eligibility-logic)
4. [Internal-Link Eligibility Logic](#4-internal-link-eligibility-logic)
5. [Editorial Guide Coverage](#5-editorial-guide-coverage)
6. [Inventory Threshold Analysis](#6-inventory-threshold-analysis)
7. [Brand-City SEO Analysis](#7-brand-city-seo-analysis)
8. [Exact Inconsistencies and Their Impact](#8-exact-inconsistencies-and-their-impact)
9. [Recommended Centralized Architecture](#9-recommended-centralized-architecture)
10. [Prioritized Implementation Plan](#10-prioritized-implementation-plan)
11. [Files Requiring Future Changes](#11-files-requiring-future-changes)
12. [Verdict](#12-verdict)

---

## 1. Current City SEO Architecture

The city SEO system is **distributed across 8+ files with no single source of truth**, in contrast to the model landing system which is centralized in `src/lib/model-seo.ts`.

### Route Map

| Route Pattern | File |
|---|---|
| `/[locale]/cars/city/[city]` | `src/app/[locale]/cars/city/[city]/page.tsx` |
| `/[locale]/cars/brand/[brand]/city/[city]` | `src/app/[locale]/cars/brand/[brand]/city/[city]/page.tsx` |
| `/[locale]/rent-cars/[city]` | `src/app/[locale]/rent-cars/[city]/page.tsx` |
| `/[locale]/rent-agencies/[city]` | `src/app/[locale]/rent-agencies/[city]/page.tsx` |

This audit covers only the **sale/used-car city pages** (`/cars/city/[city]` and brand-city variants). Rent routes are out of scope.

### Data Layers

| Layer | File | Role |
|---|---|---|
| City catalog (45 cities) | `src/constants/cities.ts` | Canonical slugs, bilingual names |
| Legacy city list (13 cities) | `src/constants/data.ts` | Used by `InternalLinks` component |
| City alias map | `src/constants/cities.ts` → `CITY_SLUG_ALIASES` | 11 accented → ASCII aliases |
| City utility functions | `src/lib/cityUtils.ts` | Display name, slug validation |
| Editorial guides | `src/data/seo-guides/` | 14-city guide registry |
| City metadata | `src/data/seo-guides/city-metadata.ts` | 10 cities with airport/focus data |
| Sitemap utilities | `src/lib/sitemap-utils.ts` | Hardcoded qualified lists |
| City SEO lib | *(does not exist)* | **Missing** |

### Rendering Mode

Both city page routes use `export const dynamic = 'force-dynamic'`. No static pre-rendering or ISR. Every request hits the database.

---

## 2. All Qualification Rules with Exact File Locations

This section documents every location that makes a "is this city page eligible?" decision.

---

### 2.1 City Page — robots Indexing (`noindex` decision)

**File:** `src/app/[locale]/cars/city/[city]/page.tsx` — lines 70–89

```typescript
const listings = await getCityListings(cityData.slug);
const hasListings = listings.length > 0;
// ...
robots: hasListings ? undefined : { index: false, follow: true },
```

**Threshold:** `> 0` listings (minimum: **1 approved + public listing**)
**Query:**
```typescript
prisma.listing.findMany({
  where: {
    city: { slug: { in: citySlugs, mode: 'insensitive' } },
    status: 'approved',
    visibility: 'public'
  },
  take: 20
})
```
**Note:** Query fetches up to 20 listings to render the page, then `hasListings = listings.length > 0` is derived from the same result. No separate count query.

**Special case — `sale`:** When `citySlug === 'sale'`, the query expands to `in: ['sale', 'salé']` to handle legacy accented data in the database (line 34).

---

### 2.2 Brand-City Page — robots Indexing (`noindex` decision)

**File:** `src/app/[locale]/cars/brand/[brand]/city/[city]/page.tsx` — lines 74–95

```typescript
const listings = await getBrandCityListings(brandData.slug, cityData.slug);
const hasListings = listings.length > 0;
// ...
robots: hasListings ? undefined : { index: false, follow: true },
```

**Threshold:** `> 0` listings (identical to city page)
**Query:** `prisma.listing.findMany({ ..., take: 30 })` — same filter, different take limit.

---

### 2.3 Homepage City Links — Qualification

**File:** `src/app/[locale]/page.tsx` — lines 58–83

```typescript
async function getHomepageQualifiedCities() {
  const cityGroups = await prisma.listing.groupBy({
    by: ['cityId'],
    where: { status: 'approved', visibility: 'public' },
    _count: { _all: true }
  });
  const activeCityIds = cityGroups.filter(g => g._count._all > 0).map(g => g.cityId);
  // ...
  return filterEligibleCities(CITIES, activeSlugs);
}
```

**Threshold:** `> 0` listings (any city with at least 1 active public listing)
**Queries:** 2 (groupBy + findMany) — efficient, no N+1

---

### 2.4 Footer City Links — Qualification

**File:** `src/components/layout/Footer.tsx` — line 9

```typescript
const FOOTER_CITIES = CITIES.filter(c => c.slug !== 'sale').slice(0, 6);
```

**Threshold:** None — static slice of first 6 cities from the catalog (after excluding `sale`), regardless of live inventory.
**Cities returned:** `casablanca`, `rabat`, `marrakech`, `tanger`, `agadir`, `fes`

> [!WARNING]
> The footer applies a **static exclusion** (`sale` removed by name) but does **not** verify live inventory for the remaining 6. If any of casablanca/rabat/marrakech/tanger/agadir/fes had zero active listings, the footer would still link to their noindex pages.
> In practice, these are Morocco's largest cities and almost certainly have inventory, but the check is not data-driven.

---

### 2.5 Sitemap — City Page Qualification (getSeoLandingUrls)

**File:** `src/lib/sitemap-utils.ts` — lines 67–82

```typescript
const QUALIFIED_CITIES = ['casablanca', 'marrakech', 'agadir', 'tanger', 'rabat'];
// ...
QUALIFIED_CITIES.forEach(citySlug => {
  LOCALES.forEach(locale => {
    urls.push({ url: `${BASE_URL}/${locale}/cars/city/${citySlug}`, ... });
  });
});
```

**Threshold:** None — **hardcoded static list of 5 cities**. No database check at sitemap generation time.
**Cities in sitemap:** casablanca, marrakech, agadir, tanger, rabat — `ar` and `fr` versions each.
**Total city sitemap entries:** 10 URLs (5 cities × 2 locales)

> [!CAUTION]
> This is the most critical architectural problem: the sitemap city list is **disconnected from the runtime indexing threshold**. A city could have zero inventory (and emit `noindex` at runtime) yet still appear in the sitemap.

---

### 2.6 Brand-City Links on Brand Pages — Qualification

**File:** `src/app/[locale]/cars/brand/[brand]/page.tsx` — lines 240–252

```typescript
{['casablanca', 'marrakech', 'agadir', 'tanger', 'rabat'].map((citySlug) => {
  // ...
  return <Link href={`/${locale}/cars/brand/${brandData.slug}/city/${citySlug}`} />
})}
```

**Threshold:** None — **same hardcoded 5-city list**, no inventory check for brand-city combinations.

---

### 2.7 City Page — Internal Links to Other Cities (Related Guides)

**File:** `src/app/[locale]/cars/city/[city]/page.tsx` — lines 291–311

```typescript
{city !== 'marrakech' && (
  <Link href={`/${locale}/cars/city/marrakech`}>...</Link>
)}
{city !== 'casablanca' && (
  <Link href={`/${locale}/cars/city/casablanca`}>...</Link>
)}
{city !== 'rabat' && (
  <Link href={`/${locale}/cars/city/rabat`}>...</Link>
)}
```

**Threshold:** None — hardcoded links to 3 specific cities, only rendered when the city has an editorial guide.

---

### 2.8 InternalLinks Component — City Links

**File:** `src/components/seo/InternalLinks.tsx` — lines 11–44

```typescript
const topCities = CITIES.slice(0, 8); // from src/constants/data.ts
// ...
<Link href={`/cars/city/${city.id}`}>...</Link>
```

**Threshold:** None — **static top-8 from `src/constants/data.ts`** (a 13-city legacy list, not from `src/constants/cities.ts`).
**Cities rendered:** casablanca, rabat, marrakech, tanger, agadir, fes, meknes, oujda
**Two separate problems:**
1. No inventory check
2. Uses **`data.ts` CITIES** (13 cities, keyed by `.id`) not **`constants/cities.ts`** (45 cities, keyed by `.slug`)

---

### 2.9 Model-seo.ts — City Allowlist for Model Pages

**File:** `src/lib/model-seo.ts` — lines 209–215

```typescript
export const MODEL_PAGE_CITIES = [
  'casablanca', 'marrakech', 'agadir', 'tanger', 'rabat',
];
```

**Threshold:** None — same hardcoded 5-city list reused in model page "browse by city" links. No inventory check.

---

## 3. Sitemap Eligibility Logic

### Full City Sitemap Picture

| Sitemap section | Source function | City selection method | DB-backed? |
|---|---|---|---|
| City landing pages | `getSeoLandingUrls()` in `sitemap-utils.ts` | Hardcoded 5-city list | ❌ No |
| Brand pages | `getSeoLandingUrls()` in `sitemap-utils.ts` | Hardcoded 7-brand list | ❌ No |
| Model landing pages | `getModelLandingUrls()` in `sitemap-utils.ts` | groupBy query + threshold check | ✅ Yes |
| Budget pages | inline in `sitemap.ts` | count query per range | ✅ Yes |
| Rent agency city pages | inline in `sitemap.ts` | `getSupportedCities()` from rent-agencies | ✅ Partially |
| Brand-city pages | *not in sitemap at all* | N/A | ❌ Absent |

### Sitemap City URL Analysis

**Cities currently in sitemap:** `casablanca`, `marrakech`, `agadir`, `tanger`, `rabat`

**Missing from sitemap despite potentially qualifying:**
`fes`, `meknes`, `oujda`, `beni-mellal`, `tetouan`, `kenitra`, `safi`, `kelaat-sraghna`, `el-attaouia` — all have editorial car guides and may have live inventory, yet are excluded because they are not in `QUALIFIED_CITIES`.

**Hreflang in sitemap:** ❌ Not present. `sitemap.ts` does not add `alternates`. Google must infer hreflang from per-page `<link rel="alternate">` tags (which are present in `generateMetadata`). This is acceptable but suboptimal.

**Priority and changeFrequency for city pages:** `priority: 0.85`, `changeFrequency: 'daily'` — appropriate for active landing pages.

**Duplicate URL risk:** Currently none. No guard exists against future duplicates if the list expands without deduplication.

---

## 4. Internal-Link Eligibility Logic

### Summary Table

| Surface | File | Cities Shown | Inventory-Qualified? | Locale-Prefixed? |
|---|---|---|---|---|
| Homepage city grid | `[locale]/page.tsx` | All qualifying (groupBy) | ✅ Yes | ✅ Yes |
| Footer city list | `Footer.tsx` | Static top-6 (excl. sale) | ❌ No | ✅ Via `Link` from `@/navigation` |
| InternalLinks component | `InternalLinks.tsx` | Static top-8 from `data.ts` | ❌ No | ⚠️ Relative — depends on intl `Link` |
| Brand page city links | `brand/[brand]/page.tsx` | Hardcoded 5 cities | ❌ No | ✅ Explicit `/${locale}/...` |
| City page related guides | `city/[city]/page.tsx` | Hardcoded 3 cities | ❌ No | ✅ Explicit `/${locale}/...` |
| Model-seo city allowlist | `lib/model-seo.ts` | Hardcoded 5 cities | ❌ No | Used by callers |
| SeoContent component | `SeoContent.tsx` | 4 cities as `<span>` (no href!) | N/A | N/A — no link at all |

### Critical Finding — `InternalLinks` Uses Wrong CITIES Source

`InternalLinks.tsx` imports from `src/constants/data.ts`:
```typescript
import { CITIES, BRANDS } from '@/constants/data';
const topCities = CITIES.slice(0, 8);
```

`data.ts` has only **13 cities** in a different shape (`{ id, ar, fr }`) vs `constants/cities.ts` (45 cities `{ slug, name: { ar, fr } }`). The `id` field is used as the URL slug. The IDs are canonical ASCII slugs so the URLs are correct — but this is a **fragile dual-source dependency**. If `data.ts` is updated independently of `cities.ts`, the city links could diverge.

### Critical Finding — `SeoContent` City Links Are Non-Links

`SeoContent.tsx` (used on the main `/cars` search page with filters) renders popular cities as `<span>` elements:
```tsx
<span className="cursor-pointer hover:underline">Casablanca</span>
```
These are **not links** — they are text styled to look like links but carry no `href`. Dead content from an SEO internal linking perspective.

---

## 5. Editorial Guide Coverage

### Car Guides (`CAR_GUIDES` in `src/data/seo-guides/index.ts`)

| City Slug | Has Car Guide | Has Rent Guide | In City Catalog | In Sitemap |
|---|---|---|---|---|
| `casablanca` | ✅ | ✅ | ✅ | ✅ |
| `rabat` | ✅ | ✅ | ✅ | ✅ |
| `marrakech` | ✅ | ✅ | ✅ | ✅ |
| `tanger` | ✅ | ✅ | ✅ | ✅ |
| `agadir` | ✅ | ✅ | ✅ | ✅ |
| `fes` | ✅ | ✅ | ✅ | ❌ |
| `meknes` | ✅ | ✅ | ✅ | ❌ |
| `oujda` | ✅ | ✅ | ✅ | ❌ |
| `beni-mellal` | ✅ | ✅ | ✅ | ❌ |
| `tetouan` | ✅ | ✅ | ✅ | ❌ |
| `kenitra` | ✅ | ✅ | ✅ | ❌ |
| `safi` | ✅ | ✅ | ✅ | ❌ |
| `kelaat-sraghna` | ✅ | ✅ | ✅ | ❌ |
| `el-attaouia` | ✅ | ✅ | ✅ | ❌ |

**Key finding:** 9 cities have editorial car guides but are excluded from the sitemap. If these cities have live inventory, their pages are indexable at runtime but invisible to Googlebot from the sitemap.

### City Metadata (`CITY_METADATA` in `src/data/seo-guides/city-metadata.ts`)

Covers 10 cities: casablanca, rabat, marrakech, tanger, agadir, fes, meknes, oujda, kelaat-sraghna, el-attaouia.

**Usage:** This data is currently **not consumed by any page component or SEO function**. It is defined but orphaned — dead code. It may be intended for future city guide pages but has no consumer in the city sale SEO pipeline.

### Guide Quality

Each guide (e.g., `casablancaCars`) contains:
- Bilingual content (ar + fr)
- 5 editorial sections with city-specific, non-templated detail
- 7–10 city-specific FAQs
- FAQPage JSON-LD rendered inline on the city page

This is **high-quality, differentiated content** that makes those 14 city pages substantially stronger than the remaining 31 cities (which only have generic templated content and FAQ).

---

## 6. Inventory Threshold Analysis

### Current Thresholds by Surface

| Surface | File | Threshold | Method |
|---|---|---|---|
| City page `noindex` | `city/[city]/page.tsx` | `> 0` (1+ listing) | `findMany take:20`, `length > 0` |
| Brand-city `noindex` | `brand/.../city/[city]/page.tsx` | `> 0` (1+ listing) | `findMany take:30`, `length > 0` |
| Homepage city links | `[locale]/page.tsx` | `> 0` (groupBy count > 0) | groupBy then filter |
| Sitemap city inclusion | `sitemap-utils.ts` | None — **hardcoded list** | No DB check |
| Footer cities | `Footer.tsx` | None — **static slice** | No DB check |
| Brand page city links | `brand/[brand]/page.tsx` | None — **hardcoded list** | No DB check |
| InternalLinks cities | `InternalLinks.tsx` | None — **static slice** | No DB check |
| Model page `noindex` | `lib/model-seo.ts` | `>= 5` listings | `INDEX_MIN_LISTINGS = 5` |

### Threshold Comparison: City vs. Model

| Page type | Min to index | Min for sitemap | Min for internal links |
|---|---|---|---|
| **City pages** | 1 | 0 (hardcoded) | 0 (static) |
| **Model pages** | 5 | 5 | 5 |

The **model page system is consistent** across all three surfaces. The **city page system is inconsistent**: different thresholds, different data sources, and several surfaces lack any threshold.

### Threshold Evaluation for City Pages

The `> 0` threshold (index any city with 1+ listing) is pragmatically defensible:
- City pages display up to 20 listings, so even 1–4 produces a non-empty page
- Moroccan car markets concentrate in large cities; thin-inventory pages will naturally get less traffic
- The page has generic FAQ content regardless of inventory

The real problem is not the indexing threshold itself — it is the **sitemap disconnection**. A city with 15 listings is indexable but invisible in the sitemap.

**Assessment by range:**

| Inventory range | Recommended indexing | Recommended sitemap |
|---|---|---|
| 0 listings | noindex, follow ✅ (current) | Exclude |
| 1–4 listings | index ✅ (current) | Exclude or include (judgment call) |
| 5–9 listings | index | Include |
| 10–19 listings | index | Include |
| 20+ listings | index + editorial priority | Include, high priority |

---

## 7. Brand-City SEO Analysis

### Indexing Conditions

- `generateMetadata` and page component both call `getCanonicalCitySlug` first → 308 redirect for accented aliases. ✅
- `noindex` when `hasListings === false`. ✅
- `cache()` on `getBrandCityListings` deduplicates the DB call between metadata and render. ✅

### Listing Inventory Requirements

`take: 30` approved + public listings, filtered by both `brandSlug` and city slug. The `take: 30` is higher than the city page's `take: 20` — consistent with brand-city pages being more specific.

### Internal Linking to Brand-City Pages

Brand-city pages are linked from:
1. **Brand page** — hardcoded 5 cities (casablanca, marrakech, agadir, tanger, rabat), no inventory check per combination
2. **Brand-city page itself** — back-links to city page and brand page

Brand-city pages are **NOT** linked from: homepage, footer, InternalLinks, city landing pages, sitemap.

### Sitemap Inclusion

**Brand-city pages are entirely absent from the sitemap.**

`getExistingData()` in `sitemap-utils.ts` (lines 34–62) correctly builds an `activeCombinations` set (`brand|city`) but **this result is never used** to generate sitemap URLs. The function exists; its output is discarded.

### Thin-Content Risk

Brand-city pages with 0 listings: `noindex` applied. ✅

Brand-city pages with 1–4 listings: **indexed but potentially thin**. For large brands (Dacia, Renault) in large cities (Casablanca), inventory will be sufficient. For niche brands in smaller cities (e.g., `honda/kenitra`, `volkswagen/laayoune`), the page may be thin long-term. No minimum threshold beyond `> 0` is currently applied.

### Breadcrumb JSON-LD on Brand-City Pages

The brand-city breadcrumbs use:
```typescript
item: `https://www.cayn.ma/${locale}${crumb.href}`
```
Where `crumb.href` starts with `/` (e.g., `/`, `/cars`, `/cars/brand/dacia`). This correctly produces:
- `https://www.cayn.ma/fr/` → Home
- `https://www.cayn.ma/fr/cars` → Cars
- `https://www.cayn.ma/fr/cars/brand/dacia` → Brand

**This is correct.** ✅

---

## 8. Exact Inconsistencies and Their Impact

### INCONSISTENCY 1 — Sitemap vs. Runtime Indexability (CRITICAL)

**What:** The sitemap hardcodes 5 cities. City pages dynamically set `noindex` based on `> 0` listings. These two sources are completely disconnected.

**Impact:**
- 9 cities with editorial guides AND potential active inventory are not in the sitemap, so Googlebot may not discover them efficiently
- The hardcoded 5 cities could theoretically emit `noindex` at runtime if their inventory drops, while remaining in the sitemap
- Crawl budget may be allocated to undiscoverable qualified pages

**Files:** `src/lib/sitemap-utils.ts`, `src/app/[locale]/cars/city/[city]/page.tsx`

---

### INCONSISTENCY 2 — Two Separate City Catalog Sources

**What:** `src/constants/cities.ts` (45 cities) vs. `src/constants/data.ts` (13 cities) — both used for city SEO, independently maintained.

**Impact:** `InternalLinks` could link to cities not in the main catalog, or miss cities in the main catalog. Currently harmless but fragile. Different data shapes prevent interoperability without adaptation.

**Files:** `src/constants/data.ts`, `src/constants/cities.ts`, `src/components/seo/InternalLinks.tsx`

---

### INCONSISTENCY 3 — Footer Cities Are Not Inventory-Qualified

**What:** Footer shows the first 6 cities from `CITIES` (after excluding `sale`) regardless of inventory.

**Impact:** Low risk currently (the 6 cities are Morocco's largest). However, if the catalog order changes or a city temporarily loses all listings, the footer would link to a `noindex` page.

**File:** `src/components/layout/Footer.tsx`

---

### INCONSISTENCY 4 — `InternalLinks` City Links Have No Inventory Check

**What:** `InternalLinks.tsx` links to 8 cities from `data.ts` with no live inventory check. Rendered on every landing page (city, brand, brand-city).

**Impact:** Any of the 8 cities with zero approved public listings would receive internal links from every landing page, creating links to `noindex` pages. Dilutes crawl budget.

**File:** `src/components/seo/InternalLinks.tsx`

---

### INCONSISTENCY 5 — Brand Page City Links Have No Inventory Check

**What:** `brand/[brand]/page.tsx` links to 5 hardcoded brand-city pages regardless of whether that brand has listings in that city.

**Impact:** A brand with zero Casablanca listings still shows a link to `/cars/brand/volvo/city/casablanca`, which renders as a `noindex` empty page.

**File:** `src/app/[locale]/cars/brand/[brand]/page.tsx`

---

### INCONSISTENCY 6 — Brand-City Pages Missing from Sitemap

**What:** Brand-city pages are not in the sitemap despite being indexable when they have inventory.

**Impact:** These pages are only discoverable via the brand page internal links. `getExistingData()` already computes `activeCombinations` but the result is discarded.

**Files:** `src/lib/sitemap-utils.ts`, `src/app/sitemap.ts`

---

### INCONSISTENCY 7 — `SeoContent` City Links Are Non-Links

**What:** `SeoContent.tsx` renders `<span>` elements styled as links for 4 popular cities but without `href` attributes.

**Impact:** Zero SEO value. These pass no PageRank, have no href for crawlers, and are dead from an internal linking perspective.

**File:** `src/components/seo/SeoContent.tsx`

---

### INCONSISTENCY 8 — `getCityCarGuide` Uses Raw Slug Instead of `cityData.slug`

**What:** In `city/[city]/page.tsx` line 215: `getCityCarGuide(city)` uses the raw URL param, not the canonical `cityData.slug`.

**Impact:** Low — `getCityCarGuide` applies NFD normalization internally, so accented aliases still match. Code smell only.

**File:** `src/app/[locale]/cars/city/[city]/page.tsx` line 215

---

### INCONSISTENCY 9 — `khanifra` vs `khenifra` Slug Mismatch in Alias Dictionary (BUG)

**What:** `src/constants/cities.ts` defines the canonical slug as `khanifra`:
```typescript
{ slug: 'khanifra', name: { ar: 'خنيفرة', fr: 'Khénifra' } }
```
But the alias dictionary maps:
```typescript
'khénifra': 'khenifra'   // ← 'khenifra' does NOT exist in CITIES
```

**Impact:** A request for `/cars/city/khénifra` redirects to `/cars/city/khenifra`, which then returns **404** because `khenifra` is not a valid slug. This is a broken redirect introduced in Phase 3A.

**File:** `src/constants/cities.ts` — alias dictionary

---

## 9. Recommended Centralized Architecture

### Reference: `src/lib/model-seo.ts`

The model landing page system demonstrates the correct pattern:
- Single file owns all policy decisions
- Named constants for thresholds (`INDEX_MIN_LISTINGS`, `SUPPORTED_MODEL_SLUGS`, `MODEL_PAGE_CITIES`)
- Pure functions (`validateModelPage`, `getModelRobots`, `isModelPageSitemapEligible`, `filterQualifyingBrandModels`, `getModelPageMeta`, `getRelatedModels`)
- Imported by all consumers (page, sitemap, brand page)

### Proposed `src/lib/city-seo.ts`

```typescript
/**
 * city-seo.ts
 * Single source of truth for city landing page SEO logic.
 *
 * Covers:
 *  - City catalog reference (re-exports from constants/cities.ts)
 *  - Indexing policy (inventory thresholds)
 *  - Sitemap qualification (DB-driven)
 *  - Internal-link qualification
 *  - Metadata generation
 *  - Editorial guide detection
 */

// Policy constants
export const CITY_INDEX_MIN_LISTINGS = 1;
export const CITY_SITEMAP_MIN_LISTINGS = 1;
export const CITY_FOOTER_CITIES = ['casablanca', 'rabat', 'marrakech', 'tanger', 'agadir', 'fes'];
export const CITY_BRAND_LINK_CITIES = ['casablanca', 'marrakech', 'agadir', 'tanger', 'rabat'];

// Robots directive
export function getCityRobots(count: number): { index: boolean; follow: boolean } | undefined {
  return count < CITY_INDEX_MIN_LISTINGS ? { index: false, follow: true } : undefined;
}

// Sitemap eligibility
export function isCitySitemapEligible(count: number): boolean {
  return count >= CITY_SITEMAP_MIN_LISTINGS;
}

// Qualified city slugs for internal linking (DB-backed)
export async function getQualifiedCitySlugs(prisma: PrismaClient): Promise<Set<string>> { ... }

// Sitemap URL generation (replaces hardcoded QUALIFIED_CITIES)
export async function getCitySitemapUrls(prisma: PrismaClient): Promise<SitemapUrl[]> { ... }

// Brand-city sitemap URL generation (new)
export async function getBrandCitySitemapUrls(prisma: PrismaClient): Promise<SitemapUrl[]> { ... }

// Localized metadata generation
export function getCityPageMeta(citySlug: string, locale: string, count: number): CityPageMeta { ... }
```

### Consumer Updates

| File | Current | After `city-seo.ts` |
|---|---|---|
| `sitemap-utils.ts` | Hardcoded `QUALIFIED_CITIES` | Call `getCitySitemapUrls()` |
| `sitemap.ts` | Brand-city absent | Call `getBrandCitySitemapUrls()` |
| `city/[city]/page.tsx` | Inline `hasListings` check | Use `getCityRobots(count)` |
| `brand/.../city/[city]/page.tsx` | Inline `hasListings` check | Use `getCityRobots(count)` |
| `brand/[brand]/page.tsx` | Hardcoded 5 cities | Import `CITY_BRAND_LINK_CITIES` |
| `Footer.tsx` | Hardcoded static slice | Import `CITY_FOOTER_CITIES` |
| `InternalLinks.tsx` | Static `data.ts` CITIES | Import from `constants/cities.ts` + qualify |
| `model-seo.ts` | Local `MODEL_PAGE_CITIES` const | Import `CITY_BRAND_LINK_CITIES` |

---

## 10. Prioritized Implementation Plan

### P0 — Critical Correctness Fixes (Implement First)

**P0.1 — Fix `khanifra`/`khenifra` alias mismatch (BUG)**
- File: `src/constants/cities.ts`
- Change alias: `'khénifra': 'khanifra'` (not `khenifra`)
- Verify canonical slug is `khanifra` in the CITIES array
- Impact: Prevents 404 after redirect for accented `khénifra`
- Effort: 1 line

**P0.2 — Fix `SeoContent` city links (add `href`)**
- File: `src/components/seo/SeoContent.tsx`
- Replace `<span className="cursor-pointer hover:underline">Casablanca</span>` with `<Link href={...}>Casablanca</Link>` for all 4 city references
- Impact: Restores SEO-valid internal links on the main search page
- Effort: ~10 lines

---

### P1 — Structural Consistency Fixes

**P1.1 — Create `src/lib/city-seo.ts`**
- Centralize all city SEO constants and policy functions
- Define `CITY_INDEX_MIN_LISTINGS`, `CITY_SITEMAP_MIN_LISTINGS`, `CITY_FOOTER_CITIES`, `CITY_BRAND_LINK_CITIES`
- Implement `getCityRobots()`, `isCitySitemapEligible()`, `getCitySitemapUrls()`, `getBrandCitySitemapUrls()`
- Impact: Creates single source of truth; prevents future divergence
- Effort: ~100 lines (new file)

**P1.2 — Replace hardcoded `QUALIFIED_CITIES` in sitemap with DB-driven query**
- File: `src/lib/sitemap-utils.ts`
- Replace hardcoded list in `getSeoLandingUrls()` with a groupBy query filtered by `CITY_SITEMAP_MIN_LISTINGS`
- Include all 14 editorial-guide cities at minimum
- Impact: Sitemap and runtime indexing become consistent; editorial-guide cities become discoverable
- Effort: ~30 lines

**P1.3 — Add brand-city URLs to sitemap**
- Files: `src/lib/sitemap-utils.ts`, `src/app/sitemap.ts`
- Use `getExistingData()` `activeCombinations` to emit brand-city sitemap entries
- Apply a minimum threshold (e.g., 3+ listings) to avoid flooding the sitemap
- Impact: Brand-city pages become discoverable from sitemap
- Effort: ~40 lines

**P1.4 — Fix `InternalLinks` to use `cities.ts` and accept qualified slugs**
- File: `src/components/seo/InternalLinks.tsx`
- Import from `src/constants/cities.ts` instead of `src/constants/data.ts`
- Accept a `qualifiedSlugs?: Set<string>` prop or `qualifyingCities?: City[]` prop from server parent
- Impact: Removes links to noindex pages; unifies city catalog source
- Effort: ~20 lines

**P1.5 — Footer: qualify city links dynamically or validate statically**
- File: `src/components/layout/Footer.tsx`
- Option A: Accept `qualifiedCitySlugs` prop from server layout and filter before rendering
- Option B: Hardcode `CITY_FOOTER_CITIES` from `city-seo.ts` with editorial commitment
- Impact: Eliminates potential for footer to link to noindex pages
- Effort: ~10 lines

---

### P2 — Improvements

**P2.1 — Qualify brand-page city links by inventory**
- File: `src/app/[locale]/cars/brand/[brand]/page.tsx`
- For each of the 5 cities, check whether the brand has listings in that city before rendering the link
- Use a single groupBy query on `brandSlug + cityId`
- Impact: Prevents links from brand pages to empty brand-city combinations
- Effort: ~25 lines

**P2.2 — Consume `CITY_METADATA` or remove it**
- File: `src/data/seo-guides/city-metadata.ts`
- Either integrate into city page rendering (airport context, neighbourhood context) or delete dead code
- Impact: Removes dead code; or enriches 10 city pages with structured city context
- Effort: Varies

**P2.3 — Extend editorial guides to cover more cities**
- Currently 14 cities have guides; `sale`, `mohammedia`, `temara`, `settat`, `nador`, `essaouira` likely have moderate inventory
- Impact: Increases differentiated content on mid-tier city pages
- Effort: Per-city editorial work (not pure engineering)

**P2.4 — `generateStaticParams` for city pages with stable inventory**
- Currently all city pages use `dynamic = 'force-dynamic'`
- For the top N cities (by inventory), switching to ISR would improve TTFB
- Requires deciding which cities are "stable" enough for static pre-rendering
- Effort: ~20 lines + policy decision

**P2.5 — Fix `getCityCarGuide(city)` to use `cityData.slug`**
- File: `src/app/[locale]/cars/city/[city]/page.tsx` line 215
- Change to `getCityCarGuide(cityData.slug)` for consistency (no functional impact due to internal normalization)
- Effort: 1 line

---

## 11. Files Requiring Future Changes

| File | Reason | Priority |
|---|---|---|
| `src/constants/cities.ts` | Fix `khanifra`/`khenifra` alias mismatch | **P0** |
| `src/components/seo/SeoContent.tsx` | Add `href` to city link `<span>` elements | **P0** |
| `src/lib/city-seo.ts` | **Create new file** — centralized city SEO | P1 |
| `src/lib/sitemap-utils.ts` | Replace hardcoded city list with DB-driven query; add brand-city URLs | P1 |
| `src/app/sitemap.ts` | Add brand-city sitemap section | P1 |
| `src/components/seo/InternalLinks.tsx` | Use `cities.ts`; accept qualified slugs | P1 |
| `src/components/layout/Footer.tsx` | Qualify footer cities or accept qualified prop | P1 |
| `src/app/[locale]/cars/brand/[brand]/page.tsx` | Qualify brand-city links by inventory | P2 |
| `src/data/seo-guides/city-metadata.ts` | Consume or delete dead code | P2 |
| `src/app/[locale]/cars/city/[city]/page.tsx` | Use `cityData.slug` for `getCityCarGuide` call | P2 |

**Files that must NOT change (Phase 2A protected):**
- `src/lib/model-seo.ts`
- `src/app/[locale]/cars/brand/[brand]/model/[model]/page.tsx`
- Prisma schema

---

## 12. Verdict

## APPROVED WITH ISSUES

### What is Working ✅

- City catalog (`cities.ts`) is the correct single source of truth for slugs and bilingual names
- 11-alias map + `getCanonicalCitySlug` correctly handles accented variants with 308 redirects
- City page runtime `noindex` on 0 inventory is correct
- Brand-city page runtime `noindex` is correct
- Homepage city grid is fully inventory-qualified (groupBy query, no N+1)
- Breadcrumbs are correctly locale-prefixed on city pages
- Editorial guides for 14 cities provide genuinely differentiated, non-templated content
- Single `BreadcrumbList` schema per city page (Phase 3A fix)
- FAQPage JSON-LD emitted for cities with editorial guides
- `cache()` on listing fetchers prevents N+1 between metadata and render

### Critical Issues Found

| ID | Issue | Severity |
|---|---|---|
| I-1 | Sitemap city list hardcoded (5 cities); disconnected from runtime indexability | 🔴 High |
| I-2 | `khanifra` alias target is `khenifra` (doesn't exist) — broken redirect chain | 🔴 High |
| I-3 | `SeoContent` city links have no `href` — dead internal links | 🟠 Medium |
| I-4 | `InternalLinks` uses `data.ts` (13 cities) not `cities.ts` (45 cities) | 🟠 Medium |
| I-5 | Footer city links not inventory-qualified | 🟡 Low |
| I-6 | Brand page city links not inventory-qualified | 🟡 Low |
| I-7 | Brand-city pages absent from sitemap despite being indexable | 🟡 Low |
| I-8 | `getExistingData()` builds brand+city pairs but result is unused | 🟡 Low (dead code) |
| I-9 | `CITY_METADATA` defined but not consumed by any page | 🟡 Low (dead code) |

### Prerequisite for Phase 3C

Resolve **P0 issues I-2 and I-3** before implementing P1 structural fixes. I-2 is a correctness bug (broken redirect chain) introduced during Phase 3A that affects anyone navigating to `/cars/city/khénifra`. I-1 (sitemap disconnection) is the most architecturally important issue but requires creating `city-seo.ts` first.

---

*Audit completed: 2026-11-21. No files modified. All findings are based on static code analysis only. Production database was not queried.*
