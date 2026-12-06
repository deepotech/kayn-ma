# Production Budget Pages Error Audit

**Date:** 2026-12-06  
**Scope:** Read-only root-cause diagnosis of HTTP 500 errors on `/[locale]/cars/budget/[range]`  
**Status:** Diagnosis complete (no source files modified)

---

## 1. Executive Summary

All budget SEO pages on `https://www.cayn.ma`—across **both** locales (`ar` and `fr`), **all four** valid budget ranges (`under-50000`, `50000-100000`, `100000-200000`, `over-200000`), and even invalid budget slugs—return **HTTP 500 Internal Server Error**.

The root cause is **not** a 404, missing slug, middleware redirect loop, or Prisma/database failure. It is a **Next.js App Router rendering mode conflict (`DYNAMIC_SERVER_USAGE`)**:

1. [src/app/[locale]/cars/budget/[range]/page.tsx](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/%5Blocale%5D/cars/budget/%5Brange%5D/page.tsx#L43-L47) exports `generateStaticParams()` and omits `export const dynamic = 'force-dynamic'`.
2. Next.js therefore classifies `/[locale]/cars/budget/[range]` as a static/ISR dynamic route (confirmed in `.next/prerender-manifest.json` under `dynamicRoutes` with `"fallback": null`).
3. At request time, Next.js attempts on-demand static generation for the route. During rendering, the parent [src/app/[locale]/layout.tsx](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/%5Blocale%5D/layout.tsx#L36) calls `await getMessages()` from `next-intl/server`, which reads request headers (`headers()`) via [src/i18n.ts](file:///c:/Users/HP/Desktop/Kayn.ma/src/i18n.ts#L5-L17).
4. Reading `headers()` during static generation throws `Error` with `digest: 'DYNAMIC_SERVER_USAGE'`. Because the error occurs in `[locale]/layout.tsx` during the static render attempt, `[locale]/error.tsx` cannot catch it and Next.js falls back to the root `500` error page (`/_error`).

---

## 2. Actual Route & Supporting Files

| Role | File | Relevant Lines |
| :--- | :--- | :--- |
| Budget route | [src/app/[locale]/cars/budget/[range]/page.tsx](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/%5Blocale%5D/cars/budget/%5Brange%5D/page.tsx#L1-L133) | L18-L22 (non-standard exports), L22-L41 (`getBudgetListings`), L43-L47 (`generateStaticParams`), L49-L78 (`generateMetadata`), L80-L133 (`BudgetPage`) |
| Budget SEO helpers | [src/lib/seo/budget-seo.ts](file:///c:/Users/HP/Desktop/Kayn.ma/src/lib/seo/budget-seo.ts#L1-L128) | L8-L13 (`VALID_BUDGET_RANGES`), L25-L31 (`parseBudgetRange`), L102-L110 (`getBudgetRangeForPrice`) |
| Locale layout | [src/app/[locale]/layout.tsx](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/%5Blocale%5D/layout.tsx#L29-L37) | L36 (`const messages = await getMessages();`) |
| i18n request config | [src/i18n.ts](file:///c:/Users/HP/Desktop/Kayn.ma/src/i18n.ts#L5-L17) | L5-L6 (`getRequestConfig(async ({ requestLocale }) => ...)`) |
| Middleware | [src/middleware.ts](file:///c:/Users/HP/Desktop/Kayn.ma/src/middleware.ts#L15-L60) | L59 (`return intlMiddleware(request);`) |
| Next.js config | [next.config.mjs](file:///c:/Users/HP/Desktop/Kayn.ma/next.config.mjs#L6-L13) | L7 (`output: 'standalone'`), L11-L13 (`typescript: { ignoreBuildErrors: true }`) |

---

## 3. Live HTTP Status Verification

Tested directly against production (`https://www.cayn.ma`) on 2026-12-06:

| URL | HTTP Status |
| :--- | :---: |
| `https://www.cayn.ma/ar/cars/budget/under-50000` | `500` |
| `https://www.cayn.ma/ar/cars/budget/50000-100000` | `500` |
| `https://www.cayn.ma/ar/cars/budget/100000-200000` | `500` |
| `https://www.cayn.ma/ar/cars/budget/over-200000` | `500` |
| `https://www.cayn.ma/fr/cars/budget/under-50000` | `500` |
| `https://www.cayn.ma/fr/cars/budget/50000-100000` | `500` |
| `https://www.cayn.ma/fr/cars/budget/100000-200000` | `500` |
| `https://www.cayn.ma/fr/cars/budget/over-200000` | `500` |
| `https://www.cayn.ma/ar/cars/budget/invalid-slug` | `500` |
| `https://www.cayn.ma/ar/cars/city/casablanca` (control) | `200` |
| `https://www.cayn.ma/ar/cars/brand/dacia` (control) | `200` |
| `https://www.cayn.ma/ar/cars/city/invalid-slug-xyz` (control) | `404` |

**Scope:** The issue affects **all** budget pages (both `ar` and `fr`, all 4 ranges, and invalid slugs).

---

## 4. Exact Exception & Build/Log Evidence

### Production Railway Logs
`railway logs --lines 100` returned `Unauthorized. Please login with railway login`, so remote Railway container logs could not be fetched directly.

### Local Reproduction Against `.next/standalone/server.js` (Next.js 14.2.35)
Running the existing production standalone build (`.next/standalone/server.js`) with `x-forwarded-proto: https` reproduced the exact behavior:
- `GET /ar/cars/budget/50000-100000` -> `500`
- `GET /ar/cars/budget/invalid-slug` -> `500`
- `GET /ar/cars/city/casablanca` -> `200`

Exact server stderr output from Next.js 14.2.35:
```text
 ⨯ [Error: An error occurred in the Server Components render. The specific message is omitted in production builds to avoid leaking sensitive details. A digest property is included on this error instance which may provide additional details about the nature of the error.] {
  digest: 'DYNAMIC_SERVER_USAGE'
}
```

### Additional Build/Typecheck Finding (`npx tsc --noEmit`)
Running `npx tsc --noEmit` against the generated `.next/types` fails on [src/app/[locale]/cars/budget/[range]/page.tsx](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/%5Blocale%5D/cars/budget/%5Brange%5D/page.tsx#L18-L22):
```text
.next/types/app/[locale]/cars/budget/[range]/page.ts(8,13): error TS2344: Type 'OmitWithTag<typeof import("C:/Users/HP/Desktop/Kayn.ma/src/app/[locale]/cars/budget/[range]/page"), "default" | "metadata" | "config" | "generateStaticParams" | "revalidate" | "dynamic" | ... 7 more ... | "generateViewport", "">' does not satisfy the constraint '{ [x: string]: never; }'.
    Property 'VALID_RANGES' is incompatible with index signature.
      Type 'readonly ["under-50000", "50000-100000", "100000-200000", "over-200000"]' is not assignable to type 'never'.
```
This is caused by exporting non-Next.js symbols (`VALID_RANGES`, `parseRange`, `getBudgetTitle`, `getBudgetDescription`, `getBudgetListings`) from a `page.tsx` file. It was hidden during `next build` because [next.config.mjs](file:///c:/Users/HP/Desktop/Kayn.ma/next.config.mjs#L11-L13) sets `typescript: { ignoreBuildErrors: true }`. (While this breaks TypeScript validation, the runtime 500 is specifically caused by `DYNAMIC_SERVER_USAGE`.)

---

## 5. Investigation Checklist Summary

1. **Budget slugs vs. route handling:** `VALID_BUDGET_RANGES` in [src/lib/seo/budget-seo.ts](file:///c:/Users/HP/Desktop/Kayn.ma/src/lib/seo/budget-seo.ts#L8-L13) (`under-50000`, `50000-100000`, `100000-200000`, `over-200000`) matches `parseBudgetRange`, `src/app/sitemap.ts`, `src/components/seo/InternalLinks.tsx`, and `BudgetPage` (`isValidBudgetRange`). No slug mismatch.
2. **Locale routing & middleware:** `src/middleware.ts` delegates `/ar/...` and `/fr/...` to `next-intl` middleware (`locales: ['ar', 'fr']`, `localePrefix: 'always'`). Control routes (`/ar/cars/city/casablanca`, `/ar/cars/brand/dacia`) return `200`, confirming middleware and `[locale]` routing work normally.
3. **Prisma queries:** `getBudgetListings` in [src/app/[locale]/cars/budget/[range]/page.tsx](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/%5Blocale%5D/cars/budget/%5Brange%5D/page.tsx#L22-L41) executes `prisma.listing.findMany({ where: { price: priceQuery, status: 'approved', visibility: 'public' }, orderBy: { price: 'asc' }, take: 30 })` wrapped in `try/catch`. Moreover, `/ar/cars/budget/invalid-slug` returns `500` even though `isValidBudgetRange` would call `notFound()` before any Prisma query—proving Prisma is not the cause.
4. **Route segment config comparison:** Every other dynamic SEO route under `src/app/[locale]/cars/` (`cars/page.tsx`, `cars/city/[city]/page.tsx`, `cars/brand/[brand]/page.tsx`, `cars/brand/[brand]/city/[city]/page.tsx`, `cars/brand/[brand]/[model]/page.tsx`) declares `export const dynamic = 'force-dynamic';` and does **not** export `generateStaticParams`. Only `cars/budget/[range]/page.tsx` exports `generateStaticParams()` without `export const dynamic = 'force-dynamic'`.

---

## 6. Root Cause (Confirmed Facts vs. Hypotheses)

### Confirmed Facts
- All 8 valid budget URLs (`ar` and `fr`) and invalid budget slugs return HTTP `500` in production and in local `.next/standalone/server.js`.
- Local `.next/standalone/server.js` logs `digest: 'DYNAMIC_SERVER_USAGE'` for `/ar/cars/budget/50000-100000` and `/ar/cars/budget/invalid-slug`.
- `src/app/[locale]/cars/budget/[range]/page.tsx` exports `generateStaticParams()` and has no `export const dynamic = 'force-dynamic'`.
- `.next/prerender-manifest.json` registers `/[locale]/cars/budget/[range]` under `dynamicRoutes` for static/ISR rendering.
- `src/app/[locale]/layout.tsx` calls `await getMessages()`, which invokes `next-intl` `getRequestConfig` (`requestLocale` -> `headers()`).
- `src/app/[locale]/cars/budget/[range]/page.tsx` also exports invalid page symbols (`VALID_RANGES`, `parseRange`, `getBudgetTitle`, `getBudgetDescription`, `getBudgetListings`), failing `tsc --noEmit` (masked by `ignoreBuildErrors: true`).

### Hypotheses
- Because `railway logs` could not be accessed without CLI login, the exact remote container log line on Railway was not directly read; however, the identical `.next` build architecture (`next@14.2.35`, `output: 'standalone'`) and identical `500` behavior across valid and invalid slugs strongly indicate the exact same `DYNAMIC_SERVER_USAGE` exception is occurring in production.

---

## 7. Relation to Phase 4A.1 vs. Earlier Changes

- **Not caused by Phase 4A.1 code logic:** Phase 4A.1 (`SEO_PHASE4A1_IMPLEMENTATION_REPORT.md`) only added `getBudgetRangeForPrice` and `getBudgetShortLabel` to `src/lib/seo/budget-seo.ts` and rendered contextual `<Link href="/cars/budget/...">` links on listing detail pages (`ListingDetail.tsx`). Those links exposed the pre-existing broken budget route to users.
- **Pre-existing / earlier route configuration issue:** `generateStaticParams()` without `export const dynamic = 'force-dynamic'` has been in `src/app/[locale]/cars/budget/[range]/page.tsx` since the initial commit (`8c78703`), and remained through `f7f89c2` and `c30b946`. Unlike `city/[city]/page.tsx` and `brand/[brand]/page.tsx` (which use `export const dynamic = 'force-dynamic'`), `budget/[range]/page.tsx` was never switched to `force-dynamic`, and `c30b946` additionally introduced invalid named exports (`VALID_RANGES`, `parseRange`, `getBudgetTitle`, `getBudgetDescription`, `getBudgetListings`) into `page.tsx`.

---

## 8. Minimal Recommended Fix (Do Not Implement Yet)

In [src/app/[locale]/cars/budget/[range]/page.tsx](file:///c:/Users/HP/Desktop/Kayn.ma/src/app/%5Blocale%5D/cars/budget/%5Brange%5D/page.tsx):

1. **Force dynamic SSR** (matching `city/[city]/page.tsx` and `brand/[brand]/page.tsx`):
   - Add `export const dynamic = 'force-dynamic';`
   - Remove `export async function generateStaticParams()` (since `[locale]` is dynamic and `RootLayout` uses `getMessages()`/`headers()`).
2. **Remove invalid `page.tsx` exports** so `npx tsc --noEmit` passes cleanly:
   - Remove `export` from `VALID_RANGES`, `parseRange`, `getBudgetTitle`, `getBudgetDescription`, and `getBudgetListings` (keep `getBudgetListings` as a module-private `const` and import helpers directly from `@/lib/seo/budget-seo`).
