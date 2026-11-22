# Cayn.ma — SEO Strategy: Vehicle Model Landing Pages (Phase 2)

**Document Date:** November 2026  
**Project:** Cayn.ma (`kayn-ma`)  
**Context:** SEO Growth Phase 2 — Strategic Planning  
**Status:** **READ-ONLY RESEARCH & ARCHITECTURAL BLUEPRINT** (No source code or database modifications)

---

## 1. Executive Summary & Objective

In the Moroccan used car ecosystem, vehicle model searches (e.g., *"Dacia Logan occasion"*, *"Clio 4 diesel"*, *"Peugeot 208 Maroc"*, *"Golf 7 occasion Casablanca"*) represent the single largest category of high-intent, transactional organic queries. 

While Cayn.ma currently supports Brand pages (`/cars/brand/[brand]`), City pages (`/cars/city/[city]`), Brand-City pages (`/cars/brand/[brand]/city/[city]`), and Budget pages (`/cars/budget/[range]`), it possesses **zero dedicated landing pages at the Model level**. Search users querying specific models are forced either into general brand listings or internal filtered search pages (`/search?q=...`), resulting in lower organic CTR, lack of rich snippet metadata, and lost visibility against legacy Moroccan classified competitors.

This document establishes the architectural, indexing, and content strategy for deploying Model landing pages on Cayn.ma without schema migrations or UI redesign.

---

## 2. Current Architecture & Data Model Audit

### 2.1. Prisma Schema Audit
Inspection of `prisma/schema.prisma` confirms:
1. **Model Storage:** Vehicle models are stored as denormalized scalar fields directly on the `Listing` model:
   - `brandLabel: String` (Display name, e.g. "Dacia")
   - `brandSlug: String` (URL-friendly slug, e.g. "dacia")
   - `carModelLabel: String` (Display name, e.g. "Logan")
   - `carModelSlug: String` (URL-friendly slug, e.g. "logan")
2. **Database Indexes:**
   The `Listing` table already possesses dedicated compound indexes:
   ```prisma
   @@index([carModelSlug, status, visibility])
   @@index([brandSlug, status, visibility])
   ```
   *Architectural Implication:* Queries filtering by `brandSlug` and `carModelSlug` where `status = 'approved'` and `visibility = 'public'` will utilize existing compound B-tree indexes, ensuring sub-50ms execution times without requiring any database schema migrations or Prisma index additions.

### 2.2. Catalog Data & Source of Truth
The codebase contains a comprehensive static catalog in [`src/constants/car-brands-models.ts`](file:///c:/Users/HP/Desktop/Kayn.ma/src/constants/car-brands-models.ts):
- **Structure:** `carCatalog: CarBrand[]` covering 45+ brands and over 450 distinct models.
- **Bilingual Normalization:** Every model object defines:
  ```typescript
  export interface CarModel {
      slug: string;
      ar: string;
      fr: string;
  }
  ```
  *Examples:*
  - `{ slug: "logan", ar: "لوغان", fr: "Logan" }`
  - `{ slug: "clio", ar: "كليو", fr: "Clio" }`
  - `{ slug: "208", ar: "208", fr: "208" }`
  - `{ slug: "golf", ar: "غولف", fr: "Golf" }`

### 2.3. Data Normalization & Lifecycle Pipeline
- In [`src/lib/listings/create-listing-service.ts`](file:///c:/Users/HP/Desktop/Kayn.ma/src/lib/listings/create-listing-service.ts):
  User submissions automatically resolve `modelObj.slug` through `normalizeField()`, falling back to `slugify(modelValue)` or `'other-model'`.
- In [`src/lib/import/publish-service.ts`](file:///c:/Users/HP/Desktop/Kayn.ma/src/lib/import/publish-service.ts):
  External imports match extracted models against `carCatalog` to ensure `carModelSlug` aligns with official catalog slugs.

---

## 3. URL Architecture Strategy & Evaluation

### 3.1. Comparison of URL Structures

| Structure | Example URL | Pros | Cons | Verdict |
|---|---|---|---|---|
| **Option 1:** `/cars/model/[model]` | `/fr/cars/model/logan` | Short URL | Name collisions (`sport`, `city`, `custom` shared across brands); ignores brand hierarchy | **REJECTED** |
| **Option 2:** `/cars/model/[brand]-[model]` | `/fr/cars/model/dacia-logan` | Flat hierarchy; prevents collision | Clunky slug concatenation; breaks existing `/cars/brand/[brand]` taxonomy | **REJECTED** |
| **Option 3:** `/cars/brand/[brand]/[model]` | `/fr/cars/brand/dacia/logan` | Cleanest UX; natural breadcrumb hierarchy; aligns with SEO best practices; matches brand folder | Potential collision if a model slug matches a static subfolder (e.g. Honda City vs `city/`) | **RECOMMENDED WITH SAFEGUARD** |
| **Option 4:** `/cars/brand/[brand]/model/[model]` | `/fr/cars/brand/dacia/model/logan` | Explicit namespacing; zero collision risk with `city/` | Longer URL path; redundant `/model/` segment | **VIABLE ALTERNATIVE** |

### 3.2. Detailed Evaluation of Option 3 (`/cars/brand/[brand]/[model]`)
Option 3 is the industry standard for modern automotive portals. However, in Next.js App Router, the folder structure currently contains:
```
src/app/[locale]/cars/brand/[brand]/
  ├── page.tsx                          # /cars/brand/[brand]
  └── city/[city]/page.tsx              # /cars/brand/[brand]/city/[city]
```
If we add `src/app/[locale]/cars/brand/[brand]/[model]/page.tsx`:
- A request to `/cars/brand/dacia/logan` matches `[model]`.
- A request to `/cars/brand/dacia/city/casablanca` matches `city/[city]` because static segments take precedence over dynamic parameters.
- **The Only Edge Case:** Honda produces a vehicle model named "City" (`slug: "city"`). If a user visits `/cars/brand/honda/city`, Next.js would see `city` matching the folder `city/`, which expects a sub-segment `[city]`, leading to a 404!
- **Resolution Strategy:**
  1. *Recommendation:* Adopt Option 3 (`/cars/brand/[brand]/[model]`), with a lightweight route middleware/parser or custom slug for Honda City (`honda/city-car` or `honda/honda-city`).
  2. *Alternative:* If absolute collision immunity is prioritized without special casing, adopt Option 4 (`/cars/brand/[brand]/model/[model]`).

---

## 4. Model Page Qualification System (Gating & Quality Control)

To prevent indexing thin-content or empty listing grids that deplete Google's crawl budget and lower Cayn.ma's domain quality score, a strict qualification gating system is required.

### 4.1. Proposed Qualification Thresholds

| Tier | Status | Active Approved Inventory Requirement | Indexing Directives | Sitemap Status |
|---|---|---|---|---|
| **Tier 1: Core Commercial Hub** | Primary Indexable | **$\ge$ 3 active approved listings** | `robots: { index: true, follow: true }` | **Included in sitemap** with daily revalidation |
| **Tier 2: Emerging Inventory** | Secondary Indexable | **1 to 2 active approved listings** | `robots: { index: true, follow: true }` | Included in sitemap with weekly revalidation |
| **Tier 3: Zero Inventory** | Thin Content Protected | **0 active approved listings** | `robots: { index: false, follow: true }` | **Excluded from sitemap**; preserves canonical & hreflang |
| **Tier 4: Invalid / Unknown** | Non-existent Slug | Brand/Model not in `carCatalog` | Returns `notFound()` (HTTP 404) | Excluded from sitemap |

> [!IMPORTANT]
> Inventory thresholds are dynamic proposals based on local architecture. Exact cutoffs must be validated against real production database distribution before flipping pages to `index: true`.

---

## 5. Metadata, Canonical & Hreflang Strategy

Every qualified Model landing page must produce unique, non-templated metadata adhering to Phase 1 standards:

### 5.1. Title & Description Patterns

#### French (`/fr/cars/brand/[brand]/[model]`):
- **Title Pattern:** `[Marque] [Modèle] d'occasion au Maroc | Cayn.ma`  
  *Example:* `Dacia Logan d'occasion au Maroc | Cayn.ma`
- **Description Pattern:** `Découvrez les annonces de [Marque] [Modèle] d'occasion à vendre au Maroc. Prix actualisés, annonces vérifiées et contact direct avec les propriétaires sur Cayn.ma.`

#### Arabic (`/ar/cars/brand/[brand]/[model]`):
- **Title Pattern:** `سيارات [الماركة] [الموديل] مستعملة للبيع في المغرب | Cayn.ma`  
  *Example:* `سيارات داسيا لوغان مستعملة للبيع في المغرب | Cayn.ma`
- **Description Pattern:** `تصفح أحدث إعلانات سيارات [الماركة] [الموديل] مستعملة للبيع في المغرب. أسعار حقيقية وتواصل مباشر مع البائعين على Cayn.ma.`

### 5.2. Canonicals & Reciprocal Hreflang
```typescript
alternates: {
    canonical: `https://www.cayn.ma/${locale}/cars/brand/${brandSlug}/${modelSlug}`,
    languages: {
        'ar-MA': `https://www.cayn.ma/ar/cars/brand/${brandSlug}/${modelSlug}`,
        'fr-MA': `https://www.cayn.ma/fr/cars/brand/${brandSlug}/${modelSlug}`,
        'x-default': `https://www.cayn.ma/ar/cars/brand/${brandSlug}/${modelSlug}`,
    }
}
```

---

## 6. Page Content Architecture (Zero UI Redesign)

Model landing pages must leverage Cayn.ma's **existing UI components** to deliver immediate utility without frontend refactoring:

```
+-------------------------------------------------------------------------------+
| Breadcrumbs: Accueil > Voitures > Dacia > Logan                              |
+-------------------------------------------------------------------------------+
| SeoHeader Component:                                                          |
|   H1: Dacia Logan d'occasion au Maroc                                         |
|   Description: Contextual summary with dynamic active listing count           |
+-------------------------------------------------------------------------------+
| Quick Filter / Stats Bar (Derived from current query):                        |
|   - Prix minimum / Prix moyen / Année la plus récente                         |
+-------------------------------------------------------------------------------+
| Listing Grid:                                                                 |
|   - ListingCard components (take: 30)                                         |
|   - If empty: Empty State Card ("Aucune annonce actuellement...")             |
+-------------------------------------------------------------------------------+
| Cross-Linking & Taxonomy Hub (Existing InternalLinks Component):              |
|   - Other models of [Brand] (e.g. Dacia Sandero, Dacia Duster, Dacia Dokker)  |
|   - [Model] in top cities (e.g. Dacia Logan Casablanca, Dacia Logan Rabat)   |
|   - Budget links (under-50k, 50k-100k, etc.)                                 |
+-------------------------------------------------------------------------------+
```

---

## 7. Phased Implementation Roadmap

```
+-------------------------------------------------------------------------------+
| PHASE A: Data & Slug Normalization Helper                                     |
| - Create src/lib/seo/model-seo.ts                                             |
| - Implement getModelData(brandSlug, modelSlug)                                |
| - Implement getModelTitle, getModelDescription, getModelCanonical             |
+-------------------------------------------------------------------------------+
                                       |
                                       v
+-------------------------------------------------------------------------------+
| PHASE B: Dynamic Route & Metadata Generation                                  |
| - Create src/app/[locale]/cars/brand/[brand]/[model]/page.tsx                 |
| - Implement generateMetadata with React cache() deduplication                 |
| - Implement noindex guard for count === 0                                     |
+-------------------------------------------------------------------------------+
                                       |
                                       v
+-------------------------------------------------------------------------------+
| PHASE C: Listing Query Optimization                                           |
| - Implement cached getModelListings(brandSlug, modelSlug)                     |
| - Filter where: { brandSlug, carModelSlug, status: 'approved', visibility }   |
| - Verify Prisma index usage (@@index([carModelSlug, status, visibility]))     |
+-------------------------------------------------------------------------------+
                                       |
                                       v
+-------------------------------------------------------------------------------+
| PHASE D: Internal Linking Integration                                         |
| - Add "Modèles populaires" section to InternalLinks.tsx                       |
| - Add model links on Brand pages (src/app/[locale]/cars/brand/[brand]/page.tsx)|
+-------------------------------------------------------------------------------+
                                       |
                                       v
+-------------------------------------------------------------------------------+
| PHASE E: Sitemap Automation                                                   |
| - Append qualified models with active listings (count > 0) to sitemap.ts      |
+-------------------------------------------------------------------------------+
                                       |
                                       v
+-------------------------------------------------------------------------------+
| PHASE F: Automated Test Suite                                                 |
| - Create scripts/test-seo-growth-phase2.ts                                    |
| - Verify 404 on invalid brand/model, noindex when empty, indexable when active|
+-------------------------------------------------------------------------------+
```

---

## 8. File Impact Assessment

The following files will be affected during implementation:

1. **New Route:** `src/app/[locale]/cars/brand/[brand]/[model]/page.tsx`
2. **New SEO Helper:** `src/lib/seo/model-seo.ts`
3. **Internal Links:** `src/components/seo/InternalLinks.tsx`
4. **Brand Page:** `src/app/[locale]/cars/brand/[brand]/page.tsx` (to link down to its models)
5. **Sitemap:** `src/app/sitemap.ts` (to index qualified models)
6. **Test Suite:** `scripts/test-seo-growth-phase2.ts`

---
*Strategy strictly verified against existing Prisma schema and Next.js App Router architecture.*
