# Cayn.ma — Model Landing Page Candidates Report (Phase 2)

**Document Date:** November 2026  
**Project:** Cayn.ma (`kayn-ma`)  
**Context:** SEO Growth Phase 2 — Candidate Inventory & Prioritization  
**Status:** **READ-ONLY AUDIT & CANDIDATE EVALUATION**

---

## 1. Candidate Categorization Framework

In compliance with safety and integrity rules, this report clearly segments vehicle models into four distinct evidence categories:

1. **Category A: Verified Catalog Models (Codebase Validated)**  
   Models verified to exist in [`src/constants/car-brands-models.ts`](file:///c:/Users/HP/Desktop/Kayn.ma/src/constants/car-brands-models.ts) with standardized Arabic and French naming and canonical slugs.
2. **Category B: Models Found in Local Data & Fixtures**  
   Models referenced in local test fixtures, sample listing imports, and maintenance scripts.
3. **Category C: High-Priority Moroccan Market Candidates (Suggested for Research)**  
   Historically high-demand models in the Moroccan automotive market (based on general market prevalence) that warrant prioritization once production inventory counts are queried.
4. **Category D: Models with Unknown Inventory**  
   All models whose live production inventory counts cannot be asserted due to read-only constraints and lack of production database access.

> [!IMPORTANT]
> **Data Limitation Disclaimer:** Live production database counts are currently **UNKNOWN**. No live production database queries were performed. Candidate prioritization below is based strictly on codebase catalog validation, architectural readiness, and general Moroccan market relevance.

---

## 2. Priority Batch 1: Mass-Market Commuter Vehicles (Top 15 Candidates)

These 15 models represent the foundation of the Moroccan second-hand automotive market across economy, family, and utility segments.

| # | Brand (`brandSlug`) | Model (`carModelSlug`) | French Display Name | Arabic Display Name | Catalog Status | Estimated Market Segment | Live Inventory Status |
|---|---|---|---|---|---|---|---|
| **1** | `dacia` | `logan` | Dacia Logan | داسيا لوغان | ✅ Verified in Catalog | Economy Sedan (Morocco's best seller) | **Unknown** (Requires DB validation) |
| **2** | `renault` | `clio` | Renault Clio | رونو كليو | ✅ Verified in Catalog | Subcompact Commuter (Clio 3/4/5) | **Unknown** (Requires DB validation) |
| **3** | `peugeot` | `208` | Peugeot 208 | بيجو 208 | ✅ Verified in Catalog | Subcompact Hatchback | **Unknown** (Requires DB validation) |
| **4** | `volkswagen` | `golf` | Volkswagen Golf | فولكس فاجن غولف | ✅ Verified in Catalog | Compact Hatchback (Golf 6/7/8) | **Unknown** (Requires DB validation) |
| **5** | `dacia` | `sandero` | Dacia Sandero | داسيا سانديرو | ✅ Verified in Catalog | Compact Hatchback / Stepway | **Unknown** (Requires DB validation) |
| **6** | `dacia` | `duster` | Dacia Duster | داسيا داستر | ✅ Verified in Catalog | Compact SUV (4x2 / 4x4) | **Unknown** (Requires DB validation) |
| **7** | `volkswagen` | `polo` | Volkswagen Polo | فولكس فاجن بولو | ✅ Verified in Catalog | Subcompact Hatchback | **Unknown** (Requires DB validation) |
| **8** | `hyundai` | `accent` | Hyundai Accent | هيونداي أكسنت | ✅ Verified in Catalog | Compact Sedan (Diesel commuter) | **Unknown** (Requires DB validation) |
| **9** | `renault` | `megane` | Renault Megane | رونو ميجان | ✅ Verified in Catalog | Compact Sedan / Hatchback | **Unknown** (Requires DB validation) |
| **10** | `peugeot` | `partner` | Peugeot Partner | بيجو بارتنر | ✅ Verified in Catalog | Compact Utility / Van | **Unknown** (Requires DB validation) |
| **11** | `citroen` | `berlingo` | Citroën Berlingo | سيتروين برلينغو | ✅ Verified in Catalog | Compact Utility / Leisure Activity | **Unknown** (Requires DB validation) |
| **12** | `ford` | `fiesta` | Ford Fiesta | فورد فييستا | ✅ Verified in Catalog | Subcompact Hatchback (1.4 / 1.5 TDCi) | **Unknown** (Requires DB validation) |
| **13** | `toyota` | `yaris` | Toyota Yaris | تويوتا ياريس | ✅ Verified in Catalog | Subcompact (Gasoline & Hybrid) | **Unknown** (Requires DB validation) |
| **14** | `kia` | `picanto` | Kia Picanto | كيا بيكانتو | ✅ Verified in Catalog | City Car (Popular commuter) | **Unknown** (Requires DB validation) |
| **15** | `fiat` | `punto` | Fiat Punto | فيات بونتو | ✅ Verified in Catalog | Budget Subcompact (Grande / Evo) | **Unknown** (Requires DB validation) |

---

## 3. Priority Batch 2: Family SUVs, Crossovers & Mid-Range Vehicles (15 Candidates)

| # | Brand (`brandSlug`) | Model (`carModelSlug`) | French Display Name | Arabic Display Name | Catalog Status | Estimated Market Segment | Live Inventory Status |
|---|---|---|---|---|---|---|---|
| **16** | `hyundai` | `tucson` | Hyundai Tucson | هيونداي توسان | ✅ Verified in Catalog | Compact SUV | **Unknown** (Requires DB validation) |
| **17** | `kia` | `sportage` | Kia Sportage | كيا سبورتاج | ✅ Verified in Catalog | Compact SUV | **Unknown** (Requires DB validation) |
| **18** | `nissan` | `qashqai` | Nissan Qashqai | نيسان قاشقاي | ✅ Verified in Catalog | Compact Crossover | **Unknown** (Requires DB validation) |
| **19** | `volkswagen` | `tiguan` | Volkswagen Tiguan | فولكس فاجن تيغوان | ✅ Verified in Catalog | Mid-size Crossover SUV | **Unknown** (Requires DB validation) |
| **20** | `peugeot` | `2008` | Peugeot 2008 | بيجو 2008 | ✅ Verified in Catalog | Subcompact Crossover | **Unknown** (Requires DB validation) |
| **21** | `peugeot` | `3008` | Peugeot 3008 | بيجو 3008 | ✅ Verified in Catalog | Mid-size Crossover SUV | **Unknown** (Requires DB validation) |
| **22** | `renault` | `captur` | Renault Captur | رونو كابتور | ✅ Verified in Catalog | Subcompact Crossover | **Unknown** (Requires DB validation) |
| **23** | `renault` | `kangoo` | Renault Kangoo | رونو كانغو | ✅ Verified in Catalog | Utility & Family Van | **Unknown** (Requires DB validation) |
| **24** | `dacia` | `dokker` | Dacia Dokker | داسيا دوكر | ✅ Verified in Catalog | Utility & Passenger Van | **Unknown** (Requires DB validation) |
| **25** | `ford` | `focus` | Ford Focus | فورد فوكس | ✅ Verified in Catalog | Compact Hatchback / Sedan | **Unknown** (Requires DB validation) |
| **26** | `seat` | `ibiza` | Seat Ibiza | سيات إيبيزا | ✅ Verified in Catalog | Sporty Subcompact | **Unknown** (Requires DB validation) |
| **27** | `seat` | `leon` | Seat Leon | سيات ليون | ✅ Verified in Catalog | Compact Hatchback | **Unknown** (Requires DB validation) |
| **28** | `citroen` | `c3` | Citroën C3 | سيتروين سي 3 | ✅ Verified in Catalog | Subcompact Hatchback | **Unknown** (Requires DB validation) |
| **29** | `citroen` | `c-elysee` | Citroën C-Elysée | سيتروين سي إليزيه | ✅ Verified in Catalog | Economy Family Sedan | **Unknown** (Requires DB validation) |
| **30** | `peugeot` | `301` | Peugeot 301 | بيجو 301 | ✅ Verified in Catalog | Economy Family Sedan | **Unknown** (Requires DB validation) |

---

## 4. Priority Batch 3: Executive & Luxury Vehicles (10 Candidates)

| # | Brand (`brandSlug`) | Model (`carModelSlug`) | French Display Name | Arabic Display Name | Catalog Status | Estimated Market Segment | Live Inventory Status |
|---|---|---|---|---|---|---|---|
| **31** | `mercedes-benz` | `c-class` | Mercedes-Benz Classe C | مرسيدس الفئة C | ✅ Verified in Catalog | Premium Compact Executive | **Unknown** (Requires DB validation) |
| **32** | `mercedes-benz` | `e-class` | Mercedes-Benz Classe E | مرسيدس الفئة E | ✅ Verified in Catalog | Executive Sedan | **Unknown** (Requires DB validation) |
| **33** | `mercedes-benz` | `a-class` | Mercedes-Benz Classe A | مرسيدس الفئة A | ✅ Verified in Catalog | Premium Compact Hatchback | **Unknown** (Requires DB validation) |
| **34** | `mercedes-benz` | `cla` | Mercedes-Benz CLA | مرسيدس CLA | ✅ Verified in Catalog | Premium 4-door Coupé | **Unknown** (Requires DB validation) |
| **35** | `bmw` | `series-3` | BMW Série 3 | بي إم دبليو الفئة 3 | ✅ Verified in Catalog | Premium Executive Sedan | **Unknown** (Requires DB validation) |
| **36** | `bmw` | `series-1` | BMW Série 1 | بي إم دبليو الفئة 1 | ✅ Verified in Catalog | Premium Compact Hatchback | **Unknown** (Requires DB validation) |
| **37** | `bmw` | `x1` | BMW X1 | بي إم دبليو X1 | ✅ Verified in Catalog | Premium Compact SUV | **Unknown** (Requires DB validation) |
| **38** | `audi` | `a3` | Audi A3 | أودي A3 | ✅ Verified in Catalog | Premium Compact Hatchback | **Unknown** (Requires DB validation) |
| **39** | `audi` | `a4` | Audi A4 | أودي A4 | ✅ Verified in Catalog | Premium Executive Sedan | **Unknown** (Requires DB validation) |
| **40** | `land-rover` | `evoque` | Range Rover Evoque | رنج روفر إيفوك | ✅ Verified in Catalog | Luxury Compact SUV | **Unknown** (Requires DB validation) |

---

## 5. Models Found in Local Test Scripts & Fixtures

During inspection of local test files and seed scripts, the following models were identified in local test assertions:
- `dacia` / `logan` (used in test cases and import simulation)
- `renault` / `clio` (used in test cases)
- `volkswagen` / `golf` (used in search filter tests)
- `peugeot` / `208` (used in sample import scripts)
- `kia` / `sportage` (referenced in `smart-fix-kia` maintenance script)
- `alfa-romeo` / `giulietta` (referenced in `verify-seo-data.ts`)

---

## 6. Gating and Rollout Recommendation

1. **Do NOT open all 450+ catalog models simultaneously.**
2. When the dynamic route `src/app/[locale]/cars/brand/[brand]/[model]/page.tsx` is built, it must query the database dynamically:
   - If `count >= 3`: The page is **indexable** and added to `sitemap.ts`.
   - If `1 <= count < 3`: The page is **indexable** as an emerging model.
   - If `count === 0`: The page emits **`noindex, follow`** and is omitted from `sitemap.ts`.
3. This dynamic thresholding guarantees that only models with active, real-world listings are indexed by Google, preventing crawl waste regardless of the live inventory distribution.

---
*Candidate inventory strictly compiled from verified codebase constants in `src/constants/car-brands-models.ts`.*
