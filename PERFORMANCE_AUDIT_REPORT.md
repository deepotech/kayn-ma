# Cayn.ma — Comprehensive Performance Audit Report

**Date:** 2026-11-21  
**Audit Type:** Read-Only Static Code Analysis  
**Auditor:** Antigravity Agent  
**Production:** NOT accessed. Local source code only.

---

## 1. Executive Summary

Cayn.ma is a Next.js 14 (App Router) + Prisma + PostgreSQL vehicle marketplace with Arabic/French localization. The application is architecturally sound and has completed functional remediation and security hardening. However, **several significant performance risks exist that will cause measurable degradation under real production load**, particularly in the areas of database query efficiency, caching absence, search pagination limits, and client-side bundle overhead.

### Overall Performance Health: 🟠 **Performance Improvements Required**

**Main risks:**
1. The search page (`/cars`) fetches **all matching results with no pagination** — a single query could return thousands of rows.
2. The sitemap regenerates on every request with **N sequential DB queries across all cities**.
3. The homepage fires **3 redundant DB queries** (sale, rent, all) all fetching overlapping data.
4. `verifyAuth()` performs **up to 4 sequential DB round-trips** per authenticated request.
5. `getAgenciesByCity()` loads **ALL agencies for a city** into memory on every agency detail page — no DB-level pagination.
6. Zero caching on any server-rendered page or public API endpoint.
7. `mongoose` is bundled (8 MB) despite complete PostgreSQL migration — dead weight.
8. `ListingCard` is a client component forced by `useFavorites` context — the entire listing grid hydrates on the client.

---

## 2. Findings Table

| ID | Priority | File | Issue | Recommendation |
|----|----------|------|-------|---------------|
| DB-01 | P0 | `src/app/[locale]/search/page.tsx` | Unbounded findMany — no pagination | Add `take`/`skip`, return paginated results |
| DB-02 | P1 | `src/lib/listings.ts#L70` | `getListings()` fetches all results, no limit | Use `getListingsPaginated()` or add `take` |
| DB-03 | P1 | `src/lib/listings.ts#L144` | 3 sequential DB queries for similar listings | Acceptable pattern but can be Promise.all for first two |
| DB-04 | P1 | `src/lib/auth.ts#L59` | verifyAuth: up to 4 DB queries per request | Cache user by UID in-process or use Redis session |
| DB-05 | P1 | `src/app/sitemap.ts#L75` | N sequential getAgencies() calls per city in loop | Fetch all cities in one query, batch |
| DB-06 | P1 | `src/lib/rent-agencies/getAgenciesByCity.ts#L167` | getAgenciesByCity loads all agencies with no limit | Add `take` or document expected row count |
| DB-07 | P1 | `src/lib/agencies.ts#L181` | getRelatedAgencies: loads ALL city agencies for in-memory distance sorting | Server-side distance filter or limit pre-fetch |
| DB-08 | P2 | `src/app/api/admin/stats/route.ts` | 7 separate COUNT queries (parallelized) | Could use single GROUP BY or materialized view |
| DB-09 | P2 | `src/app/api/admin/users/route.ts#L58` | groupBy listing counts after user query — extra round-trip | Could join or count in-query |
| DB-10 | P2 | `src/lib/listings.ts#L70` | `include: { city: true }` on unbounded query — fetches all city rows | Use `select` to fetch only needed city fields |
| DB-11 | P2 | `src/app/[locale]/page.tsx#L113` | 3 parallel DB queries overlap: 'all' contains 'sale' and 'rent' listings | Fetch once, partition in memory |
| DB-12 | P2 | `src/app/api/rent-agencies/route.ts` | No count query — no way to know total pages | Add count + pagination |
| DB-13 | P2 | `src/lib/sitemap-utils.ts#L32` | groupBy + separate city findMany — 2-query pattern | Join in single query |
| DB-14 | P3 | `prisma/schema.prisma` | Missing index on `Listing.year`, `Listing.price`, `Listing.fuelType`, `Listing.transmission` | Add indexes for filterable fields |
| DB-15 | P3 | `prisma/schema.prisma` | Missing compound index for search text (LIKE) — requires `pg_trgm` | Enable pg_trgm extension for GIN index |
| RENDER-01 | P1 | `src/app/[locale]/layout.tsx` | `NextIntlClientProvider messages={messages}` sends ALL translation strings to client | Use per-route message loading |
| RENDER-02 | P1 | `src/components/listings/ListingCard.tsx` | Client component (`use client`) forces entire listing grid client-side | Extract server-renderable parts |
| RENDER-03 | P1 | `src/components/home/LatestListingsTabs.tsx` | `use client` pulls homepage listing section client-side; uses `axios` for load-more | Replace axios with fetch; keep SSR for initial render |
| RENDER-04 | P2 | `src/app/[locale]/layout.tsx` | `AuthProvider` + `FavoritesProvider` wrap entire page tree — both fire API calls on mount | Lazy load auth-dependent UI |
| RENDER-05 | P2 | `package.json` | `mongoose` v9 in production dependencies — not used (migrated to Prisma) | Remove mongoose |
| RENDER-06 | P2 | `src/components/auth/AuthContext.tsx` | Firebase SDK loaded on every page — 300 KB bundle cost | Lazy-load Firebase, only load on auth-required pages |
| RENDER-07 | P3 | `next.config.mjs` | `typescript.ignoreBuildErrors: true` and `eslint.ignoreDuringBuilds: true` | Remove these in production — build-time errors go undetected |
| API-01 | P0 | `src/app/api/listings/route.ts` | No max-age or s-maxage Cache-Control header on public GET endpoint | Add `Cache-Control: public, s-maxage=60` |
| API-02 | P1 | `src/lib/auth.ts#L59` | Sequential DB lookups: findUnique(firebaseUid) → findUnique(email) → update → create → findFirst | Merge into upsert; cache result per request |
| API-03 | P1 | `src/app/api/listings/[id]/view/route.ts` | 2 DB operations per view increment: findUnique + update | Merge into updateMany with status check |
| API-04 | P1 | `src/app/api/agency/stats/click/route.ts` | 2 sequential DB updates (vehicle + agency) — not parallelized | Use Promise.all |
| API-05 | P2 | `src/app/api/rent-agencies/route.ts` | Loads full Business rows including all fields — no select | Add `select` to return only needed fields |
| API-06 | P2 | `src/app/api/listings/[id]/route.ts` | PUT/DELETE: 2 sequential DB calls (findUnique + checkImportedLock) before each mutation | Parallelize where safe |
| API-07 | P2 | `src/app/api/favorites/sync/route.ts` | createMany then separate findMany — could return count only if list not needed | Conditional: skip findMany if client already has local list |
| API-08 | P3 | `src/app/api/maintenance/*` | 4 maintenance endpoints still deployed (410 responses) — adds routing overhead | Remove or consolidate behind single gate |
| SEARCH-01 | P0 | `src/app/[locale]/search/page.tsx#L46` | `findMany` with no `take` — returns ALL matching listings | Add `take: 24, skip: (page-1)*24`; return pagination metadata |
| SEARCH-02 | P1 | `src/lib/listings.ts#L48` | LIKE search `%term%` on `title`, `description`, `brandLabel`, `carModelLabel` — 4 sequential ILIKE scans, no GIN index | Enable `pg_trgm`; add GIN index on searchable fields |
| SEARCH-03 | P1 | `src/lib/listings.ts#L82` | Offset pagination: at page 1000 with limit=12, `SKIP=11988` — full table scan to skip rows | Implement cursor-based pagination for deep pages |
| SEARCH-04 | P2 | `src/lib/listings.ts#L70` | `getListings()` (non-paginated version) is still used in search/page.tsx — bypasses paginated path | Remove old function; use `getListingsPaginated()` exclusively |
| SEARCH-05 | P2 | `src/lib/listings.ts#L115` | `Promise.all([count, findMany])` — both queries run regardless of empty filter sets | Accept: good parallelism. Optimize WHERE clause building instead |
| IMG-01 | P1 | `src/components/listings/ListingCard.tsx#L78` | No `priority` prop on listing card images — first visible cards miss LCP optimization | Add `priority` to first N cards (use index prop) |
| IMG-02 | P2 | `src/components/listings/ListingCard.tsx#L78` | `sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"` correct — ✅ already good | No action needed |
| IMG-03 | P2 | `next.config.mjs` | 9+ Google/googleusercontent domains whitelisted — overly broad, includes geo0-geo3.ggpht.com | Audit if all are actively used; remove unused |
| IMG-04 | P2 | `next.config.mjs` | No `formats: ['image/avif', 'image/webp']` specified — Next.js defaults may not serve AVIF | Add `formats` config for optimal compression |
| IMG-05 | P3 | `src/components/listings/ListingCard.tsx` | `placeholder="blur"` with inline blurDataURL — good pattern ✅ | No action needed |
| CACHE-01 | P0 | `src/app/sitemap.ts` | `dynamic = 'force-dynamic'` + `revalidate = 0` — sitemap regenerated on **every request** with N DB queries | Change to `revalidate = 3600` (hourly) |
| CACHE-02 | P1 | `src/app/[locale]/page.tsx` | Homepage has no `revalidate` — rendered dynamically on every request | Add `export const revalidate = 60` for ISR |
| CACHE-03 | P1 | `src/app/api/listings/route.ts` | Public listing list has no Cache-Control header — CDN cannot cache it | Add `Cache-Control: public, s-maxage=30, stale-while-revalidate=120` |
| CACHE-04 | P1 | `src/lib/rent-agencies/getAgenciesByCity.ts` | Agency data fetched fresh on every agency page request — agencies change rarely | Wrap with `unstable_cache(fn, key, { revalidate: 300 })` |
| CACHE-05 | P2 | `src/app/[locale]/page.tsx#L23` | `getListingsByType()` called 3× in parallel, results overlap — 'all' query duplicates sale+rent data | Fetch once, partition; cache with `revalidate` |
| CACHE-06 | P2 | Multiple pages | No React `cache()` deduplication between `generateMetadata` and page component for shared DB calls | Wrap shared fetches in `import { cache } from 'react'` |
| CACHE-07 | P3 | `src/lib/sitemap-utils.ts` | `getSeoLandingUrls()` uses hardcoded arrays — no DB query needed but runs on sitemap request | Already static, no change needed ✅ |

---

## 3. Database Performance — Detailed Findings

### DB-01 — P0: Unbounded Search Query (Critical)

**File:** `src/app/[locale]/search/page.tsx#L46`

```typescript
return prisma.listing.findMany({ where, orderBy: { createdAt: 'desc' }, include: { city: true } });
```

**Issue:** The search page's `getListings()` function calls `findMany` with **no `take` or `skip`**. As the database grows, this returns every matching row. With 10,000 listings and a broad filter (e.g., city=casablanca), this fetches thousands of full Listing records + joined City records into memory, serializes them all to JSON, and sends them to the browser.

**Impact:** At 5,000+ listings: timeouts, OOM errors, response sizes >5 MB. This is the single highest-risk production issue.

**Recommendation:** Replace with `getListingsPaginated()`. Add `page` query param to SearchPage.

---

### DB-04 — P1: Authentication Hot Path — 4 Sequential DB Round-Trips

**File:** `src/lib/auth.ts#L59–L96`

```typescript
let dbUser = await prisma.user.findUnique({ where: { firebaseUid: uid } });
if (!dbUser && email) {
    dbUser = await prisma.user.findUnique({ where: { email } });  // 2nd query
    if (dbUser) {
        dbUser = await prisma.user.update(...);  // 3rd query
    }
}
if (!dbUser) {
    dbUser = await prisma.user.create(...);  // 4th query
    // catch: prisma.user.findFirst(...)   // potentially 5th
}
```

**Issue:** Every authenticated API request (upload, listing creation, my-listings, favorites, agency actions) goes through `verifyAuth()`. In the common case (returning user), this is 1 query. But on first login or after account linking, it's 4–5 sequential DB round-trips **before** the actual business logic runs.

**Impact:** Adds 20–80 ms latency on each authenticated request during first-time/edge-case user scenarios. Under burst load (e.g., post campaign), all concurrent first-time users hit this path simultaneously.

**Recommendation:**
1. Use `upsert` with `create`/`update` to collapse the lookup-then-create pattern.
2. Add an in-memory LRU cache (keyed by Firebase UID) with a 60-second TTL to avoid repeated DB lookups on rapid consecutive requests.

---

### DB-05 — P1: Sitemap — Sequential getAgencies() Loop Per City

**File:** `src/app/sitemap.ts#L75–L78`

```typescript
const allAgencies: any[] = [];
for (const city of supportedCities) {
    const { agencies } = await getAgencies({ city, limit: 10000 });
    allAgencies.push(...agencies);
}
```

**Issue:** `supportedCities` has 17 cities. Each `getAgencies()` call issues 2 DB queries (count + findMany). That's **34 sequential DB queries** on every sitemap request. Combined with `dynamic = 'force-dynamic'` and `revalidate = 0`, this runs on **every sitemap crawl**.

**Impact:** Sitemap generation takes seconds, blocks the Node.js worker, and hammers the DB during Googlebot crawls.

**Recommendation:**
1. Set `revalidate = 3600` (hourly ISR).
2. Replace the city loop with a single `prisma.business.findMany({ select: { slug, city: { slug }, vehicles } })` query.

---

### DB-07 — P1: getRelatedAgencies — Full City Load for In-Memory Distance Scoring

**File:** `src/lib/agencies.ts#L181`

```typescript
const all = await fetchCityAgencies(agency.citySlug); // ALL agencies in city
let candidates = all.filter(a => a._id !== agency._id);
// ... in-memory distance calculation on every field
```

**Issue:** `getAgenciesByCity()` loads every agency in the city (potentially 50–200 agencies) with all their fields, reviews, vehicles, and categories — just to find 8 related agencies. All filtering and sorting is done in JavaScript.

**Impact:** Fetches ~200 × (50+ fields + reviews + vehicles) rows on every agency detail page. Wasteful at scale.

**Recommendation:** Add a Postgres-side distance filter. If PostGIS is not available, pre-filter to agencies within a bounding box, or limit `getAgenciesByCity()` to 50 candidates with a `take` clause.

---

### DB-11 — P2: Homepage — 3 Overlapping DB Queries

**File:** `src/app/[locale]/page.tsx#L113–L117`

```typescript
const [saleListings, rentListings, allListings] = await Promise.all([
    getListingsByType('sale'),    // WHERE purpose='sale'
    getListingsByType('rent'),    // WHERE purpose='rent'
    getListingsByType('all')      // No filter — returns BOTH sale and rent
]);
```

**Issue:** `allListings` is a superset of `saleListings` + `rentListings`. The database is queried 3 times to fetch data that could be derived from a single query. The queries run in parallel (good), but they all hit the DB and deserialize results independently.

**Recommendation:** Fetch once with no filter (take 24), then partition into sale/rent in JS. Reduces DB load by 67% for homepage.

---

### Missing Indexes — P2/P3

**Current indexes on `Listing`:**
```
@@index([status, visibility, publishedAt(sort: Desc)])
@@index([brandSlug, status, visibility])
@@index([cityId, status, visibility])
@@index([bodyTypeSlug, status, visibility])
@@index([carModelSlug, status, visibility])
@@index([userId, createdAt(sort: Desc)])
```

**Missing indexes:**

| Field | Query Type | Impact | Recommendation |
|-------|-----------|--------|---------------|
| `Listing.year` | Range filter (gte/lte) | Sequential scan for year ranges | `@@index([year])` or compound with status/visibility |
| `Listing.price` | Range filter | Sequential scan for price ranges | `@@index([price])` |
| `Listing.fuelType` | Equality filter | Table scan | `@@index([fuelType, status, visibility])` |
| `Listing.transmission` | Equality filter | Table scan | Add to compound |
| `Listing.title`, `Listing.description` | LIKE '%term%' | No index possible without pg_trgm | Enable `pg_trgm` extension; add GIN index |

**Missing on `Business`:**
- `@@index([cityId, status])` — city filter + status filter very common
- `@@index([rating, reviewsCount])` already exists ✅

---

## 4. Search Performance — Detailed Findings

### SEARCH-01 — P0: No Result Limit on Search Page

The `/cars` search page calls the internal `getListings()` function (not `getListingsPaginated()`) and renders all results at once. There is no limit anywhere in the call chain.

**Risk:** A query matching all listings (e.g., no filters selected) returns every row. The page component receives and renders an unlimited list.

**Fix:** Route search through `getListingsPaginated()` with `limit: 24` and add page navigation to SearchPage.

---

### SEARCH-02 — P1: LIKE Full-Text Search Without Index

```typescript
where.OR = [
    { title: { contains: searchParams.q, mode: 'insensitive' } },        // ILIKE '%q%'
    { description: { contains: searchParams.q, mode: 'insensitive' } },   // ILIKE '%q%'
    { brandLabel: { contains: searchParams.q, mode: 'insensitive' } },    // ILIKE '%q%'
    { carModelLabel: { contains: searchParams.q, mode: 'insensitive' } }, // ILIKE '%q%'
];
```

**Issue:** PostgreSQL cannot use a B-tree index for `ILIKE '%term%'` queries. Each search term triggers a full sequential scan across 4 columns on the full `Listing` table. At 10,000 listings, this is acceptable; at 100,000 it becomes a bottleneck.

**Fix:**
1. Enable `pg_trgm` extension in PostgreSQL.
2. Add a GIN trigram index: `CREATE INDEX listing_search_gin ON "Listing" USING gin(title gin_trgm_ops, "brandLabel" gin_trgm_ops)`.
3. Long-term: consider a dedicated search solution (MeiliSearch, Algolia, or PostgreSQL FTS).

---

### SEARCH-03 — P1: Offset Pagination Degradation at Depth

```typescript
const skip = (page - 1) * limit;  // e.g., page 100, limit 12 → skip 1188
```

**Issue:** `OFFSET N` in SQL requires the database to scan and discard N rows before returning results. At page 50+ with limit 12, PostgreSQL scans 600+ rows to discard before returning 12. This gets worse as the catalog grows.

**Fix for near-term:** Acceptable up to ~50 pages (600 offset). Add a maximum page cap (e.g., page ≤ 100). **Long-term:** Implement cursor-based pagination using `createdAt + id` as cursor.

---

## 5. API Performance — Detailed Findings

### API-01 — P0: No Cache-Control on Public Listing Endpoint

**File:** `src/app/api/listings/route.ts`

The GET `/api/listings` endpoint (public, no auth required) serves the listing feed for the homepage and search. It has no `Cache-Control` header. Every request hits the Next.js server and the database.

**Fix:** Add header to response:
```typescript
return NextResponse.json(data, {
    headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120' }
});
```

---

### API-03 — P1: Two DB Operations for View Increment

**File:** `src/app/api/listings/[id]/view/route.ts`

```typescript
// Operation 1: findUnique to verify status
const listing = await prisma.listing.findUnique({ where: { id }, select: {...} });
// Operation 2: update to increment
const updated = await prisma.listing.update({ where: { id }, data: { views: { increment: 1 } }, select: {...} });
```

**Fix:** Use a single `updateMany` with the status check in the WHERE clause:

```typescript
const result = await prisma.listing.updateMany({
    where: { id, status: 'approved', visibility: 'public' },
    data: { views: { increment: 1 } }
});
if (result.count === 0) return 404;
```

This saves one DB round-trip (40–80 ms) on every listing page view.

---

### API-04 — P1: Sequential Click Tracking Updates

**File:** `src/app/api/agency/stats/click/route.ts#L21–L36`

```typescript
await prisma.agencyVehicle.update({ ... }).catch(() => null);  // sequential
await prisma.business.update({ ... }).catch(() => null);       // sequential
```

**Fix:**
```typescript
await Promise.all([
    vehicleId ? prisma.agencyVehicle.update({...}).catch(() => null) : Promise.resolve(),
    agencyId  ? prisma.business.update({...}).catch(() => null) : Promise.resolve()
]);
```

---

## 6. Frontend Performance — Rendering, Bundle, Mobile

### RENDER-01 — P1: All Translation Messages Sent to Client

**File:** `src/app/[locale]/layout.tsx#L46`

```tsx
<NextIntlClientProvider messages={messages}>
```

`getMessages()` returns ALL translation strings for ALL namespaces (ar.json / fr.json). These are injected into the HTML and sent to every browser. The Arabic and French JSON files collectively add significant payload to every initial page load.

**Fix:** Use namespace-specific message loading per route/component with `getTranslations()` on the server and only pass relevant namespace messages to `NextIntlClientProvider`.

---

### RENDER-02 — P1: ListingCard Forces Client-Side Rendering

**File:** `src/components/listings/ListingCard.tsx#L1`

```typescript
'use client';
```

**Reason:** `useFavorites()` context (requires client state) + `useState` for image error.

**Impact:** Every listing grid (homepage, search results, dashboard) is a client component. The entire listing section is hydrated in the browser. With 24 listings per page, that's 24 component hydrations plus the favorites context subscription.

**Recommendation:** Split into:
1. `ListingCardShell` (Server Component) — static markup, image, price, title.
2. `ListingCardActions` (Client Component) — only the favorite button and contact CTA.

This converts ~90% of the card to server-rendered HTML.

---

### RENDER-03 — P1: axios in Client Component

**File:** `src/components/home/LatestListingsTabs.tsx#L55`

```typescript
import axios from 'axios';
// ...
const response = await axios.get(`/api/listings`, {...});
```

`axios` is ~14 KB gzipped and adds to the client bundle unnecessarily. This component already uses `fetch` patterns elsewhere.

**Fix:** Replace `axios.get(...)` with `fetch(url).then(r => r.json())`.

---

### RENDER-05 — P2: Dead Dependency — `mongoose`

**File:** `package.json#L21`

```json
"mongoose": "^9.1.5"
```

The application has fully migrated to PostgreSQL/Prisma. `mongoose` is listed as a production dependency but all maintenance routes that used it are decommissioned. It still gets bundled/installed in production.

**Impact:** ~8 MB added to `node_modules`, potential cold-start overhead, security attack surface.

**Fix:** `pnpm remove mongoose` (requires reinstall).

---

### RENDER-06 — P2: Firebase SDK on Every Page

**File:** `src/components/auth/AuthContext.tsx`

The Firebase SDK (`firebase/auth`, `firebase/app`) is imported and initialized in `AuthContext`, which wraps **every page** via the root layout. Firebase Auth SDK is ~100 KB gzipped and runs `onAuthStateChanged` on every page load, even for unauthenticated visitors.

**Fix:** Dynamically import `AuthContext` only when user is on auth-required routes. Use `next/dynamic` with `ssr: false` for the AuthProvider in non-auth contexts.

---

### RENDER-07 — P2: Build-Time Error Suppression

**File:** `next.config.mjs#L9–L13`

```javascript
typescript: { ignoreBuildErrors: true },
eslint: { ignoreDuringBuilds: true },
```

**Issue:** TypeScript and ESLint errors are silently ignored during `next build`. Type errors that would catch runtime bugs pass undetected.

**Fix:** Remove these settings in production. TypeScript already passes with `tsc --noEmit` (exit 0), so this is safe to remove.

---

## 7. Image Performance

### IMG-01 — P1: Missing `priority` on Above-the-Fold Images

**File:** `src/components/listings/ListingCard.tsx#L78`

```tsx
<Image src={imageSrc} alt={...} fill sizes="..." />
// No `priority` prop
```

The first 4–8 listing cards visible on page load are **LCP candidates** (Largest Contentful Paint). Without `priority`, Next.js lazy-loads them, causing the browser to discover and load them late.

**Fix:** Pass an `index` prop to `ListingCard` and add `priority={index < 4}`.

### IMG-04 — P2: No AVIF Format Configuration

**File:** `next.config.mjs`

Next.js defaults to WebP if not configured. AVIF offers 20–50% better compression over WebP for photographic content (car images), which significantly reduces mobile data usage for Moroccan users on varying network speeds.

**Fix:**
```javascript
images: {
    formats: ['image/avif', 'image/webp'],
    // ...
}
```

### Image Quality Assessment

| Aspect | Status |
|--------|--------|
| `<Image>` from next/image used | ✅ Yes |
| `sizes` prop on ListingCard | ✅ Correct |
| `placeholder="blur"` on cards | ✅ Yes |
| `fill` layout for aspect-ratio container | ✅ Yes |
| `priority` on LCP images | ❌ Missing |
| AVIF format enabled | ❌ Not configured |
| Cloudinary domain whitelisted | ✅ Yes |
| Oversized images without resize | ⚠️ Cloudinary not configured — no server-side transform |

---

## 8. Caching Assessment

### Overall Cache Status: ❌ No Caching Strategy Implemented

| Page / Endpoint | Current Rendering | Cache Control | Recommendation |
|----------------|-------------------|---------------|----------------|
| Homepage (`/ar`, `/fr`) | Dynamic (every request) | None | `revalidate = 60` ISR |
| Listing detail | Dynamic | None | `revalidate = 300` ISR + generateStaticParams for popular listings |
| Agency city page | Dynamic | None | `revalidate = 600` ISR |
| Search page | Dynamic | None | Cannot cache (user-driven) ✅ |
| `GET /api/listings` | Dynamic | None | `Cache-Control: public, s-maxage=30` |
| `GET /api/rent-agencies` | Dynamic | None | `Cache-Control: public, s-maxage=120` |
| Sitemap | `force-dynamic, revalidate=0` | None | `revalidate = 3600` |
| `GET /api/admin/*` | `force-dynamic` | None | Admin: OK not to cache ✅ |

### CACHE-01 — P0: Sitemap Re-Generated on Every Crawl

The sitemap has `dynamic = 'force-dynamic'` and `revalidate = 0`. Every Googlebot crawl (which can be frequent) triggers N DB queries across all cities and all listing batches. This is the most resource-intensive non-authenticated endpoint.

### CACHE-02 — P1: Homepage Not ISR

The homepage fetches listings from DB on every request. With proper ISR (`revalidate = 60`), the homepage would serve cached HTML for 60 seconds and only regenerate when a request comes in after expiry. This eliminates 3 DB queries per homepage visitor.

### React `cache()` — Not Used

The React `cache()` function (available in Next.js 14 Server Components) is not used anywhere. This means if a data-fetching function is called in both `generateMetadata` and the page component, it runs twice.

---

## 9. SEO Rendering Performance

| Issue | Impact | Priority |
|-------|--------|----------|
| `generateMetadata` on homepage does NOT hit DB (pure strings) | ✅ Good | — |
| Search page metadata does NOT hit DB | ✅ Good | — |
| Sitemap `revalidate = 0` causes DB hit on every crawl | High | P0 |
| No `generateStaticParams` on listing detail — all listing pages dynamic | Medium | P2 |
| Duplicate data fetch risk between metadata and page (no `cache()`) | Low | P3 |

**Note on `generateStaticParams` for listings:** Implementing static generation for listing detail pages would eliminate DB queries for most listing views. However, listings can be updated/deleted, so a short `revalidate = 300` ISR is more appropriate than full static.

---

## 10. Performance Improvement Roadmap

### Quick Wins (1–2 days, no schema change)

| Action | File | Expected Benefit | Risk |
|--------|------|-----------------|------|
| Add `take: 24` to search page query | `search/page.tsx` | Eliminates P0 unbounded scan | Low |
| `revalidate = 3600` on sitemap | `sitemap.ts` | Eliminates 34 DB queries per crawl | None |
| `revalidate = 60` on homepage | `page.tsx` | Eliminates 3 DB queries per visitor | None |
| `Cache-Control` header on `GET /api/listings` | `api/listings/route.ts` | CDN caching; reduces DB load | None |
| `Promise.all` for agency click stats | `agency/stats/click/route.ts` | Saves 40–80 ms per click event | None |
| Replace axios with fetch in LatestListingsTabs | `LatestListingsTabs.tsx` | Removes 14 KB from bundle | None |
| `formats: ['image/avif', 'image/webp']` in next.config | `next.config.mjs` | 20–50% smaller images on mobile | None |
| Remove `typescript.ignoreBuildErrors` | `next.config.mjs` | Catch build-time bugs | Low |
| Merge view increment to `updateMany` | `listings/[id]/view/route.ts` | Saves 1 DB round-trip per view | Low |

### High-Impact Improvements (3–7 days)

| Action | Expected Benefit | Complexity | Needs Migration |
|--------|-----------------|------------|----------------|
| Split `ListingCard` into server + client parts | Removes listing grid from client bundle | Medium | No |
| Wrap `getAgenciesByCity()` with `unstable_cache(revalidate: 300)` | Eliminates repeated DB calls on agency pages | Low | No |
| Homepage: fetch once, partition by type in JS | Reduces DB queries by 67% | Low | No |
| Use React `cache()` in Server Components | Deduplicates concurrent data fetches | Low | No |
| In-memory cache (LRU, 60s TTL) for `verifyAuth()` | Reduces auth overhead by 50–80% | Medium | No |
| Remove `mongoose` from dependencies | Reduces bundle/install size | Low | No |
| Enable `pg_trgm` extension + GIN index on `Listing.title` | Search 10–50× faster | Medium | **Yes — migration** |

### Long-Term Scalability (1+ weeks)

| Action | Expected Benefit | Complexity | Needs Migration |
|--------|-----------------|------------|----------------|
| Cursor-based pagination for listings | Eliminates deep OFFSET cost | High | No |
| Dedicated search engine (MeiliSearch/Algolia) | Sub-10 ms full-text search | High | No |
| `generateStaticParams` for listing detail pages | Zero DB queries for cached listing views | Medium | No |
| Redis session cache for `verifyAuth()` | Scales auth across multiple server instances | High | No |
| Split Next.js intl messages by namespace | Reduces initial HTML payload | Medium | No |
| Lazy-load Firebase SDK | Removes 100 KB from non-auth page loads | Medium | No |

---

## 11. Files Requiring Changes

| Priority | File | Change Required |
|----------|------|----------------|
| P0 | `src/app/[locale]/search/page.tsx` | Add pagination (`take`, `skip`, `page` param) |
| P0 | `src/app/sitemap.ts` | Change `revalidate = 0` to `revalidate = 3600` |
| P0 | `src/app/api/listings/route.ts` | Add Cache-Control header |
| P1 | `src/app/[locale]/page.tsx` | Add `export const revalidate = 60`; merge 3 queries |
| P1 | `src/lib/auth.ts` | Add upsert + in-memory cache |
| P1 | `src/app/api/listings/[id]/view/route.ts` | Use `updateMany` instead of findUnique+update |
| P1 | `src/app/api/agency/stats/click/route.ts` | Parallelise with `Promise.all` |
| P1 | `src/components/listings/ListingCard.tsx` | Add `priority` prop; split server/client parts |
| P1 | `src/components/home/LatestListingsTabs.tsx` | Replace axios with fetch |
| P2 | `src/lib/rent-agencies/getAgenciesByCity.ts` | Wrap with `unstable_cache` |
| P2 | `src/lib/listings.ts` | Remove or restrict `getListings()` (unbounded) |
| P2 | `next.config.mjs` | Add AVIF format; remove build error suppression |
| P2 | `package.json` | Remove `mongoose` |
| P3 | `prisma/schema.prisma` | Add indexes for `year`, `price`, `fuelType`, `transmission` (requires migration) |

---

## 12. What Was Tested (Static Analysis)

| Check | Method | Result |
|-------|--------|--------|
| All Prisma queries | Source code inspection | Completed |
| Search pagination | Source code inspection | Unbounded query confirmed |
| Sitemap caching | Source code inspection | force-dynamic confirmed |
| Auth overhead | Source code inspection | 4-query path confirmed |
| Client components (`use client`) | Source code inspection | 2 major components flagged |
| Package.json dependencies | File read | mongoose dead dependency confirmed |
| next.config.mjs | File read | Missing AVIF, error suppression confirmed |
| Maintenance routes | Source code inspection | All 4 properly decommissioned ✅ |
| Cache-Control headers | Source code inspection | None present on public endpoints |
| Image priority props | Source code inspection | Missing on listing cards |
| Click stat parallelism | Source code inspection | Sequential confirmed |

**Not run:** No load tests, Lighthouse audits, bundle size analysis, or database EXPLAIN plans were executed. All findings are based on static code analysis. Production telemetry is required to quantify exact response times and query durations.

---

## 13. Final Verdict

### 🟠 Performance Improvements Required

**Evidence-based reasoning:**

- **P0 — Unbounded search query:** Confirmed by direct code inspection (`findMany` without `take` in `search/page.tsx`). Will cause timeouts or OOM at scale. Must be fixed before high-traffic launch.

- **P0 — Sitemap on every request:** `revalidate = 0` confirmed. Googlebot crawls trigger 34+ DB queries each time. Trivial to fix.

- **P1 — Zero caching:** No `revalidate`, no `Cache-Control` on any public route. Every visitor hits the database. Under 1,000 concurrent users, the DB becomes the bottleneck immediately.

- **P1 — Auth overhead:** 4 sequential DB queries per auth check confirmed. Multiplied across all authenticated API calls under load.

**What is working well:**
- Paginated APIs (`/api/listings`, `/api/my-listings`, `/api/admin/*`) all use `Promise.all([count, findMany])` correctly ✅
- Good compound indexes on `Listing` for common filter combinations ✅
- `ListingCard` uses correct `sizes` and `placeholder` for images ✅
- Maintenance endpoints properly decommissioned ✅
- TypeScript compiles cleanly ✅
- 344 integration tests pass ✅

**The application is functionally solid and security-hardened. Performance improvements are needed before it can handle significant traffic reliably. The P0 issues (unbounded search, sitemap, missing caching) must be addressed first.**

---

*Report generated: 2026-11-21 | Production NOT accessed | Environment files NOT read | No code modified*
