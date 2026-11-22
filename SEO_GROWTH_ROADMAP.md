# Cayn.ma — SEO Growth Roadmap (Prioritized Execution Plan)

**Document Date:** November 2026  
**Project:** Cayn.ma (`kayn-ma`)  
**Audit Context:** Post-P0 Technical Remediation & Comprehensive Growth Audit  
**Operating Mode:** Read-Only Strategic Planning (No application files modified)

---

## 1. Executive Summary & Prioritization Matrix

This roadmap outlines the prioritized engineering, SEO, and content initiatives required to evolve Cayn.ma from an early-stage programmatic platform (Maturity Score: **2.5 / 5.0**) into Morocco’s leading organic search destination for automotive sales and rentals.

Priorities are segmented into four strict tiers:
- **P0 (Immediate Hygiene & Crawl Blocker Fixes):** Technical conflicts causing Google Search Console errors or misindexed URLs. (Timeframe: Week 1)
- **P1 (Core Commercial Expansion & Model Tier):** Unlocking the single highest-volume transactional search category in Morocco (Model landing pages) and repairing orphaned high-intent programmatic pages. (Timeframe: Weeks 2–4)
- **P2 (Localization, Rental Architecture & Authority Content):** Unifying language targeting, translating English leaks on French routes, and establishing editorial trust. (Timeframe: Weeks 5–8)
- **P3 (Scalability, Long-Tail Intent & Internal Link Graph):** Dynamic cross-linking widgets, curated brand-city hubs, and automated thin-content prune automation. (Timeframe: Weeks 9–12)

---

## 2. Master Prioritization Matrix

| Priority | Initiative | Codebase Evidence | Expected Organic Impact | Dev Effort | Dependencies | Risk Factor |
|---|---|---|---|---|---|---|
| **P0** | **Resolve Sitemap / Robots Conflict on `/post`** | `src/app/sitemap.ts` includes `/post`, but `src/app/robots.ts` disallows `/post*`. | Eliminates crawl error flags in Google Search Console; saves crawl budget. | **Low** (1 hr) | None | Zero risk; prevents search bot confusion. |
| **P0** | **Fix Missing Metadata & Canonicals on Budget Pages** | `src/app/[locale]/cars/budget/[range]/page.tsx` lacks `generateMetadata()`, canonical tags, and is omitted from `sitemap.ts`. | Protects 4 commercial price tiers from canonical dilution; enables ranking for high-intent budget queries. | **Low** (2 hrs) | None | Low; prevents duplicate snippet displays. |
| **P0** | **Site-wide Hreflang Tag Unification** | `src/app/[locale]/page.tsx` uses `ar`/`fr`, while `src/lib/seo-utils.ts` uses `ar-MA`/`fr-MA`. | Fixes conflicting regional signals; ensures Google correctly maps French & Moroccan Arabic equivalents. | **Low** (2 hrs) | Coordination across metadata helpers | Very low; ensures consistent international indexing. |
| **P1** | **Model-Level SEO Architecture Launch (`/cars/brand/[brand]/[model]`)** | `carCatalog` in `src/constants/data.ts` has 450+ models, and Prisma has `carModelSlug`, but no route exists. | **Highest Traffic Impact (+40% to +60% organic reach)**. Captures high-volume transactional searches (e.g., "Dacia Logan occasion"). | **Medium** (2-3 days) | Model slug normalization helper & dynamic route | Risk of thin pages if uninventoried models are indexable (requires `count > 0` guard). |
| **P1** | **Direct P2P Vehicle Hub Metadata & Sitemap Inclusion** | `src/app/[locale]/cars/direct/page.tsx` is indexable but completely missing from `sitemap.ts`. | Captures "voiture particulier Maroc" (intermediary-free search intent). | **Low** (1 hr) | None | Zero risk. |
| **P1** | **Sell Car Landing Page Optimization (`/sell-car`)** | `/sell-car` is indexable with metadata, but missing from `sitemap.ts` and header navigation. | Captures acquisition intent ("vendre ma voiture Maroc"); drives supply-side listing volume. | **Low** (2 hrs) | None | Zero risk. |
| **P1** | **Salé & Major City Guide Editorial Expansion** | `src/constants/cities.ts` lists Salé (1M pop) and Mohammedia, but `src/data/seo-guides/` has no dedicated guide files for them. | Ranks for high-intent local queries in Morocco's 5th largest urban cluster; builds local EEAT authority. | **Medium** (1-2 days) | Content authoring for Salé & Mohammedia | Low; only index when inventory or deep guide is present. |
| **P2** | **Fix English Metadata Leaks on French Rental Pages** | `src/app/[locale]/rent-agencies/page.tsx` & `[city]/page.tsx` emit hardcoded English titles ("Find car rental agencies in...") on `/fr/`. | Improves CTR on Google.fr/Google.ma; prevents bilingual search penalties. | **Low** (2 hrs) | Translations for rental metadata | Zero risk. |
| **P2** | **Consolidate Duplicate Rental Intent Routes** | `/rent-cars/[city]/[intent]` and `/rent-agencies/[city]/[slug]` compete for same keywords without cross-canonicals. | Prevents internal keyword cannibalization between rental vehicle pages and agency pages. | **Medium** (1 day) | Intent mapping strategy | Low; canonicalize intent pages to primary category or differentiate schema. |
| **P2** | **Deploy Dynamic Contextual Cross-Linking Widgets** | Detail pages (`cars/[...slug]`) link only to brand/city via breadcrumbs; no "Similar models in [City]" or "Other [Brand] cars". | Maximizes PageRank distribution, reduces crawl depth, and lowers bounce rates. | **Medium** (2 days) | Prisma query for related inventory | Minor DB load (mitigated by React `cache()` and static prerendering). |
| **P3** | **Brand + City Prune & Thin-Content Guard Automation** | 46 brands x 45 cities = 2,070 combinations; vast majority have zero inventory. | Prevents Google crawl budget exhaustion and quality score degradation. | **Medium** (2 days) | Cron or build-time inventory check | None; keeps only combinations with `>= 2` active listings indexed. |
| **P3** | **Legal & Consumer Informational Hub Launch (`/guides/*`)** | No dedicated guides exist for car buying documentation, technical inspection, or mutation fees in Morocco. | Captures top-of-funnel informational traffic; builds backlink profile and topical authority. | **Medium** (3-4 days) | Editorial content production | Zero risk; pure authority gain. |

---

## 3. Detailed Technical Task Breakdowns

### 3.1. Sitemap Conflict Resolution (`/post`)
- **Current State:** `src/app/sitemap.ts` includes `${baseUrl}/${locale}/post` as an indexable URL with `changeFrequency: 'weekly'`. However, `src/app/robots.ts` explicitly disallows:
  ```typescript
  disallow: ['/post*', ...]
  ```
- **Consequence:** Google Search Console flags this as *"Submitted URL blocked by robots.txt"*, reducing trust in the sitemap.
- **Action Plan:**
  1. Remove `${baseUrl}/${locale}/post` from `src/app/sitemap.ts`.
  2. Verify that `/post` has `<meta name="robots" content="noindex, nofollow" />` in `src/app/[locale]/post/layout.tsx` or `page.tsx`.
  3. Ensure no internal footer or contextual link points to `/post` without `rel="nofollow"`.

### 3.2. Site-wide Hreflang Tag Unification
- **Current State:**
  - `src/lib/seo-utils.ts` generates:
    ```typescript
    alternates: {
      languages: {
        'fr-MA': '/fr/...',
        'ar-MA': '/ar/...',
      }
    }
  ```
  - `src/app/[locale]/page.tsx` and `src/app/[locale]/rent-agencies/page.tsx` generate:
    ```typescript
    languages: {
      fr: '/fr/...',
      ar: '/ar/...',
    }
    ```
- **Consequence:** Google receives contradictory language/region targeting signals across the site, causing index fragmentation.
- **Action Plan:**
  1. Standardize all metadata alternates across all routes to use explicit BCP-47 codes with regional targeting:
     - `fr-MA` (French in Morocco)
     - `ar-MA` (Arabic in Morocco)
     - `x-default` (pointing to `/fr/` or root)
  2. Create a single authoritative hreflang helper in `src/lib/seo-utils.ts` and require all `generateMetadata()` functions to consume it.

### 3.3. Model-Level SEO Architecture Launch (`/cars/brand/[brand]/[model]`)
- **Current State:** High search volume keywords like "Dacia Logan occasion Casablanca" or "Clio 4 occasion Maroc" hit the broad brand page (`/cars/brand/dacia`) or search page (`/search?q=...`), resulting in poor relevancy and lower CTR.
- **Action Plan:**
  1. **Route Creation:** Create `src/app/[locale]/cars/brand/[brand]/[model]/page.tsx`.
  2. **Model Normalization:** Map route parameter `[model]` to `carModelSlug` stored in Prisma and `carCatalog` models.
  3. **Indexability Rule:**
     - If `approvedListingsCount > 0`: `robots: { index: true, follow: true }`.
     - If `approvedListingsCount === 0`: `robots: { index: false, follow: true }` (with proper canonical pointing to itself).
     - If `brand` or `model` does not exist in `carCatalog`: Return `notFound()`.
  4. **Structured Data:** Emit `CollectionPage` or `ItemList` schema with dynamic aggregate price (`ItemPage` / `OfferCatalog`).
  5. **Sitemap Integration:** Dynamically append model pages with active inventory to `src/app/sitemap.ts`.

### 3.4. Budget Landing Page Completion (`/cars/budget/*`)
- **Current State:**
  - Route exists at `src/app/[locale]/cars/budget/[range]/page.tsx` with 4 valid ranges: `under-50000`, `50000-100000`, `100000-200000`, `over-200000`.
  - It lacks `generateMetadata()`, defaults to root layout title, lacks canonicals, and is omitted from `sitemap.ts`.
- **Action Plan:**
  1. Add localized `generateMetadata()` producing:
     - FR: *"Voitures d'occasion à moins de 50 000 DH au Maroc | Cayn.ma"*
     - AR: *"سيارات مستعملة بأقل من 50,000 درهم في المغرب | Cayn.ma"*
  2. Inject canonical tags and hreflang targeting.
  3. Add all 4 budget slugs for both locales into `src/app/sitemap.ts`.
  4. Include budget links in the homepage and footer navigation matrices.

### 3.5. Direct P2P Vehicle Hub Metadata & Sitemap
- **Current State:** `src/app/[locale]/cars/direct/page.tsx` filters specifically for `ownerType: 'INDIVIDUAL'`. It is fully functional but unlisted in `sitemap.ts`.
- **Action Plan:**
  1. Verify metadata has unique value proposition: *"Voitures d'occasion entre particuliers au Maroc (Sans intermédiaire)"*.
  2. Add `/cars/direct` to `src/app/sitemap.ts` for both `fr` and `ar`.
  3. Add direct filter link to the secondary filter bar on `/cars`.

### 3.6. French Localization for Rental Agency Routes
- **Current State:**
  - `src/app/[locale]/rent-agencies/page.tsx` line 22:
    `title: locale === 'ar' ? 'وكالات كراء السيارات في المغرب' : 'Car Rental Agencies in Morocco | Cayn.ma'`
  - `src/app/[locale]/rent-agencies/[city]/page.tsx` line 26:
    `title: locale === 'ar' ? ... : \`Car Rental Agencies in \${cityName} | Cayn.ma\``
- **Action Plan:**
  1. Replace hardcoded English strings with proper French translations:
     - FR Hub Title: *"Agences de location de voitures au Maroc | Cayn.ma"*
     - FR Hub Description: *"Trouvez et comparez les meilleures agences de location de voitures au Maroc..."*
     - FR City Title: *"Location de voiture à [Ville] — Agences fiables | Cayn.ma"*
     - FR City Description: *"Réservez votre voiture de location à [Ville] au meilleur prix avec Cayn.ma..."*

### 3.7. Salé and Regional City Guide Editorial Expansion
- **Current State:**
  - Salé is Morocco’s 5th largest urban area (~1,000,000 inhabitants) and is an essential commuter market for Rabat.
  - While normalized in `src/constants/cities.ts` (`slug: 'sale'`), `src/data/seo-guides/` has no `sale.ts` guide. It falls back to a 1-question generic FAQ template.
- **Action Plan:**
  1. Author a dedicated guide `src/data/seo-guides/sale.ts` containing:
     - Local automotive market context (cross-Bouregreg commuting, taxi hubs, popular models).
     - Local transfer offices (Centre d'immatriculation de Salé).
     - 4 tailored FAQs in French and Arabic.
  2. Create similar dedicated guides for Mohammedia, Kenitra, and Tetouan.

---

## 4. Quarterly Phasing & Resource Allocation

```
+-----------------------------------------------------------------------------------+
| MONTH 1: Technical Foundation & Index Hygiene                                     |
| - Resolve /post sitemap/robots conflict                                           |
| - Standardize site-wide hreflang to fr-MA / ar-MA                                 |
| - Add metadata & canonicals to /cars/budget/*                                     |
| - Add /sell-car and /cars/direct to sitemap.ts                                     |
| - Fix English metadata leaks on French rental agency routes                       |
| - Author Salé and Mohammedia local SEO guides                                     |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
| MONTH 2: Commercial Expansion (Models & Budget Landing Pages)                     |
| - Launch /cars/brand/[brand]/[model] route with active inventory thresholding     |
| - Deploy top 20 Moroccan model pages (Logan, Clio, 208, Golf, Sandero, etc.)      |
| - Add breadcrumb and ItemList structured data to Model pages                      |
| - Deploy Budget Hub internal linking widgets across vehicle listings              |
| - Ingest model sitemap URLs dynamically                                           |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
| MONTH 3: Topical Authority & Internal Link Optimization                           |
| - Launch 3 core legal/procedural guides (Carte grise, Dédouanement, Contrat)      |
| - Deploy "Similar Vehicles in [City]" and "Other [Brand] cars" detail widgets     |
| - Prune empty brand-city combinations (noindex for count < 2)                     |
| - Align /rent-cars/[city]/[intent] canonicals with agency profiles                |
+-----------------------------------------------------------------------------------+
```

---

## 5. Risk Assessment & Mitigations

1. **Risk: Crawl Bloat from Model Pages**
   - *Threat:* Indexing 450+ empty model pages across 2 locales (900 URLs) dilutes domain quality score.
   - *Mitigation:* Strict condition: If `approvedListingsCount === 0`, inject `robots: { index: false, follow: true }`. Only index models with active inventory.
2. **Risk: DB Overload from Real-time Inventory Counts**
   - *Threat:* Generating counts for every brand, model, and city in `generateMetadata()` slows down SSR response times.
   - *Mitigation:* Leverage React `cache()`, Next.js ISR (Incremental Static Regeneration) with `revalidate = 3600`, or Redis caching.
3. **Risk: Cannibalization Between Model Pages and Filtered Search**
   - *Threat:* Users and bots accessing both `/search?brand=dacia&model=logan` and `/cars/brand/dacia/logan`.
   - *Mitigation:* Ensure `/search` has `robots: { index: false, follow: true }` and internal search redirects or links directly to the canonical SEO path when a single brand/model is selected.

---
*Roadmap verified against codebase architecture in `src/`.*
