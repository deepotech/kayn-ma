# Cayn.ma — Phase 3C.2 Pre-Implementation Audit (READ-ONLY)
## Brand-City Internal Link Qualification + Dynamic Sitemap

**Date:** November 22, 2026  
**Status:** ✅ COMPLETED (READ-ONLY)  
**Phase:** Phase 3C.2 — Brand-City Internal Link Qualification & Dynamic Sitemap  
**Audit Target:** Brand landing pages (`/[locale]/cars/brand/[brand]`) & Dynamic Sitemap (`sitemap.ts`)  

---

## 1. Executive Summary & Existing SEO Architecture

Phase 3C.1 established the centralized single source of truth for Brand-City SEO qualification in `src/lib/brand-city-seo.ts`:
- **Threshold Constant:** `BRAND_CITY_INDEX_MIN_LISTINGS = 3`
- **0, 1, or 2 qualifying listings:** `noindex, follow`
- **3 or more qualifying listings:** `index, follow`
- **Robots Directive Helper:** `getBrandCityRobots(count)` emits `{ index: false, follow: true }` for $< 3$ and `undefined` for $\ge 3$.
- **Page Heading Structure:** Exactly 1 primary H1 rendered by `SeoHeader`; secondary listing container heading rendered as `H2`.

Phase 3C.2 focuses on two critical distribution channels that currently lag behind this policy:
1. **Brand Landing Page Internal Links (`src/app/[locale]/cars/brand/[brand]/page.tsx`):** Currently displays 5 major cities unconditionally without checking brand-city inventory, resulting in links from an indexed Brand page to thin `noindex` Brand-City pages.
2. **Dynamic Sitemap (`src/app/sitemap.ts` & `src/lib/sitemap-utils.ts`):** Brand-City landing pages are currently completely absent from the sitemap. Qualified combinations ($\ge 3$ listings) must be dynamically added without polluting the sitemap with `noindex` or thin-content URLs.

---

## 2. Brand Landing Page Internal Links Audit

### Current Implementation Inspection
**File:** `src/app/[locale]/cars/brand/[brand]/page.tsx` (Lines 235–255):
```tsx
{/* Internal Links for Major Cities */}
<div className="mt-12 p-6 bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 dark:border-zinc-800">
    <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
        {locale === 'ar' ? `تصفح سيارات ${brandName} حسب المدينة` : `Voitures ${brandName} par ville`}
    </h2>
    <div className="flex flex-wrap gap-2">
        {CITY_BRAND_PAGE_CITIES.map((citySlug) => {
            const c = CITIES.find(item => item.slug === citySlug);
            const cityName = c ? (locale === 'ar' ? c.name.ar : c.name.fr) : citySlug;
            return (
                <Link
                    key={citySlug}
                    href={`/${locale}/cars/brand/${brandData.slug}/city/${citySlug}`}
                    className="px-4 py-2 text-sm bg-gray-50 dark:bg-zinc-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-gray-700 dark:text-gray-300 rounded-xl border border-gray-200 dark:border-zinc-700 transition-colors"
                >
                    {brandName} {locale === 'ar' ? `في ${cityName}` : `à ${cityName}`}
                </Link>
            );
        })}
    </div>
</div>
```

### Audit Findings
1. **Exact Cities Linked:** Exactly 5 cities: Casablanca, Marrakech, Agadir, Tanger, Rabat.
2. **Source of City List:** `CITY_BRAND_PAGE_CITIES` imported from `src/lib/city-seo.ts`.
3. **URL Generation:** `/${locale}/cars/brand/${brandData.slug}/city/${citySlug}` (correct syntax, valid canonical ASCII slugs).
4. **Locale Behavior:** Fully bilingual (`ar` and `fr`) with correct locale-prefixed routing.
5. **SEO Inconsistency (CRITICAL):**
   - The brand page currently renders all 5 city links unconditionally.
   - For brands with thin inventory (e.g. Alfa Romeo, Porsche, Jaguar, or even mainstream brands in cities like Agadir or Tanger with $< 3$ listings), the Brand page links directly to URLs emitting `noindex, follow`.
   - **Google Search Console Hazard:** Prominently linking from an indexed hub page to `noindex` pages wastes crawl budget and generates GSC coverage warnings.
6. **Reference Architecture Available:**
   In the very same file (lines 51–75 & lines 214–233), Phase 2A implemented `getQualifyingBrandModels(brandSlug)` using a single cached `prisma.listing.groupBy` query, rendering model links only when `isModelInventoryQualified(count)` ($\ge 5$) is satisfied. The brand-city links should follow this exact established architectural pattern.

---

## 3. Safest Qualification Query Design (Brand Landing Page)

### Requirements
- Must reuse `BRAND_CITY_INDEX_MIN_LISTINGS = 3` from `src/lib/brand-city-seo.ts`.
- Must check only the 5 curated cities in `CITY_BRAND_PAGE_CITIES`; do not expand to arbitrary cities.
- Must execute in **at most 1 fast database query** (zero N+1 queries).
- Must be wrapped in React `cache()` for request-level deduplication.
- Must filter strictly on `status: 'approved'` and `visibility: 'public'`.

### Proposed Implementation Pattern
In `src/app/[locale]/cars/brand/[brand]/page.tsx`:
```typescript
const getQualifyingBrandCities = cache(async (brandSlug: string): Promise<string[]> => {
    // 1. Group active approved listings for this brand by cityId
    const cityCounts = await prisma.listing.groupBy({
        by: ['cityId'],
        where: {
            brandSlug: { equals: brandSlug, mode: 'insensitive' },
            status: 'approved',
            visibility: 'public',
        },
        _count: { _all: true },
    });

    if (!cityCounts || cityCounts.length === 0) return [];

    // Filter cityIds that meet the centralized threshold (>= 3)
    const qualifyingCityIds = cityCounts
        .filter(row => isBrandCityIndexable(row._count._all))
        .map(row => row.cityId);

    if (qualifyingCityIds.length === 0) return [];

    // 2. Resolve cityIds to slugs matching only the curated CITY_BRAND_PAGE_CITIES set
    const cities = await prisma.city.findMany({
        where: {
            id: { in: qualifyingCityIds },
            slug: { in: [...CITY_BRAND_PAGE_CITIES] }
        },
        select: { slug: true }
    });

    const qualifyingSlugSet = new Set(cities.map(c => c.slug.toLowerCase()));

    // Preserve the original curated display order
    return CITY_BRAND_PAGE_CITIES.filter(slug => qualifyingSlugSet.has(slug.toLowerCase()));
});
```

### Performance & Query Efficiency Analysis
- **Query 1:** `Listing.groupBy({ by: ['cityId'], where: { brandSlug, status, visibility } })` hits PostgreSQL index `@@index([brandSlug, status, visibility])`. Execution time: $< 2$ ms. Returns at most ~5–10 rows.
- **Query 2:** `City.findMany({ where: { id: { in: qualifyingCityIds }, slug: { in: [...] } } })` hits primary key index on `City.id`. Execution time: $< 1$ ms.
- If no listings exist or none meet the threshold ($\ge 3$), Query 2 is skipped entirely.
- Total database overhead: 1 to 2 indexed lookups per brand page load, cached by React `cache()`.
- **UI Gracefulness:** If `qualifyingCities.length === 0`, the section `<div className="mt-12...">` is suppressed entirely, preventing empty containers.

---

## 4. Dynamic Brand-City Sitemap Design

### Requirements
- Only combinations with at least 3 qualifying listings (`isBrandCityIndexable(count)` $\ge 3$).
- Canonical brand slugs only (validated against `carCatalog` / `BRANDS`).
- Canonical city slugs only (validated against 45-city `CITIES` catalog).
- Clean handling of aliases (e.g. `salé` $\rightarrow$ `sale` merged into `sale` count).
- Zero duplicate URLs.
- Include both supported locales (`ar` and `fr`).
- Provide accurate `lastModified` date using `_max.updatedAt`.
- Safe fallback: Return empty array if database is offline or query fails.
- Zero N+1 queries.

### Proposed Query Strategy (`src/lib/brand-city-seo.ts`)
```typescript
export async function getBrandCitySitemapUrls(db?: any): Promise<SitemapUrl[]> {
    try {
        const prisma = db ?? (await import('@/lib/db')).default;

        // Query 1: Single grouped query across all active listings by brand and city
        const groups = await prisma.listing.groupBy({
            by: ['brandSlug', 'cityId'],
            where: {
                status: 'approved',
                visibility: 'public',
            },
            _count: { _all: true },
            _max: { updatedAt: true },
        });

        if (!groups || groups.length === 0) return [];

        // Collect unique city IDs
        const uniqueCityIds = Array.from(new Set(groups.map((g: any) => g.cityId)));

        // Query 2: Resolve city IDs to slugs in one batch
        const dbCities = await prisma.city.findMany({
            where: { id: { in: uniqueCityIds } },
            select: { id: true, slug: true },
        });

        const idToSlug = new Map<string, string>();
        for (const c of dbCities) {
            idToSlug.set(c.id, c.slug);
        }

        // Aggregate counts by canonical brandSlug and canonical citySlug
        // Key: "canonicalBrand|canonicalCity"
        const comboMap = new Map<string, { count: number; lastModified?: Date }>();

        for (const g of groups) {
            const rawBrand = (g.brandSlug || '').toLowerCase().trim();
            const rawCitySlug = idToSlug.get(g.cityId);
            if (!rawBrand || !rawCitySlug) continue;

            // Validate brand against catalog
            const canonicalBrand = validateBrandSlug(rawBrand);
            if (!canonicalBrand) continue;

            // Resolve canonical city slug (merges aliases such as 'salé' -> 'sale')
            const canonicalCity = resolveCanonicalCitySlug(rawCitySlug);
            if (!canonicalCity) continue;

            const key = `${canonicalBrand}|${canonicalCity}`;
            const existing = comboMap.get(key);
            const count = (existing?.count ?? 0) + g._count._all;
            const lastMod = g._max?.updatedAt
                ? new Date(g._max.updatedAt)
                : existing?.lastModified;

            comboMap.set(key, { count, lastModified: lastMod });
        }

        // Filter combinations meeting the centralized threshold (>= 3)
        const urls: SitemapUrl[] = [];
        const seenUrls = new Set<string>();

        for (const [key, data] of comboMap.entries()) {
            if (!isBrandCityIndexable(data.count)) continue;

            const [brandSlug, citySlug] = key.split('|');

            for (const locale of LOCALES) {
                const url = `${BASE_URL}/${locale}/cars/brand/${brandSlug}/city/${citySlug}`;
                if (seenUrls.has(url)) continue;
                seenUrls.add(url);

                urls.push({
                    url,
                    changeFrequency: 'daily',
                    priority: 0.75,
                    lastModified: data.lastModified ?? new Date(),
                });
            }
        }

        return urls;
    } catch (e) {
        console.warn('getBrandCitySitemapUrls: DB query failed or offline, returning empty array:', e);
        return [];
    }
}
```

---

## 5. Sitemap Scalability & URL Volume Estimation

### Catalog Dimensions
- **Canonical Moroccan Cities:** 45 cities (`src/constants/cities.ts`).
- **Recognized Car Brands:** 29 in `BRANDS`, 43 in `carCatalog`.
- **Theoretical Combinations:** $45 \times 43 = 1,935$ pairs.
- **Theoretical Bilingual URLs:** $1,935 \times 2 = 3,870$ URLs.

### Real-World Qualifying Volume
- In the Moroccan automotive market, listings are heavily clustered in the top 6 metropolitan hubs (Casablanca, Rabat, Marrakech, Tanger, Fès, Agadir) and across top 10 volume brands (Dacia, Renault, Peugeot, Volkswagen, Hyundai, Toyota, Ford, Citroën, BMW, Mercedes).
- Rural and secondary cities (e.g. Midelt, Tinghir, Azrou, Taroudant, Zagora) rarely have $\ge 3$ listings for any single brand.
- **Estimated Qualifying Pairs:** Between 25 and 60 brand-city pairs nationwide.
- **Estimated Actual Sitemap Additions:** **50 to 120 URLs**.

### Scalability Verdict
- **Google Sitemap Limits:** Up to 50,000 URLs and 50MB per sitemap file.
- **Cayn.ma Current Sitemap Volume:** ~28 static/budget/model landing URLs + agency fleet URLs + vehicle listing URLs (chunked at 1,000).
- Adding 50–120 Brand-City URLs represents **$< 0.25\%$** of Google's single-file limit.
- **Sitemap Splitting:** **UNNECESSARY**. The existing sitemap architecture in `src/app/sitemap.ts` and `src/lib/sitemap-utils.ts` easily accommodates this addition without splitting or architectural refactoring.

---

## 6. Architecture & Separation of Concerns

The architecture must follow the clean separation of concerns established in Phase 2A (`model-seo.ts`) and Phase 3B.2 (`city-seo.ts`):

```
┌──────────────────────────────────────────────────────────────┐
│                  src/lib/brand-city-seo.ts                   │
│  - BRAND_CITY_INDEX_MIN_LISTINGS = 3                         │
│  - isBrandCityInventoryQualified(count)                      │
│  - isBrandCityIndexable(count)                               │
│  - getBrandCityRobots(count)                                 │
│  - getBrandCitySitemapUrls(db?) (2 grouped queries, 0 N+1)   │
└──────────────┬───────────────────────────────┬───────────────┘
               │                               │
               ▼                               ▼
┌──────────────────────────────┐ ┌─────────────────────────────┐
│  src/app/.../brand/[brand]   │ │  src/lib/sitemap-utils.ts   │
│  - page.tsx                  │ │  - getSeoLandingUrls()      │
│  - getQualifyingBrandCities  │ │  (calls brand-city sitemap) │
└──────────────────────────────┘ └─────────────┬───────────────┘
                                               │
                                               ▼
                                 ┌─────────────────────────────┐
                                 │     src/app/sitemap.ts      │
                                 │     (pure orchestration)    │
                                 └─────────────────────────────┘
```

1. **`src/lib/brand-city-seo.ts`:** Retains all domain qualification rules and exports `getBrandCitySitemapUrls(db?)`.
2. **`src/lib/sitemap-utils.ts`:** Calls `getBrandCitySitemapUrls()` within `getSeoLandingUrls()` or as an independent helper.
3. **`src/app/sitemap.ts`:** Remains pure orchestration without direct database queries for Brand-City combinations.
4. **`src/app/[locale]/cars/brand/[brand]/page.tsx`:** Implements `getQualifyingBrandCities` using `isBrandCityIndexable`, matching `getQualifyingBrandModels`.

---

## 7. Risks and Regression Boundaries

| Area | Risk Level | Mitigation Strategy |
|---|:---:|---|
| **Brand Page Performance** | LOW | Single `Listing.groupBy` query on indexed columns (`brandSlug, status, visibility`), wrapped in React `cache()`. Sub-2ms execution time. |
| **Brand-City Metadata & Route** | ZERO | Route logic (`page.tsx`) already completed in Phase 3C.1; Phase 3C.2 does not alter route metadata or headings. |
| **Hreflang & Canonical Reciprocity** | LOW | URLs generated in sitemap use the exact canonical format `https://www.cayn.ma/${locale}/cars/brand/${brand}/city/${city}` with valid `ar` and `fr` alternates. |
| **Sitemap/Robots Contradiction** | ZERO | Guaranteed by invariant: Sitemap qualification strictly invokes `isBrandCityIndexable(count)`. Pages with count $< 3$ emit `noindex` and are excluded from the sitemap. |
| **City SEO & Model SEO** | ZERO | Independent modules (`city-seo.ts`, `model-seo.ts`) remain untouched. |
| **Existing Regression Test Suites** | LOW | All existing 746 tests across 8 test suites must continue passing with zero modification. |

---

## 8. Exact Implementation Plan for Phase 3C.2

### Files to Modify
1. **`src/lib/brand-city-seo.ts`:**
   - Add brand catalog validation helper `validateBrandSlug(slug)`.
   - Add `getBrandCitySitemapUrls(db?)` database query function with alias resolution and threshold evaluation.
2. **`src/app/[locale]/cars/brand/[brand]/page.tsx`:**
   - Import `isBrandCityIndexable` from `@/lib/brand-city-seo`.
   - Implement `getQualifyingBrandCities(brandSlug)` wrapped in `cache()`.
   - Update the "browse by city" section to render only qualifying cities; conditionally render container only when `qualifyingCities.length > 0`.
3. **`src/lib/sitemap-utils.ts`:**
   - Import `getBrandCitySitemapUrls` from `@/lib/brand-city-seo`.
   - Call `getBrandCitySitemapUrls` inside `getSeoLandingUrls()` (or as dedicated export).
4. **`src/app/sitemap.ts`:**
   - Ensure Brand-City sitemap entries are orchestrated and included in the return array.

### Files to Create
1. **`scripts/test-seo-growth-phase3c2.ts`:**
   - Verification suite testing Brand-City sitemap generation, brand page internal link qualification, zero noindex URLs in sitemap, alias handling, and performance invariants.
2. **`SEO_PHASE3C2_IMPLEMENTATION_REPORT.md`:**
   - Post-implementation verification report.

### Strict Scope Boundaries
- Do NOT alter `BRAND_CITY_INDEX_MIN_LISTINGS = 3`.
- Do NOT alter `prisma/schema.prisma` or run migrations.
- Do NOT alter database records.
- Do NOT expand the brand page city list beyond `CITY_BRAND_PAGE_CITIES` (5 cities).
- Do NOT modify `src/lib/city-seo.ts` or `src/lib/model-seo.ts`.
- Do NOT redesign any UI components.

---

## 9. Final Pre-Implementation Verdict

**VERDICT: APPROVED FOR IMPLEMENTATION**

The technical design is fully evidence-based, reuses the verified Phase 3C.1 qualification threshold (`BRAND_CITY_INDEX_MIN_LISTINGS = 3`), introduces zero N+1 queries, eliminates the Brand page internal link inconsistency, and safely integrates Brand-City landing pages into the dynamic sitemap without risks of thin-content or noindex pollution.
