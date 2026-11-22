# Cayn.ma — 90-Day SEO Content & Editorial Plan

**Document Date:** November 2026  
**Project:** Cayn.ma (`kayn-ma`)  
**Audit Context:** Organic Traffic Growth Strategy (Post-P0 Remediation)  
**Operating Mode:** Read-Only Strategic Planning (No application files modified)

---

## 1. Editorial Strategy & Search Intent Framework

In the Moroccan automotive market, organic search demand is split into four distinct intent layers:
1. **Transactional Car Purchase Intent (High commercial value):**
   - Query patterns: *"Dacia Logan occasion Casablanca"*, *"Clio 4 diesel bon état"*, *"Voiture occasion moins de 100 000 DH"*.
   - Target pages: Model landing pages, City-Brand pages, Budget pages.
2. **Transactional Rental Intent (High seasonal & business value):**
   - Query patterns: *"Location voiture Casablanca aéroport"*, *"Location SUV Marrakech sans caution"*.
   - Target pages: City rental hub, Agency landing pages.
3. **Supply-Side Listing Intent (Inventory acquisition):**
   - Query patterns: *"Vendre ma voiture Maroc"*, *"Déposer annonce voiture gratuit"*.
   - Target pages: `/sell-car`, `/post`.
4. **Informational & Procedural Intent (Trust & EEAT building):**
   - Query patterns: *"Frais mutation carte grise Maroc 2026"*, *"Documents vente voiture particulier Maroc"*, *"Procédure contrôle technique mutation"*.
   - Target pages: High-authority editorial guides (`/guides/*`).

---

## 2. Month 1: Foundation, Local Trust & Index Hygiene (Days 1–30)

### 2.1. Salé Editorial Guide (`src/data/seo-guides/sale.ts`)
- **Target Search Intent:** Commercial / Navigational ("Voiture occasion Salé", "Acheter voiture Salé Tabriquet", "Voiture occasion Salé pas cher").
- **Justification:** Salé has over 1,000,000 residents and forms a combined metropolitan area with Rabat. It currently has a URL (`/cars/city/sale`) but no dedicated editorial guide, falling back to an uninformative 1-question default FAQ.
- **Required Inventory / Data:** Minimum 5 active approved listings in Salé (or cross-listed with Rabat).
- **Unique Value Content:**
  - Guide on the Salé vehicle transfer process (Centre d'immatriculation de Salé / Narsa).
  - Commuter vehicle trends (diesel, low fuel consumption for Salé–Rabat daily commutes via Hassan II bridge).
  - Average pricing bands for popular models in Salé.
  - 4 bilingual FAQs in French and Moroccan Arabic.
- **Internal Links:**
  - Upward link to Rabat-Salé regional hub.
  - Downward links to popular models (Dacia Logan, Renault Clio).
  - Breadcrumb hierarchy: `Accueil > Voitures > Salé`.
- **Indexability Condition:** Indexable if approved Salé listings `>= 1`.

### 2.2. Mohammedia Editorial Guide (`src/data/seo-guides/mohammedia.ts`)
- **Target Search Intent:** Local commercial ("Voiture occasion Mohammedia", "Vente voiture Mohammedia").
- **Justification:** Key industrial and residential satellite city between Casablanca and Rabat. High demand for student and commuter vehicles.
- **Required Inventory / Data:** Minimum 3 active listings.
- **Unique Value Content:**
  - Commuting patterns between Mohammedia, Casablanca Port, and Ain Sebaa.
  - Verification checklist for seaside/coastal humidity inspection (corrosion check).
  - Bilingual FAQ block.
- **Internal Links:** Cross-linked to Casablanca and Grand Casablanca car clusters.
- **Indexability Condition:** Indexable if approved listings `>= 1`.

### 2.3. Direct P2P Hub Content Enhancement (`/cars/direct`)
- **Target Search Intent:** High-intent commercial ("Voiture particulier à particulier Maroc", "Voiture sans intermédiaire Maroc").
- **Justification:** Moroccan car buyers frequently search to avoid dealership commissions and intermediary markups (*"Semsar"*).
- **Required Inventory / Data:** Listings where `ownerType: 'INDIVIDUAL'`.
- **Unique Value Content:**
  - Introduction explaining verified direct peer-to-peer vehicle sales on Cayn.ma.
  - Trust badges highlighting direct seller contact without commission.
- **Internal Links:** Linked from car listings filter bar, footer, and car buying guide.
- **Indexability Condition:** Indexable (`index, follow`), included in `sitemap.ts`.

---

## 3. Month 2: Model Hubs & Commercial Budget Clustering (Days 31–60)

### 3.1. Top 15 Moroccan Model Landing Pages
Roll out dedicated programmatic routes under `src/app/[locale]/cars/brand/[brand]/[model]/page.tsx`.

| Priority | Brand | Model | Target French Query | Target Arabic Query | Minimum Inventory Threshold for Indexing |
|---|---|---|---|---|---|
| **1** | Dacia | **Logan** | "Dacia Logan occasion Maroc" | "داسيا لوغان مستعملة في المغرب" | `>= 3` active approved listings |
| **2** | Renault | **Clio** | "Renault Clio 4 / Clio 5 occasion" | "رونو كليو مستعملة للبيع" | `>= 3` active approved listings |
| **3** | Peugeot | **208** | "Peugeot 208 diesel occasion Maroc" | "بيجو 208 مازوت مستعملة" | `>= 3` active approved listings |
| **4** | Volkswagen | **Golf** | "Volkswagen Golf 7 / Golf 8 occasion" | "فولكس فاجن غولف مستعملة" | `>= 2` active approved listings |
| **5** | Dacia | **Duster** | "Dacia Duster 4x4 occasion Maroc" | "داسيا دوستر مستعملة" | `>= 2` active approved listings |
| **6** | Dacia | **Sandero** | "Dacia Sandero Stepway occasion" | "داسيا سانديرو ستيبواي" | `>= 2` active approved listings |
| **7** | Renault | **Megane** | "Renault Megane occasion Maroc" | "رونو ميغان للبيع في المغرب" | `>= 2` active approved listings |
| **8** | Hyundai | **Accent** | "Hyundai Accent diesel occasion" | "هيونداي اكسنت مستعملة" | `>= 2` active approved listings |
| **9** | Volkswagen | **Polo** | "VW Polo occasion Maroc" | "بولو مستعملة للبيع" | `>= 2` active approved listings |
| **10** | Peugeot | **Partner** | "Peugeot Partner utilitaire occasion" | "بيجو بارتنر مستعملة" | `>= 2` active approved listings |
| **11** | Citroën | **Berlingo** | "Citroen Berlingo occasion Maroc" | "سيتروين برلينغو للبيع" | `>= 2` active approved listings |
| **12** | Ford | **Fiesta** | "Ford Fiesta diesel occasion Maroc" | "فورد فييستا مستعملة" | `>= 2` active approved listings |
| **13** | Hyundai | **Tucson** | "Hyundai Tucson occasion Maroc" | "هيونداي توسان مستعملة" | `>= 1` active approved listing |
| **14** | Kia | **Sportage**| "Kia Sportage occasion Maroc" | "كيا سبورتاج مستعملة" | `>= 1` active approved listing |
| **15** | Toyota | **Yaris** | "Toyota Yaris hybride occasion Maroc" | "تويوتا ياريس مستعملة" | `>= 1` active approved listing |

#### Content Specification for Model Pages:
- **Dynamic Price Intelligence:** Emitted average market price based on database listings (e.g., *"Prix moyen Dacia Logan occasion: 65 000 DH à 95 000 DH"*).
- **Technical Model Overview:** Engine options available in Morocco (e.g. 1.5 dCi, 1.2 PureTech), average vignette cost (350 DH vs 700 DH), and fuel economy rating.
- **Buyer Checklist for Model:** Known inspection points for that specific model in Morocco (e.g. Dacia injector checks, Peugeot timing belt wet-belt advisory).
- **Indexability Guard:** If active listings count `< threshold`, output `<meta name="robots" content="noindex, follow" />`.

---

### 3.2. Budget Landing Page Optimization (`/cars/budget/*`)
Enhance the 4 existing budget routes with tailored metadata, search snippets, and editorial buying advice:

#### 1. Moins de 50 000 DH (`under-50000`)
- **Intent:** Entry-level / first-time buyers / low-income commuters.
- **Content:** Advice on vehicle age (15+ years), mechanical reliability, checking rust and chassis integrity, avoiding hidden repair costs.
- **Featured Categories:** Peugeot 206, Fiat Uno/Palio, Renault Clio 2, Dacia Logan phase 1.

#### 2. Entre 50 000 DH et 100 000 DH (`50000-100000`)
- **Intent:** Morocco’s highest volume second-hand search segment.
- **Content:** The "sweet spot" for modern reliable commuters. Comparison of fuel efficiency, vignette costs (350 DH), and spare parts availability across Morocco.
- **Featured Categories:** Dacia Logan/Sandero, Peugeot 208 phase 1, Renault Clio 3/4, Ford Fiesta.

#### 3. Entre 100 000 DH et 200 000 DH (`100000-200000`)
- **Intent:** Modern family vehicles, compact SUVs, low-mileage diesels.
- **Content:** Modern tech, automatic transmissions, SUV trends (Duster, Tucson, Qashqai, Golf 7).
- **Featured Categories:** Dacia Duster, VW Golf 7, Hyundai Tucson, Renault Megane 4.

#### 4. Plus de 200 000 DH (`over-200000`)
- **Intent:** Premium, executive, near-new, and luxury SUVs.
- **Content:** Premium inspection, warranty status, luxury vignette brackets (1 500 DH to 20 000 DH+), import history (dédouanement WW).
- **Featured Categories:** Mercedes-Benz Classe C/E, BMW Série 3/5, Range Rover Evoque, Audi A3/A4.

---

## 4. Month 3: Topical Authority & Legal/Procedural Content (Days 61–90)

To establish domain authority and earn natural high-quality backlinks from Moroccan forums, expat portals, and social groups, publish 3 comprehensive procedural pillar guides:

### 4.1. Guide 1: "Les Documents Obligatoires pour Vendre ou Acheter une Voiture au Maroc"
- **Route:** `src/app/[locale]/guides/documents-vente-voiture-maroc/page.tsx`
- **Target Keywords:** "Documents vente voiture Maroc", "Papiers vente voiture d'occasion", "Contrat de vente voiture légalisé".
- **Search Volume / Intent:** High ongoing informational demand from every vehicle transaction in Morocco.
- **Content Structure:**
  1. The 5 mandatory documents: Carte grise (Certificat d'immatriculation), Contrat de vente (Formulaire NARSA), Visite technique en cours de validité, Quittance de paiement de la taxe spéciale annuelle (Vignette), Certificat de non-gage (Situation administrative).
  2. Step-by-step legalization at the Moqataa (Commune / Bureau d'égalisation).
  3. Online verification via NARSA portal (*Khidmaty* / *Sijil*).
  4. Printable checklist download (PDF / UI card).
- **Internal Linking:** Prominently links to `/sell-car` and `/cars/direct`.

### 4.2. Guide 2: "Frais de Mutation et Carte Grise au Maroc (Calculateur & Tarifs 2026)"
- **Route:** `src/app/[locale]/guides/frais-mutation-carte-grise-maroc/page.tsx`
- **Target Keywords:** "Frais de mutation carte grise Maroc", "Prix changement propriétaire carte grise", "Combien coute mutation carte grise".
- **Content Structure:**
  1. Breakdown of official transfer taxes: Droits d'enregistrement (fixe + proportionnel selon CV fiscaux).
  2. Fixed tax by fiscal horsepower bracket:
     - 6 CV ou moins: Montant exact en DH.
     - 7 à 10 CV: Montant exact en DH.
     - 11 à 14 CV: Montant exact en DH.
     - 15 CV et plus: Tarification spéciale.
  3. Interactive calculator or static lookup matrix.
  4. Deadlines (30 days to transfer ownership before penalties apply).
- **Internal Linking:** Contextual link on all vehicle detail pages under the price/specs card.

### 4.3. Guide 3: "Le Guide Complet du Contrôle Technique Automobile au Maroc"
- **Route:** `src/app/[locale]/guides/controle-technique-maroc/page.tsx`
- **Target Keywords:** "Visite technique voiture Maroc", "Contrôle technique vente occasion", "Prix visite technique voiture Maroc".
- **Content Structure:**
  1. Mandatory inspection rules for vehicles over 5 years old.
  2. Validity for vehicle transfer (must be dated within 30 days of sale).
  3. Checklist of 10 common failure points (tires, lighting, braking system, emissions, chassis numbering).
  4. Pricing standards and approved testing networks (Dekra, SGS, Salama, etc.).
- **Internal Linking:** Links directly to vehicle detail inspection tips.

---

## 5. Curated Brand + City Programmatic Rollout (Filtered Matrix)

Rather than opening all 2,070 theoretical brand-city permutations to Google, deploy a **curated whitelist** in Month 3 for high-density commercial hubs only:

| Hub City | Priority Brands for Indexing | Condition |
|---|---|---|
| **Casablanca** | Dacia, Renault, Peugeot, Volkswagen, Hyundai, Mercedes-Benz, BMW, Audi, Toyota, Kia | Active inventory `>= 3` |
| **Rabat** | Dacia, Peugeot, Volkswagen, Renault, Mercedes-Benz, Audi, Hyundai | Active inventory `>= 2` |
| **Marrakech** | Dacia, Renault, Peugeot, Land Rover / Range Rover, Toyota | Active inventory `>= 2` |
| **Tanger** | Dacia, Renault, Volkswagen, Hyundai, Seat | Active inventory `>= 2` |
| **Agadir** | Dacia, Toyota, Peugeot, Renault, Mitsubishi (Pickups) | Active inventory `>= 2` |
| **Fès** | Dacia, Peugeot, Renault, Fiat, Volkswagen | Active inventory `>= 2` |

- **Automated Rule:** If any brand-city page has fewer than 2 approved listings, dynamic metadata sets `robots: { index: false, follow: true }`.

---

## 6. Success Metrics & Monitoring Schedule

| Milestone | Target Metric | Verification Method |
|---|---|---|
| **Day 30** | 0 sitemap/robots warnings in GSC | Google Search Console "Pages" report |
| **Day 30** | 100% of French rental pages have French metadata & snippets | Search engine SERP simulation / manual audit |
| **Day 45** | Top 15 model routes indexed with active inventory | GSC Coverage & site: search |
| **Day 60** | 4 Budget pages ranking for long-tail price queries | GSC Performance impressions |
| **Day 90** | 3 Legal guides generating top-of-funnel non-brand traffic | GSC Query & Landing Page report |
| **Day 90** | Organic impression growth > 50% across vehicle categories | GSC monthly comparison |

---
*Content plan strictly based on existing codebase components, constants, and Prisma models.*
