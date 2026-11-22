# Cayn.ma — Comprehensive SEO Audit Report

**Date:** 2026-11-21  
**Auditor:** Antigravity (READ-ONLY, no production access)  
**Scope:** Full codebase audit — no live crawl, no Search Console data, no external tools  
**Previous phases completed:** Data Layer, Functional, Security, P0 Performance, P1 Performance

---

## 1. Executive Summary

Cayn.ma has solid URL architecture and a strong foundation of localized landing pages, structured data, and ISR caching. However, **several confirmed issues actively suppress organic reach**: internal links from SEO components route to `noindex` pages (wasting equity), missing OG/Twitter images degrade social sharing, a deprecated route is live and unprotected, and multiple high-value pages are missing canonical and hreflang tags. Structured data bugs cause all live listings to appear as `SoldOut` to Google. These are real, code-confirmed problems — not speculative.

**Overall Verdict: PARTIALLY READY**  
The site can be crawled and indexed, but ranking potential is significantly limited by the confirmed issues below. Several pages qualify as SEO P0 blockers.

---

## 2. Scorecard

| Category | Score | Notes |
|---|---|---|
| Technical SEO | 65/100 | Good robots.txt, broken internal linking equity |
| Indexability | 72/100 | Most pages indexable; `_deprecated_id` and `consent/[token]` unprotected |
| Sitemap | 60/100 | Missing budget, direct, and brand+city combo pages |
| Canonical Tags | 68/100 | Several pages missing; rent-agencies landing has none |
| International SEO (hreflang) | 71/100 | Mixed `ar`/`ar-MA` codes; no `x-default` on some pages |
| Metadata (title/description/OG) | 58/100 | Multiple pages return only `{ title }`; missing OG images |
| Structured Data | 52/100 | Wrong `@type`, availability always `SoldOut`, URL mismatch |
| Internal Linking | 55/100 | SEO components link to `noindex` search page instead of canonical pages |
| Content Quality | 70/100 | Good SEO guide strategy; some pages need uniqueness verification |
| URL Architecture | 75/100 | Clean hierarchy; deprecated route pollutes namespace |
| Performance SEO | 74/100 | P0/P1 fixes done; `force-dynamic` on SEO landing pages |

**Overall: 65/100**

---

## 3. All Findings

### CRITICAL (SEO-CRIT)

| ID | Severity | Category | File | Line | Current Behavior | SEO Impact | Root Cause | Recommended Fix | Code Change | External Verification |
|---|---|---|---|---|---|---|---|---|---|---|
| SEO-CRIT-01 | CRITICAL | Metadata / Social | `src/app/[locale]/page.tsx`, `src/app/[locale]/sell-car/page.tsx` | L89, L102, L47, L58 | `og:image` and `twitter:image` reference `/og-image.jpg`, `/twitter-image.jpg`, `/logo.png` — these files do NOT exist in `public/` | Every shared link on social media renders no preview image; reduces CTR from social; affects WhatsApp/Facebook link sharing critical for Moroccan market | Image files were never created or were lost | Create `public/og-image.jpg` (1200×630), `public/twitter-image.jpg` (1200×630), `public/logo.png` (512×512) for Cayn.ma brand | No code change — asset creation only | Verify with Open Graph Debugger after deploy |
| SEO-CRIT-02 | CRITICAL | Internal Linking | `src/components/seo/InternalLinks.tsx` | L55 | Brand links: `` href={`/search?brand=${brand.name}`} `` — routes to `/search` which is `noindex, nofollow` | All PageRank flowing through SEO brand links is discarded; canonical brand pages (`/cars/brand/[id]`) receive no internal equity | Developer used search params route instead of canonical brand pages | Change to `` href={`/cars/brand/${brand.id}`} `` | Yes | Verify brand link destinations via crawl |
| SEO-CRIT-03 | CRITICAL | Internal Linking | `src/components/layout/Footer.tsx` | L62 | City links: `` href={`/cars?city=${city.slug}`} `` — routes to `/cars` with query param, NOT to canonical city pages at `/cars/city/[slug]` | Footer appears on every page; city links pass zero equity to canonical city SEO landing pages | Footer links pre-date the canonical city page routes | Change to `` href={`/cars/city/${city.slug}`} `` | Yes | Verify city link destinations via crawl |
| SEO-CRIT-04 | CRITICAL | Indexability | `src/app/[locale]/cars/_deprecated_id/page.tsx` | L1–70 | Route is live, uses MongoDB `Listing.findById` (old data model), no `noindex`, no canonical, no redirect | Googlebot may index `/[locale]/cars/_deprecated_id/[id]` which returns broken or empty content; creates duplicate/broken URL namespace | Old route was not removed or protected after migration | Add `export const metadata = { robots: { index: false, follow: false } }` OR delete the route and add a 301 redirect to current listing URLs | Yes | Check GSC for existing indexation of `_deprecated_id` URLs |

### HIGH (SEO-HIGH)

| ID | Severity | Category | File | Line | Current Behavior | SEO Impact | Root Cause | Recommended Fix | Code Change | External Verification |
|---|---|---|---|---|---|---|---|---|---|---|
| SEO-HIGH-01 | HIGH | Metadata / i18n | `src/app/[locale]/rent-agencies/page.tsx` | L6–9 | `title: 'Car Rental Agencies in Morocco'` hardcoded in English; no `description` localization; no `canonical`; no `hreflang`; no JSON-LD | High-value rent-agencies landing page cannot rank for Arabic or French queries; no international SEO signal | Metadata was never localized when the page was built | Add full `generateMetadata` with locale-aware title/description, `alternates.canonical`, `alternates.languages`, and an `ItemList` JSON-LD | Yes | Verify in Search Console after deploy |
| SEO-HIGH-02 | HIGH | Branding / Metadata | `src/app/[locale]/rent-agencies/[city]/[slug]/page.tsx` | L44, L58, L98 | `siteName: 'Kayn.ma'` (K, not C) used in OG metadata and title format `\| Kayn.ma` | Brand inconsistency; crawlers and social cards show wrong brand name | Copy-paste error or early draft of the brand name | Replace all occurrences of `'Kayn.ma'` with `'Cayn.ma'` in this file | Yes | Check GSC rich results / social debugger |
| SEO-HIGH-03 | HIGH | Metadata / Sitemap | `src/app/[locale]/cars/budget/[range]/page.tsx` | L26–29 | `generateMetadata` returns only `{ title }` — no `description`, `canonical`, `hreflang`, `openGraph`; pages absent from sitemap | Budget pages (`/cars/budget/moins-de-100000`) have no indexing signals; Google cannot determine their relation to other locales | Metadata was never completed for this page type | Add full `generateMetadata` with canonical, hreflang, OG; add budget URLs to `sitemap-utils.ts` | Yes | None |
| SEO-HIGH-04 | HIGH | Metadata / Sitemap | `src/app/[locale]/cars/direct/page.tsx` | L31–35 | Returns only `{ title }` — no `description`, `canonical`, `hreflang`, `openGraph`; absent from sitemap | Direct seller page cannot be properly indexed or linked across locales | Metadata never completed | Add full metadata and add to sitemap | Yes | None |
| SEO-HIGH-05 | HIGH | Structured Data | `src/app/[locale]/page.tsx` | L131, L141, L142 | Homepage JSON-LD (`WebSite`, `Organization`) uses `https://cayn.ma` (non-www) while canonical is `https://www.cayn.ma/${locale}` | Google may treat `cayn.ma` and `www.cayn.ma` as different entities in structured data; weakens Knowledge Graph signals | Base URL mismatch between JSON-LD and canonical | Change all JSON-LD URLs from `https://cayn.ma` to `https://www.cayn.ma` | Yes | Validate with Rich Results Test after deploy |
| SEO-HIGH-06 | HIGH | i18n | `src/app/[locale]/page.tsx` | L77–78 | Homepage hreflang uses `'ar'` and `'fr'` language codes | Inconsistent with the rest of the site which correctly uses `'ar-MA'` / `'fr-MA'`; Google may misinterpret geo-targeting | Oversight during homepage metadata authoring | Change to `'ar-MA'` and `'fr-MA'` | Yes | Validate hreflang via GSC International Targeting |
| SEO-HIGH-07 | HIGH | i18n | `src/app/[locale]/rent-agencies/[city]/page.tsx`, `rent-agencies/[city]/[slug]/page.tsx` | L48–50, L49–50, L87–88 | hreflang codes `'ar'` / `'fr'` instead of `'ar-MA'` / `'fr-MA'` | Wrong language-region targeting; rent-agencies pages may not receive Moroccan geo-targeting signals | Copy-paste from an older template | Change all `'ar'` → `'ar-MA'` and `'fr'` → `'fr-MA'` in these files | Yes | Validate via GSC International Targeting |
| SEO-HIGH-08 | HIGH | i18n | `src/app/[locale]/rent-agencies/[city]/[slug]/[vehicleSlug]/page.tsx` | L52–55 | Declares `ar` and `fr` hreflang but no `x-default` | Google cannot determine preferred locale for non-AR/FR crawlers | Missing `x-default` hreflang entry | Add `x-default` pointing to `fr` or the canonical URL | Yes | None |
| SEO-HIGH-09 | HIGH | Structured Data | `src/components/listings/ListingDetail.tsx` | L85 | `'@type': isRent ? 'Product' : 'Vehicle'` | Rental listings use `Product` which is wrong schema type; Google may not trigger vehicle-specific rich results for either type | Schema type was not carefully matched to listing purpose | Use `'@type': 'Car'` for sale listings; for rentals consider `Vehicle` with `offers` using `Rental` | Yes | Validate with Rich Results Test |
| SEO-HIGH-10 | HIGH | Structured Data | `src/components/listings/ListingDetail.tsx` | L96 | `availability: l.status === 'active' ? 'InStock' : 'SoldOut'` — but live listings have status `'approved'`, not `'active'` | ALL live listings are reported as `SoldOut` to Google — structured data contradicts page content | Status field value mismatch; `'active'` is not the live status | Change condition to `l.status === 'approved'` | Yes | Validate with Rich Results Test; check GSC for structured data errors |
| SEO-HIGH-11 | HIGH | Performance SEO | `src/app/[locale]/cars/page.tsx`, `cars/brand/[brand]/page.tsx`, `cars/city/[city]/page.tsx`, `cars/brand/[brand]/city/[city]/page.tsx`, `rent-agencies/[city]/page.tsx`, `rent-agencies/[city]/[slug]/page.tsx` | L11, L11, L13, L11, L13, L19 | `export const dynamic = 'force-dynamic'` on all major SEO landing pages | Pages re-render on every crawler request; no ISR caching; slower TTFB for Googlebot; wastes server resources | Possibly set during development; never switched to ISR | Replace `force-dynamic` with `export const revalidate = 3600` (or appropriate interval); use ISR | Yes | Monitor TTFB in GSC Core Web Vitals |
| SEO-HIGH-12 | HIGH | Metadata | `src/app/[locale]/about/page.tsx` | — | Returns `{ title, description }` only — no `canonical`, no `hreflang`, not in alternates | About page cannot be properly localized; Google may treat `/ar/about` and `/fr/about` as separate unrelated pages | Metadata never completed | Add `alternates.canonical` and `alternates.languages` | Yes | None |

### MEDIUM (SEO-MED)

| ID | Severity | Category | File | Line | Current Behavior | SEO Impact | Root Cause | Recommended Fix | Code Change | External Verification |
|---|---|---|---|---|---|---|---|---|---|---|
| SEO-MED-01 | MEDIUM | Indexability | `src/app/[locale]/consent/[token]/page.tsx` | L1–35 | No `noindex` directive; token-based consent/OTP pages are publicly crawlable | Google may index unique token URLs; creates infinite URL space crawl trap | No robots directive was added for this route | Add `export const metadata = { robots: { index: false, follow: false } }` | Yes | None |
| SEO-MED-02 | MEDIUM | Sitemap | `src/lib/sitemap-utils.ts` | — | Sitemap includes top-5 cities × top-7 brands only (single-dimension); `/cars/budget/[range]`, `/cars/direct`, and all `/cars/brand/[brand]/city/[city]` combination pages are absent | Google is not directed to discover important SEO landing pages; they may be found eventually but slower | Sitemap was built for initial launch, never expanded | Add budget ranges, `/cars/direct`, and top brand+city combos to sitemap-utils | Yes | Verify via GSC Coverage after deploy |
| SEO-MED-03 | MEDIUM | Metadata | `src/app/[locale]/about/page.tsx`, `terms/page.tsx`, `privacy/page.tsx`, `contact/page.tsx` | — | Pages in sitemap but have no `canonical` or `hreflang` in their metadata | Duplicate content risk between `/ar/` and `/fr/` versions; no cross-locale linking | Metadata never completed for utility pages | Add `alternates.canonical` and `alternates.languages` to all utility pages | Yes | None |
| SEO-MED-04 | MEDIUM | Indexability | `src/app/[locale]/dashboard/**`, `src/app/[locale]/admin/**` | — | Full client components (`'use client'`) with no `noindex` directive | While content is behind authentication and unlikely to be indexed, explicit `noindex` is best practice | No explicit robots control | Add `noindex` to dashboard and admin layout or page metadata | Yes | Check GSC for accidental indexation |
| SEO-MED-05 | MEDIUM | Rendering | `src/components/seo/SeoHeader.tsx` | L1 | `'use client'` directive — entire breadcrumb component renders client-side | Visual breadcrumb navigation may not be parsed by Googlebot during initial HTML render | Was marked `'use client'` for interactivity that may not require it | Convert to Server Component; breadcrumb structured data (JSON-LD) is already server-rendered in page components, so this only affects visual breadcrumb | Yes | Validate in GSC Rich Results Test |
| SEO-MED-06 | MEDIUM | Rendering | `src/components/seo/InternalLinks.tsx` | L1 | `'use client'` — internal SEO link block renders client-side | Important internal links for brand/city equity may not be in initial HTML | Probably added for state/interaction that could be removed | Convert to Server Component | Yes | Verify via crawl / `curl` raw HTML |
| SEO-MED-07 | MEDIUM | Metadata | `src/app/[locale]/register-agency/page.tsx` | L1 | Entire page is `'use client'` with no `export const metadata` and no server wrapper | No metadata at all — no title in `<head>`, no canonical, no description | Client-only page with no server metadata | Wrap in a server layout segment or add a separate `generateMetadata` export from a server component | Yes | None |

### LOW (SEO-LOW)

| ID | Severity | Category | File | Line | Current Behavior | SEO Impact | Root Cause | Recommended Fix | Code Change | External Verification |
|---|---|---|---|---|---|---|---|---|---|---|
| SEO-LOW-01 | LOW | Internal Linking | `src/components/seo/SeoHeader.tsx` | L28–33 | Breadcrumb links use bare `<a href>` instead of `<Link>` from `@/navigation` | Links won't automatically receive locale prefix; may cause 307 middleware redirects | Used plain HTML anchor in a client component | Replace `<a href={...}>` with `<Link href={...}>` from `@/navigation` | Yes | None |
| SEO-LOW-02 | LOW | URL / Redirect | `src/components/listings/ListingDetail.tsx` | — | Breadcrumb links to `/cars/${brandSlug}` are routed through `[...slug]` catchall which then redirects via `parseSeoSlugs` | Extra redirect hop before landing on brand page; minor crawl budget waste | Breadcrumb uses raw brand slug path | Link directly to `/cars/brand/${brandId}` | Yes | None |
| SEO-LOW-03 | LOW | Redirect | `src/components/layout/Header.tsx` | L60 | Search form action is `/cars` without locale prefix — triggers 307 middleware redirect | Minor crawl budget waste; small UX delay | Form was built without locale-aware action | Use locale-prefixed path `/${locale}/cars` for the form action | Yes | None |
| SEO-LOW-04 | LOW | Rendering | `src/app/[locale]/cars/page.tsx` and similar | — | `BrandSection` on homepage correctly links to `/cars/brand/${brand.id}` ✅ — but homepage `BrandSection` uses `useTranslations` making it a potential server component if not marked `'use client'` | No impact if server rendered; verify rendering mode | Audit only | Verify component is not unnecessarily client-side | No | None |

---

## 4. Critical and High Priority Issues — Summary

### SEO P0 — Indexation / Equity Blockers

| Priority | ID | Description |
|---|---|---|
| P0 | SEO-CRIT-01 | Missing OG/Twitter/logo images in `public/` |
| P0 | SEO-CRIT-02 | `InternalLinks` brand links → `noindex` search page (zero equity to brand pages) |
| P0 | SEO-CRIT-03 | Footer city links → `/cars?city=` (not canonical city pages) |
| P0 | SEO-CRIT-04 | `_deprecated_id` route live with no noindex |
| P0 | SEO-HIGH-10 | All live listings show `SoldOut` in structured data (status check uses wrong value) |

### SEO P1 — Major Ranking / Indexing Problems

| Priority | ID | Description |
|---|---|---|
| P1 | SEO-HIGH-01 | `rent-agencies` landing page — no localized metadata, no canonical, no hreflang, no JSON-LD |
| P1 | SEO-HIGH-02 | `Kayn.ma` brand name in agency pages OG metadata |
| P1 | SEO-HIGH-03 | Budget pages — no canonical, no hreflang, no OG, not in sitemap |
| P1 | SEO-HIGH-04 | Direct page — no canonical, no hreflang, no OG, not in sitemap |
| P1 | SEO-HIGH-05 | Homepage JSON-LD uses `https://cayn.ma` (non-www) vs canonical `https://www.cayn.ma` |
| P1 | SEO-HIGH-06 | Homepage hreflang uses `'ar'`/`'fr'` instead of `'ar-MA'`/`'fr-MA'` |
| P1 | SEO-HIGH-07 | Rent-agencies pages use wrong hreflang language codes |
| P1 | SEO-HIGH-08 | Agency vehicle detail missing `x-default` hreflang |
| P1 | SEO-HIGH-09 | Listing JSON-LD uses wrong `@type` (`Product` for rent, `Vehicle` instead of `Car` for sale) |
| P1 | SEO-HIGH-11 | `force-dynamic` on all major SEO landing pages — no ISR caching |
| P1 | SEO-HIGH-12 | `about` page missing canonical and hreflang |

---

## 5. Route Inventory

| Route | Indexable | Has Canonical | Has hreflang | In Sitemap | Structured Data | Notes |
|---|---|---|---|---|---|---|
| `/[locale]` (homepage) | ✅ | ✅ | ⚠️ wrong codes (`ar`/`fr`) | ✅ | WebSite + Organization (URL bug) | P0: JSON-LD URL mismatch |
| `/[locale]/cars` | ✅ | ✅ | ✅ | ✅ | None | `force-dynamic` |
| `/[locale]/cars/[...slug]` (listing detail) | ✅ | ✅ | ✅ (ar-MA/fr-MA) | ✅ (approved only) | Vehicle/Product | Wrong `@type`, wrong availability |
| `/[locale]/cars/brand/[brand]` | ✅ | ✅ | ✅ | ✅ (top 7 only) | CollectionPage + ItemList | `force-dynamic` |
| `/[locale]/cars/brand/[brand]/city/[city]` | ✅ | ✅ | ✅ | ❌ | CollectionPage + ItemList | Missing from sitemap |
| `/[locale]/cars/city/[city]` | ✅ | ✅ | ✅ | ✅ (top 5 only) | Unknown | `force-dynamic` |
| `/[locale]/cars/budget/[range]` | ✅ | ❌ | ❌ | ❌ | None | Metadata returns only `{title}` |
| `/[locale]/cars/direct` | ✅ | ❌ | ❌ | ❌ | None | Metadata returns only `{title}` |
| `/[locale]/cars/_deprecated_id/[id]` | ✅ ⚠️ | ❌ | ❌ | ❌ | None | MUST be removed/noindexed |
| `/[locale]/search` | ❌ (noindex) | ✅ (→/cars) | ❌ | ❌ | None | Correctly noindexed |
| `/[locale]/sell-car` | ✅ | ✅ | ✅ | ✅ | FAQPage ✅ | Good; ISR would help |
| `/[locale]/rent-agencies` | ✅ | ❌ | ❌ | ✅ | None | P0: no localized metadata |
| `/[locale]/rent-agencies/[city]` | ✅ | ✅ | ⚠️ wrong codes | ✅ | ItemList + BreadcrumbList | `force-dynamic` |
| `/[locale]/rent-agencies/[city]/[slug]` | ✅ | ✅ | ⚠️ wrong codes + `Kayn.ma` | ✅ | AutoRental | `force-dynamic` |
| `/[locale]/rent-agencies/[city]/[intent]` | ✅ | ✅ | ⚠️ wrong codes | ✅ | None | Intent pages need JSON-LD |
| `/[locale]/rent-agencies/[city]/[slug]/[vehicleSlug]` | ✅ | ✅ | ⚠️ no x-default | ✅ | Vehicle? | Verify JSON-LD |
| `/[locale]/rent-cars` | ➡️ 302 | N/A | N/A | ❌ | N/A | Redirects to rent-agencies |
| `/[locale]/rent-cars/[city]` | ➡️ 302 | N/A | N/A | ❌ | N/A | Redirects to rent-agencies/[city] |
| `/[locale]/login` | No metadata | ❌ | ❌ | ❌ | None | Should have noindex |
| `/[locale]/register-agency` | No metadata ⚠️ | ❌ | ❌ | ❌ | None | Fully client-side — no `<head>` tags |
| `/[locale]/dashboard/**` | Should noindex | ❌ | ❌ | ❌ | None | Behind auth; add noindex |
| `/[locale]/admin/**` | Should noindex | ❌ | ❌ | ❌ | None | Behind auth; add noindex |
| `/[locale]/post` | ❌ robots.txt blocked | N/A | N/A | ❌ | N/A | Correctly blocked |
| `/[locale]/about` | ✅ | ❌ | ❌ | ✅ | None | Missing canonical + hreflang |
| `/[locale]/terms` | ✅ | ❌ | ❌ | ✅ | None | Missing canonical + hreflang |
| `/[locale]/privacy` | ✅ | ❌ | ❌ | ✅ | None | Missing canonical + hreflang |
| `/[locale]/contact` | ✅ | ❌ | ❌ | ✅ | None | Missing canonical + hreflang |
| `/[locale]/consent/[token]` | ⚠️ should noindex | ❌ | ❌ | ❌ | None | Token URL crawl trap |
| `/[locale]/favorites` | Client-only | ❌ | ❌ | ❌ | None | Correctly excluded |
| `/[locale]/my-listings` | Client-only | ❌ | ❌ | ❌ | None | Correctly excluded |

---

## 6. Structured Data Inventory

| Schema Type | File | Status | Issues |
|---|---|---|---|
| `WebSite` | `src/app/[locale]/page.tsx` | ⚠️ | Uses `https://cayn.ma` (non-www); `SearchAction` target also non-www |
| `Organization` | `src/app/[locale]/page.tsx` | ⚠️ | Uses `https://cayn.ma`; `logo` URL non-www; logo file doesn't exist in `public/` |
| `Vehicle` / `Product` | `src/components/listings/ListingDetail.tsx` | ❌ | Wrong `@type` (should be `Car`); availability always `SoldOut` for live listings; `isRent ? 'Product' : 'Vehicle'` is wrong |
| `CollectionPage` + `ItemList` | `src/app/[locale]/cars/brand/[brand]/page.tsx` | ✅ | Good |
| `CollectionPage` + `ItemList` | `src/app/[locale]/cars/brand/[brand]/city/[city]/page.tsx` | ✅ | Good |
| `ItemList` + `BreadcrumbList` | `src/app/[locale]/rent-agencies/[city]/page.tsx` | ⚠️ | Verify breadcrumb URLs are absolute |
| `AutoRental` | `src/app/[locale]/rent-agencies/[city]/[slug]/page.tsx` | ✅ | Good coverage; hreflang codes need fixing |
| `FAQPage` | `src/app/[locale]/sell-car/page.tsx` | ✅ | Good; FAQ items match visible page content |
| `BreadcrumbList` | Various pages via JSON-LD | ✅ | Present in server components |
| None | `src/app/[locale]/rent-agencies/page.tsx` | ❌ | High-value landing page has no structured data at all |
| None | `src/app/[locale]/cars/budget/[range]/page.tsx` | ❌ | Missing |
| None | `src/app/[locale]/cars/direct/page.tsx` | ❌ | Missing |
| None | `src/app/[locale]/about/page.tsx` | ❌ | Missing (`Organization` or `WebPage` would help) |

---

## 7. Indexability Matrix

| Page Type | Canonical | Robots | noindex | In sitemap | Verdict |
|---|---|---|---|---|---|
| Listing detail pages | ✅ | default (index) | No | ✅ (approved) | ✅ Indexable |
| Brand pages | ✅ | default | No | ✅ partial | ✅ Indexable |
| City pages | ✅ | default | No | ✅ partial | ✅ Indexable |
| Budget pages | ❌ | default | No | ❌ | ⚠️ Indexable but under-signaled |
| Direct page | ❌ | default | No | ❌ | ⚠️ Indexable but under-signaled |
| _deprecated_id pages | ❌ | default | **No** | ❌ | ❌ **Must add noindex or delete** |
| Search page | ✅ (→/cars) | noindex | Yes | ❌ | ✅ Correctly excluded |
| Rent-agencies landing | ❌ | default | No | ✅ | ⚠️ Indexable but no localized signals |
| Rent-agencies city | ✅ | default | No | ✅ | ✅ Indexable (hreflang codes wrong) |
| Agency detail | ✅ | default | No | ✅ | ✅ Indexable (minor issues) |
| Sell-car | ✅ | default | No | ✅ | ✅ Indexable |
| About/terms/privacy/contact | ❌ canonical | default | No | ✅ | ⚠️ Indexable but risk of locale duplication |
| Dashboard/admin | default | default | **No** | ❌ | ⚠️ Should add noindex |
| Login | default | default | No | ❌ | ⚠️ Low risk, add noindex |
| Consent/[token] | ❌ | default | **No** | ❌ | ❌ **Must add noindex — infinite URL space** |
| Register-agency | None (client-only) | default | No | ❌ | ❌ No `<head>` metadata rendered |
| Post (listing form) | N/A | robots.txt blocked | N/A | ❌ | ✅ Correctly blocked |

---

## 8. Internal Linking Findings

### Critical Issues

**SEO-CRIT-02 — `InternalLinks.tsx` brand links → noindex search page**

File: `src/components/seo/InternalLinks.tsx`, Line 55

```tsx
// CURRENT (broken — routes to noindex /search page)
href={`/search?brand=${brand.name}`}

// SHOULD BE (routes to canonical brand pages)
href={`/cars/brand/${brand.id}`}
```

This component appears on SEO landing pages. Every brand link it renders deposits PageRank into the `noindex` search page — where it is discarded — instead of flowing to the canonical brand pages at `/cars/brand/[id]`.

**SEO-CRIT-03 — Footer city links → `/cars?city=` (search params, not canonical city pages)**

File: `src/components/layout/Footer.tsx`, Line 62

```tsx
// CURRENT (broken — routes to /cars with filter param)
href={`/cars?city=${city.slug}`}

// SHOULD BE (routes to canonical city SEO landing page)
href={`/cars/city/${city.slug}`}
```

The footer renders on every page of the site. City links currently flow equity to `/cars` (a dynamic listing page, not canonical city pages) rather than to `/cars/city/[slug]` pages which are designed for city-specific rankings.

### Positive Finding

**`BrandSection.tsx` (homepage)** correctly links to `/cars/brand/${brand.id}` ✅  
Top 12 brands on the homepage properly receive equity through canonical brand page links.

### Link Equity Flow Summary

| Component | Pages It Appears On | Links To | Equity Impact |
|---|---|---|---|
| `BrandSection` | Homepage | `/cars/brand/${brand.id}` ✅ | Correct |
| `InternalLinks` (brands) | SEO landing pages | `/search?brand=${brand.name}` ❌ | Zero equity (noindex sink) |
| `InternalLinks` (cities) | SEO landing pages | `/cars/city/${city.slug}` ✅ | Correct (verify) |
| Footer city links | Every page | `/cars?city=${city.slug}` ❌ | Wasted equity |
| Footer brand links | Every page | Verify — not fully read | Needs verification |
| `ListingCard` | Everywhere | `/[locale]/cars/[slug]` ✅ | Correct |
| Breadcrumbs (`SeoHeader`) | Landing pages | Relative paths via `<a>` ⚠️ | May miss locale prefix |

---

## 9. Content Quality Risks

| Risk | Evidence | Impact | Recommendation |
|---|---|---|---|
| Thin budget pages | `generateMetadata` returns only `{title}` — no unique description; content not fully audited | Duplicate/thin if page has minimal unique text beyond listings | Ensure each budget page has a unique 100–200 word intro paragraph with locale-specific content |
| Locale duplicate content | About, terms, privacy, contact — no hreflang; `/ar/about` and `/fr/about` could be treated as duplicates | Splits link equity; crawl waste | Add hreflang + canonical to all utility pages |
| `_deprecated_id` pages | Returns broken MongoDB-era data or 404 | May create soft-404 indexed URLs | Remove or redirect |
| `register-agency` has no metadata | Full client component with no server metadata exports | No `<title>` in `<head>`; Google uses first visible text as title | Add server wrapper with metadata |
| SEO guide uniqueness | `src/data/seo-guides/casablanca/cars.ts` present (not fully read) | High value if content is unique; risk if templated without differentiation | Verify each city SEO guide has unique factual content |
| Listing title duplication | Listing detail pages render title from listing data — verify uniqueness pattern | Low risk if listing data is seller-provided | No change needed |

---

## 10. External Verification Checklist

After implementing fixes, verify the following externally:

| Check | Tool | Priority |
|---|---|---|
| Confirm OG images render correctly | [Facebook Open Graph Debugger](https://developers.facebook.com/tools/debug/) | P0 |
| Confirm structured data validity | [Google Rich Results Test](https://search.google.com/test/rich-results) — test listing detail, homepage, agency, sell-car pages | P0 |
| Confirm `SoldOut` availability is fixed | Google Rich Results Test on a listing detail URL | P0 |
| Confirm `_deprecated_id` is not in Google's index | Google Search: `site:cayn.ma _deprecated_id` | P0 |
| Confirm footer city links reach canonical city pages | Crawl with Screaming Frog or Ahrefs | P0 |
| Confirm InternalLinks brand links now go to `/cars/brand/[id]` | Crawl / manual inspection | P0 |
| Confirm hreflang implementation | [hreflang.org checker](https://www.hreflang.org/google/) or GSC International Targeting report | P1 |
| Confirm sitemap includes all added URLs | Submit sitemap to GSC and check coverage | P1 |
| Confirm JSON-LD URL consistency (`www.cayn.ma`) | Rich Results Test on homepage | P1 |
| Check GSC for soft-404 errors | Google Search Console → Coverage → Excluded | Ongoing |
| Check GSC for structured data errors | GSC → Enhancements → Vehicle | Ongoing |
| Confirm canonical tags render in HTML | `curl https://www.cayn.ma/ar/cars/budget/moins-de-100000 \| grep canonical` | After deploy |
| Verify Twitter card preview | [Twitter Card Validator](https://cards-dev.twitter.com/validator) | P1 |
| WhatsApp link preview (OG images) | Share any listing URL in WhatsApp | P1 (critical for Moroccan market) |

---

## 11. Remediation Roadmap

### SEO P0 — Fix Within One Sprint (Blockers)

| # | Task | File(s) | Effort |
|---|---|---|---|
| 1 | Create `public/og-image.jpg`, `public/twitter-image.jpg`, `public/logo.png` | `public/` (assets, no code) | Low |
| 2 | Fix `InternalLinks.tsx` brand links from `/search?brand=` to `/cars/brand/${brand.id}` | `src/components/seo/InternalLinks.tsx` | Low |
| 3 | Fix `Footer.tsx` city links from `/cars?city=` to `/cars/city/${city.slug}` | `src/components/layout/Footer.tsx` | Low |
| 4 | Add `noindex` to `_deprecated_id` route (or delete the route) | `src/app/[locale]/cars/_deprecated_id/page.tsx` | Low |
| 5 | Fix listing availability from `=== 'active'` to `=== 'approved'` in structured data | `src/components/listings/ListingDetail.tsx` | Low |

### SEO P1 — Fix in Next Two Weeks

| # | Task | File(s) | Effort |
|---|---|---|---|
| 6 | Add full localized metadata + JSON-LD to `rent-agencies/page.tsx` | `src/app/[locale]/rent-agencies/page.tsx` | Medium |
| 7 | Fix `Kayn.ma` → `Cayn.ma` in agency detail pages | `src/app/[locale]/rent-agencies/[city]/[slug]/page.tsx` | Low |
| 8 | Add full metadata (canonical, hreflang, OG, description) to budget pages | `src/app/[locale]/cars/budget/[range]/page.tsx` | Medium |
| 9 | Add full metadata to `cars/direct` page | `src/app/[locale]/cars/direct/page.tsx` | Medium |
| 10 | Fix homepage JSON-LD URLs from `https://cayn.ma` to `https://www.cayn.ma` | `src/app/[locale]/page.tsx` | Low |
| 11 | Fix homepage hreflang from `ar`/`fr` to `ar-MA`/`fr-MA` | `src/app/[locale]/page.tsx` | Low |
| 12 | Fix rent-agencies pages hreflang codes to `ar-MA`/`fr-MA` | `rent-agencies/[city]/page.tsx`, `rent-agencies/[city]/[slug]/page.tsx` | Low |
| 13 | Add `x-default` hreflang to agency vehicle detail page | `rent-agencies/[city]/[slug]/[vehicleSlug]/page.tsx` | Low |
| 14 | Fix listing JSON-LD `@type` from `Vehicle`/`Product` to `Car` | `src/components/listings/ListingDetail.tsx` | Low |
| 15 | Add `canonical` + `hreflang` to `about`, `terms`, `privacy`, `contact` | 4 page files | Low |
| 16 | Add budget pages, `/cars/direct`, brand+city combos to sitemap | `src/lib/sitemap-utils.ts` | Medium |
| 17 | Replace `force-dynamic` with ISR (`revalidate = 3600`) on SEO landing pages | 6 page files listed in SEO-HIGH-11 | Medium |

### SEO P2 — Fix in Next Month

| # | Task | File(s) | Effort |
|---|---|---|---|
| 18 | Add `noindex` to consent/[token] pages | `src/app/[locale]/consent/[token]/page.tsx` | Low |
| 19 | Add `noindex` to dashboard and admin routes | Layout or page files | Low |
| 20 | Add `noindex` to login page | `src/app/[locale]/login/page.tsx` | Low |
| 21 | Add server metadata wrapper to `register-agency` | `src/app/[locale]/register-agency/page.tsx` | Medium |
| 22 | Convert `InternalLinks.tsx` to Server Component | `src/components/seo/InternalLinks.tsx` | Medium |
| 23 | Convert `SeoHeader.tsx` to Server Component; fix `<a>` to `<Link>` | `src/components/seo/SeoHeader.tsx` | Medium |
| 24 | Add structured data to rent-agencies intent pages | `rent-agencies/[city]/[slug]/page.tsx` (intent section) | Medium |

### SEO P3 — Improvements When Time Permits

| # | Task | File(s) | Effort |
|---|---|---|---|
| 25 | Fix `SeoHeader` `<a>` → `<Link>` for auto locale prefix | `src/components/seo/SeoHeader.tsx` | Low |
| 26 | Fix breadcrumb links in `ListingDetail` to use `/cars/brand/${brandId}` directly | `src/components/listings/ListingDetail.tsx` | Low |
| 27 | Fix Header search form action to use locale-aware path | `src/components/layout/Header.tsx` | Low |
| 28 | Add `Organization` / `LocalBusiness` JSON-LD to `about` page | `src/app/[locale]/about/page.tsx` | Low |
| 29 | Verify uniqueness of SEO guide content across cities | `src/data/seo-guides/*/cars.ts` | Medium |

---

## 12. Exact Files to Change

Listed in priority order:

| Priority | File | Change Summary |
|---|---|---|
| P0 | `public/og-image.jpg` | Create brand OG image (1200×630) |
| P0 | `public/twitter-image.jpg` | Create Twitter card image (1200×630) |
| P0 | `public/logo.png` | Create Cayn.ma logo (512×512) |
| P0 | `src/components/seo/InternalLinks.tsx` | Fix brand links from `/search?brand=` to `/cars/brand/${brand.id}` |
| P0 | `src/components/layout/Footer.tsx` | Fix city links from `/cars?city=` to `/cars/city/${city.slug}` |
| P0 | `src/app/[locale]/cars/_deprecated_id/page.tsx` | Add `noindex` metadata OR delete entire route |
| P0 | `src/components/listings/ListingDetail.tsx` | Fix availability: `=== 'active'` → `=== 'approved'`; fix `@type` to `'Car'` |
| P1 | `src/app/[locale]/rent-agencies/page.tsx` | Add `generateMetadata` with locale-aware title, description, canonical, hreflang, JSON-LD |
| P1 | `src/app/[locale]/rent-agencies/[city]/[slug]/page.tsx` | Replace `'Kayn.ma'` with `'Cayn.ma'`; fix hreflang codes |
| P1 | `src/app/[locale]/rent-agencies/[city]/page.tsx` | Fix hreflang codes to `ar-MA`/`fr-MA` |
| P1 | `src/app/[locale]/rent-agencies/[city]/[slug]/[vehicleSlug]/page.tsx` | Add `x-default` hreflang |
| P1 | `src/app/[locale]/cars/budget/[range]/page.tsx` | Add full `generateMetadata` with canonical, hreflang, OG, description |
| P1 | `src/app/[locale]/cars/direct/page.tsx` | Add full `generateMetadata` with canonical, hreflang, OG |
| P1 | `src/app/[locale]/page.tsx` | Fix JSON-LD URLs to `www.cayn.ma`; fix hreflang to `ar-MA`/`fr-MA` |
| P1 | `src/app/[locale]/about/page.tsx` | Add `alternates.canonical` and `alternates.languages` |
| P1 | `src/app/[locale]/terms/page.tsx` | Add canonical + hreflang |
| P1 | `src/app/[locale]/privacy/page.tsx` | Add canonical + hreflang |
| P1 | `src/app/[locale]/contact/page.tsx` | Add canonical + hreflang |
| P1 | `src/lib/sitemap-utils.ts` | Add budget ranges, `/cars/direct`, brand+city combos |
| P1 | `src/app/[locale]/cars/page.tsx` | Replace `force-dynamic` with `revalidate = 3600` |
| P1 | `src/app/[locale]/cars/brand/[brand]/page.tsx` | Replace `force-dynamic` with `revalidate = 3600` |
| P1 | `src/app/[locale]/cars/city/[city]/page.tsx` | Replace `force-dynamic` with `revalidate = 3600` |
| P1 | `src/app/[locale]/cars/brand/[brand]/city/[city]/page.tsx` | Replace `force-dynamic` with `revalidate = 3600` |
| P1 | `src/app/[locale]/rent-agencies/[city]/page.tsx` | Replace `force-dynamic` with `revalidate = 3600` |
| P1 | `src/app/[locale]/rent-agencies/[city]/[slug]/page.tsx` | Replace `force-dynamic` with `revalidate = 3600` |
| P2 | `src/app/[locale]/consent/[token]/page.tsx` | Add `robots: { index: false }` |
| P2 | `src/app/[locale]/login/page.tsx` | Add `robots: { index: false }` |
| P2 | `src/app/[locale]/register-agency/page.tsx` | Add server segment with metadata export |
| P2 | `src/components/seo/SeoHeader.tsx` | Remove `'use client'`; fix `<a>` to `<Link>` |
| P2 | `src/components/seo/InternalLinks.tsx` | Remove `'use client'` (make Server Component) |

---

## 13. Final Verdict

> **PARTIALLY READY**

Cayn.ma has solid URL structure, good use of Next.js App Router capabilities, and a thoughtful international SEO setup with Arabic and French localization. However, **confirmed code bugs are actively suppressing organic performance**:

- **All live listings display as `SoldOut`** in Google structured data — a direct ranking/CTR impact for the core product page.
- **Internal SEO components link to `noindex` pages**, wasting all PageRank from every SEO landing page's brand link section.
- **Footer city links bypass canonical city pages** on every page of the site.
- **Missing OG images** degrade every social media share in the WhatsApp/Facebook-heavy Moroccan market.
- **A deprecated route is live** with no protection, exposing a broken URL namespace to crawlers.

None of these require infrastructure changes or database migrations. All are code-level fixes that can be completed quickly. The P0 issues should be resolved before any active SEO campaign or link building effort — sending traffic or authority to a site with these bugs multiplies wasted investment.

**Recommended immediate action:** Execute SEO P0 fixes (5 items) as an emergency sprint. Then proceed with P1 fixes over the following two weeks.

---

*Report generated by: Antigravity READ-ONLY Audit*  
*Based on: direct source code inspection — no production database access, no live crawl*  
*Confidence: HIGH for all findings documented with file + line references*
