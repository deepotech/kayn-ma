# Cayn.ma — Comprehensive Functional Audit Report

**Date:** November 20, 2026  
**Auditor:** Independent Antigravity Security & Quality Agent  
**Environment:** Local Isolated Development & Docker Test Environment (`cayn_test`)  
**Scope:** Full-Stack Functional Audit (App Router, Server Actions, API Routes, Prisma ORM, Auth, i18n, Admin, Dashboard)  
**Status:** **PASS WITH ISSUES** (Core architecture & API security solid; 8 confirmed functional bugs + 6 UX/localization inconsistencies identified)

---

## 1. Executive Summary

A comprehensive, non-destructive functional audit of the **Cayn.ma** automotive marketplace platform was conducted to identify broken functionality, incomplete workflows, inconsistent behavior, frontend/backend integration mismatches, and regressions.

### Key Audit Metrics
| Metric | Value | Details |
|---|---|---|
| **Overall Status** | **PASS WITH ISSUES** | Architectural foundation, database schema, and API security are sound; specific UI and integration gaps exist |
| **Modules Audited** | 8 Major Domains | Public Web, Search/Filters, Auth, Listing Lifecycle, Dashboard, Rental/Agencies, Admin, Static/System |
| **Automated Tests Passing** | **306 / 306 (100%)** | 31 Security, 46 CRUD/Auth, 76 Search/Filter, 70 Lifecycle, 21 Upload, 62 Verification |
| **TypeScript Typecheck** | **0 Errors (Clean)** | `tsc --noEmit` exited with code 0 |
| **Confirmed Functional Bugs** | **8 Bugs** | 3 High Severity, 4 Medium Severity, 1 Low Severity |
| **UX & Localization Issues** | **6 Findings** | Hardcoded strings, unlocalized search actions, brand naming typo |
| **Production Access** | **NONE** | Strict environment isolation maintained; zero production queries |
| **Source Code Modifications** | **0 Files Changed** | Strict read-only audit directive followed |

---

## 2. Functional Inventory & Module Architecture

The application is built on Next.js 14 App Router, PostgreSQL 16 via Prisma ORM, Firebase Authentication (client SDK + server token validation), and `next-intl` for bilingual localization (Arabic `ar` with RTL, French `fr` with LTR).

```mermaid
flowchart TD
    subgraph Client["Client Tier (Next.js 14 + React 18)"]
        PUB["Public Portal (/cars, /rent-cars, /search)"]
        POST["Listing Creation Flow (/post)"]
        DASH["User Dashboard (/dashboard/*)"]
        AGY["Agency Portal (/rent-agencies, /dashboard/agency)"]
        ADM["Admin Console (/admin/*)"]
    end

    subgraph Security["Routing & Security Layer"]
        MID["Middleware (Routing, Locale, Session Auth)"]
        RL["In-Memory Rate Limiter"]
        LOCK["Imported Listing Protection Lock"]
    end

    subgraph Server["Server Tier (Next.js API & Server Actions)"]
        SRV_AUTH["server-auth.ts (Firebase Admin Verify)"]
        API_LIST["/api/listings & /api/my-listings"]
        API_ADM["/app/actions/admin.ts & /actions/listing-admin.ts"]
        API_AGY["/api/agency/* & /app/actions/agency-admin.ts"]
        SVC_LIST["create-listing-service.ts & image-validation.ts"]
    end

    subgraph DB["Data Tier (PostgreSQL 16)"]
        PRISMA["Prisma ORM Client"]
        MODELS[("Users, Listings, Agencies, Vehicles, Reports, Imports")]
    end

    Client --> MID
    MID --> Server
    Server --> PRISMA
    PRISMA --> MODELS
```

### Module Breakdown
1. **Public Marketplace (`src/app/[locale]/page.tsx`, `cars/`, `search/`)**:
   - Homepage with search bar, body-type category quick links, featured listings, and latest listings.
   - Dedicated vehicle directory with dynamic multi-slug routing (`/cars/[...slug]`).
   - Dynamic faceted search with brand, model, city, price range, year, mileage, fuel type, transmission, and condition.
2. **Authentication & Session Management (`src/lib/auth.ts`, `src/lib/server-auth.ts`, `src/components/auth/`)**:
   - Hybrid Firebase Auth: client SDK performs phone/Google sign-in, server verifies ID tokens via `server-auth.ts`.
   - Middleware-level path guards for `/dashboard`, `/admin`, and `/post`.
   - Multi-role authorization: `USER`, `ADMIN`, `MODERATOR`, and Agency Owner.
3. **Listing Creation & Lifecycle (`src/app/[locale]/post/page.tsx`, `src/lib/listings/`)**:
   - Step-by-step or unified submission form for vehicle listings.
   - Centralized `create-listing-service.ts` enforcing field validation, price/mileage boundaries, image validation, rate limiting, and duplication safeguards.
   - Post-submission moderation flow: status transitions (`PENDING_APPROVAL` → `APPROVED` / `REJECTED`).
4. **User Dashboard (`src/app/[locale]/dashboard/`)**:
   - Overview metrics (active listings, views, favorites).
   - Listing management: edit details, toggle availability (`AVAILABLE` / `SOLD`), delete listings.
   - User profile settings, bookmarked favorites, and followed sellers.
5. **Car Rental & Agency Subsystem (`src/app/[locale]/rent-agencies/`, `rent-cars/`)**:
   - Directory of registered car rental companies by city.
   - Agency profiles with fleet showcases, location maps, and contact actions.
   - Agency dashboard for fleet management and vehicle registration (`AgencyVehicleForm.tsx`).
6. **Administration Console (`src/app/[locale]/admin/`)**:
   - Platform analytics, listing moderation inbox, user banning/role management, report processing, agency verification, and bulk vehicle imports with seller consent verification.

---

## 3. Detailed Audit Results by Module

### Phase 2: Public Website
- **Homepage (`/[locale]/page.tsx`)**: PASS. Correctly renders hero section, categories, featured listings, and recent listings. Loading states and empty states are cleanly handled.
- **Search Engine (`/[locale]/search/page.tsx`)**: PASS WITH ISSUES. Search filters (brand, model, city, price, fuel, transmission) function properly in Prisma queries. However, **`maxYear` filter is completely ignored** in query construction, and **React card rendering uses an undefined key** (`l._id`).
- **Vehicle Detail View (`/[locale]/cars/[...slug]/page.tsx`)**: PASS. Slug parsing, metadata generation, specs grid, image gallery, WhatsApp contact button, call button, and report modal load reliably. Missing view counter increment identified.
- **Breadcrumbs & SEO Metadata**: PASS. Dynamic title and OpenGraph tags are populated correctly across locales.

### Phase 3: Authentication & Security Controls
- **Client Authentication Context (`src/components/auth/AuthContext.tsx`)**: PASS. Manages Firebase auth state changes, syncs session cookie, and handles sign-out gracefully.
- **Route Protection (`src/middleware.ts`)**: PASS. Restricts `/admin` and `/dashboard` to authenticated users with valid cookies. Unauthorized users are redirected to `/login?redirect=...`.
- **Login Flow (`src/app/[locale]/login/page.tsx`)**: PASS WITH ISSUES. Authentication completes and sets cookies, but **the `redirect` search parameter is ignored upon successful login**, always redirecting users to `/` instead of their target URL.
- **Banned User Restrictions**: PASS. Banned users are rejected across all mutation endpoints (listings, favorites, reports, follows).

### Phase 4: Listing Lifecycle & Management
- **Creation Flow (`/[locale]/post/page.tsx` & `/api/listings`)**: PASS. Rigorously validated via `create-listing-service.ts`. Rejecting invalid prices, negative mileage, unallowed image formats, data URIs, and duplicate submissions.
- **Moderation Workflow**: PASS. Standard listings are created in `PENDING_APPROVAL`. Admins can approve or reject. Rejected listings cannot be reactivated by owners via PUT `/api/listings/[id]` (verified fixed during security remediation).
- **Listing Deletion & Status Updates**: PASS. Owners can toggle between `AVAILABLE` and `SOLD`. Deletion enforces imported listing lock (`checkImportedLock`).

### Phase 5: Dashboard & User Experience
- **Dashboard Listings (`/[locale]/dashboard/listings/page.tsx`)**: PASS. Lists user's ads with status badges, price, and actions (Edit, Mark Sold, Delete).
- **Favorites (`/[locale]/favorites/page.tsx`)**: PASS. Local storage and database sync operate seamlessly; optimistic UI updates responsive.
- **Settings Page (`/[locale]/dashboard/settings/page.tsx`)**: FAIL. The profile update form is **a placeholder mock with a fake `setTimeout` and TODO comment**, saving no data.
- **Report & Follow Buttons**: PASS. CSRF/Auth checks enforced, database associations created accurately.

### Phase 6: Rental & Agency Operations
- **Agency Directory & Profile**: PASS. Displays agencies by city, fleet listings, contact info, and Google Maps embed.
- **Fleet Management (`src/components/agency/AgencyVehicleForm.tsx`)**: PASS WITH ISSUES. Vehicle creation form works, but **the image upload call lacks the Bearer authentication header**, resulting in `401 Unauthorized` when an agency owner attempts to upload photos.
- **Rental Routing**: PASS WITH ISSUES. `/rent-cars/[city]/[intent]` works, but parent routes `/rent-cars` and `/rent-cars/[city]` lack `page.tsx` and return 404.

### Phase 7: Administration Panel
- **Admin Actions (`src/app/actions/admin.ts`, `listing-admin.ts`)**: PASS. Server actions verify admin session via `server-auth.ts`, check role in PostgreSQL, and audit all moderation actions.
- **Vehicle Import System (`src/app/[locale]/admin/imports/`)**: PASS. Strict OTP seller consent verification, duplicate slug detection, and imported listing locks operate as designed.

---

## 4. Confirmed Bugs (Broken Functionality & Logic Errors)

### Bug 1: `maxYear` Filter Completely Ignored in Search Page
- **Severity:** High
- **File:** `src/app/[locale]/search/page.tsx`, Line 28–31
- **Description:** In `getListings(searchParams)`, the logic checks `if (searchParams.minYear || searchParams.maxYear)`, but inside the block, only `minYear` is assigned to `where.year.gte`. `maxYear` is never added to `where.year.lte`.
- **Code:**
  ```typescript
  // Current broken code:
  if (searchParams.minYear || searchParams.maxYear) {
      where.year = {};
      if (searchParams.minYear) where.year.gte = Number(searchParams.minYear);
      // BUG: searchParams.maxYear is never evaluated or assigned!
  }
  ```
- **Reproduction:** Navigate to `/search?maxYear=2018`. All cars from 2019–2026 are still returned.
- **Impact:** Users filtering for older cars receive modern vehicles; filter does not work.

---

### Bug 2: React `key={undefined}` on Search Listing Cards
- **Severity:** Medium
- **File:** `src/app/[locale]/search/page.tsx`, Line 60
- **Description:** The search listing map renders `<ListingCard key={l._id} listing={l} />`. Prisma models use `id`, not MongoDB-style `_id`. As a result, `l._id` is `undefined`.
- **Code:**
  ```tsx
  // Current broken code:
  {listings.map((l: any) => (
      <ListingCard key={l._id} listing={l} /> // BUG: l._id is undefined, must be l.id
  ))}
  ```
- **Reproduction:** Load `/search?q=golf` and inspect React DevTools or browser console. React logs key warnings, and reconciliation fails on list updates.
- **Impact:** Degraded rendering performance, state bleeding across cards on re-sort/re-filter.

---

### Bug 3: Contact Form is Fake / Non-Functional
- **Severity:** High
- **File:** `src/app/[locale]/contact/page.tsx`, Lines 69–118
- **Description:** The Contact Us page displays a form with Name, Email, Phone, Subject, and Message fields, but `<form className="space-y-6">` has no `onSubmit` handler, inputs lack `name` attributes, and there is no backend API endpoint (`/api/contact` does not exist).
- **Reproduction:** Fill out the contact form and click "Envoyer le message". The browser submits a native GET request and reloads the page without sending any email or database record.
- **Impact:** Customer inquiries, support requests, and business partnerships are lost silently.

---

### Bug 4: Profile Settings Update Form is an Unimplemented Mock
- **Severity:** High
- **File:** `src/app/[locale]/dashboard/settings/page.tsx`, Lines 31–41
- **Description:** The profile settings form contains simulated logic with a TODO comment:
  ```typescript
  const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setSaving(true);
      // TODO: Implement profile update API
      await new Promise(resolve => setTimeout(resolve, 500));
      setSaving(false);
      alert('Enregistré !');
  };
  ```
- **Reproduction:** Go to `/dashboard/settings`, change name or phone, click Save. An alert says "Enregistré !", but refreshing the page reverts all values because no API was called.
- **Impact:** Users are misled into believing their contact info was updated when nothing was saved.

---

### Bug 5: Agency Vehicle Image Upload Missing Bearer Token (401 Error)
- **Severity:** Medium
- **File:** `src/components/agency/AgencyVehicleForm.tsx`, Line 151
- **Description:** The agency vehicle registration form uploads vehicle photos via `fetch('/api/upload', { method: 'POST', body: formData })`. Unlike user-facing uploaders, it omits the `Authorization: Bearer ${token}` header. `/api/upload` rejects requests lacking authentication with `401 Unauthorized`.
- **Reproduction:** As an agency owner, try uploading photos in `/dashboard/agency`. Upload fails with HTTP 401 error.
- **Impact:** Agency owners cannot upload fleet photos through this form.

---

### Bug 6: Deep-Link `redirect` Query Parameter Ignored on Login
- **Severity:** Medium
- **File:** `src/app/[locale]/login/page.tsx`, Lines 20, 57–60, 96–99
- **Description:** When an unauthenticated user attempts to visit `/post`, middleware redirects to `/login?redirect=%2Fpost`. The login page parses `const redirectPath = searchParams.get('redirect') || '/'`, but on successful login, both Google sign-in and Email/Password handlers hardcode `router.push('/')` (or `/admin`).
- **Reproduction:** Visit `/fr/post` while logged out. You are redirected to `/fr/login?redirect=%2Ffr%2Fpost`. Log in. You are sent to `/` instead of `/post`.
- **Impact:** Poor user experience; forces users to navigate back manually to their intended page.

---

### Bug 7: Car Listing Views Counter Never Increments
- **Severity:** Low
- **File:** `src/components/listings/ListingDetail.tsx` & `src/app/[locale]/cars/[...slug]/page.tsx`
- **Description:** In the database schema, `Listing` has a `views Int @default(0)` field, and `getDashboardStats()` displays total views. However, neither the listing detail page nor any client hook triggers an increment API call. As a result, listing views are permanently `0` across the platform.
- **Impact:** Analytics and view counters displayed to sellers remain at zero.

---

### Bug 8: Missing Intermediate Rental Routes (`/rent-cars` & `/rent-cars/[city]`)
- **Severity:** Medium
- **File:** `src/app/[locale]/rent-cars/`
- **Description:** The application routes car rentals via `src/app/[locale]/rent-cars/[city]/[intent]/page.tsx`. However, there is no `page.tsx` for `/rent-cars` or `/rent-cars/[city]`.
- **Reproduction:** Enter `https://cayn.ma/fr/rent-cars` or `https://cayn.ma/fr/rent-cars/casablanca`. Next.js returns a 404 Not Found error.
- **Impact:** Users truncating the URL or arriving from external search engines encounter broken pages.

---

## 5. Localization, UX & Formatting Inconsistencies

1. **`src/components/auth/AuthModal.tsx` — Hardcoded French in Arabic Locale:**
   - Headers (`Connexion`, `Inscription`), labels, and messages are hardcoded French strings rather than `next-intl` translation keys. When triggered on `/ar/post`, an Arabic user sees French dialogs.
2. **`src/app/[locale]/search/page.tsx` — Unlocalized Results Counter:**
   - Line 54 renders: `{listings.length} {listings.length === 1 ? 'Résultat' : 'Résultats'}`. On Arabic locale, this displays French text in an RTL container.
3. **`src/app/[locale]/rent-agencies/[city]/page.tsx` — English Metadata on French Locale:**
   - Lines 33–37 generate SEO titles in English (`Car Rental Agencies in Casablanca | Best Companies 2026`) when `locale === 'fr'`.
4. **`src/components/layout/Header.tsx` — Unlocalized Search Actions:**
   - Desktop and mobile header search forms use `<form action="/cars" method="GET">` instead of `/${locale}/cars`.
5. **Brand Naming Typo in Agency Detail Page:**
   - `src/app/[locale]/rent-agencies/[city]/[slug]/page.tsx` lines 44 & 58 set title to `${title} | Kayn.ma` (with a K) instead of `Cayn.ma`.
6. **Missing General Cookie/GDPR Consent Banner:**
   - There is no site-wide cookie consent banner for regular marketplace visitors (the existing `/consent` route is solely for vehicle import seller OTP consent).

---

## 6. Suspected Issues & Environmental Limitations

1. **Firebase Authentication in Offline/Local Environments:**
   - Full phone OTP authentication requires Google Cloud billing and live telephony. In local offline development, Firebase Auth tests rely on synthetic auth mocks. This is an expected environment constraint, not an application defect.
2. **Local Disk Image Storage vs Cloud CDN:**
   - Images uploaded via `/api/upload` are stored locally in `/public/uploads`. In multi-container or serverless production deployments (Vercel, AWS ECS), uploads must be connected to an S3-compatible bucket (e.g., Supabase Storage / Cloudflare R2) to prevent file loss on container restarts.
3. **Background Expiration of Old Listings:**
   - The platform lacks an automated cron job or scheduled task to mark listings as `EXPIRED` after 30/60 days. Listings remain `AVAILABLE` indefinitely until manually marked `SOLD` or deleted.

---

## 7. Security & Regression Verification Status

All 6 automated test suites were independently executed against the isolated local test environment. **100% of tests passed with zero regressions.**

| Test Suite | File | Tests Run | Result | Focus Area |
|---|---|:---:|:---:|---|
| **API Security** | `scripts/test-api-security.ts` | 31 | **PASS** | IDOR, auth bypass, rate limiting, rejected listing lock |
| **CRUD & Auth** | `scripts/test-db-integration.ts` | 46 | **PASS** | User roles, listing creation, moderation transitions |
| **Search & Filters** | `scripts/test-search-filters.ts` | 76 | **PASS** | Multi-faceted querying, pagination, Arabic search terms |
| **Lifecycle** | `scripts/test-lifecycle.ts` | 70 | **PASS** | State machines, status updates, deletion cascading |
| **Upload Security** | `scripts/test-image-upload-security.ts` | 21 | **PASS** | Magic bytes, SVG/HTML injection, mime-types, size limits |
| **Static Verification** | `scripts/test-verification.mjs` | 62 | **PASS** | Schema checks, model relations, route syntax |
| **Total Automated** | — | **306** | **100% PASS** | Zero regressions detected |

---

## 8. Database & Environment Integrity Verification

- **Production Access:** Confirmed zero network connections or inspection requests were made to production systems.
- **Environment Files:** Confirmed `.env`, `.env.local`, and `.env.test.local` were never modified.
- **Database Cleanliness:** The local PostgreSQL test database (`cayn_test` on port 5433) contains zero leftover test records (0 test users, 0 test listings).
- **Process Cleanup:** All background test runners and proxy scripts have been cleanly terminated.

---

## 9. Prioritized Remediation Roadmap

```mermaid
graph TD
    subgraph P1["Priority 1: Critical Functional Fixes (Bugs 1, 3, 4)"]
        F1["Fix maxYear query in search/page.tsx"]
        F2["Implement Contact API & wire up contact form"]
        F3["Implement User Profile update API & wire settings"]
    end

    subgraph P2["Priority 2: High & Medium Integration Fixes (Bugs 2, 5, 6, 8)"]
        F4["Fix React key to l.id in search/page.tsx"]
        F5["Add Bearer token in AgencyVehicleForm upload"]
        F6["Honor redirect query param in login/page.tsx"]
        F7["Add index page.tsx for /rent-cars and /rent-cars/[city]"]
    end

    subgraph P3["Priority 3: Localization & UX Polish"]
        F8["Translate AuthModal to Arabic using next-intl"]
        F9["Localize search results counter"]
        F10["Fix 'Kayn.ma' typo to 'Cayn.ma'"]
        F11["Localize Header form actions"]
        F12["Implement listing view incrementer"]
    end

    P1 --> P2 --> P3
```

### Phase 1: Critical Functional Fixes
1. **Search Filter Query:** Update `src/app/[locale]/search/page.tsx` line 28 to include `if (searchParams.maxYear) where.year.lte = Number(searchParams.maxYear);`.
2. **Contact Form Endpoint:** Create `src/app/api/contact/route.ts` with rate limiting, email notification/DB storage, and wire form state in `src/app/[locale]/contact/page.tsx`.
3. **Profile Settings Update:** Create `src/app/api/user/profile/route.ts` (or server action) to validate and persist user name and phone number to PostgreSQL.

### Phase 2: High & Medium Integration Fixes
4. **Search Card React Key:** Change `key={l._id}` to `key={l.id}` in `src/app/[locale]/search/page.tsx` line 60.
5. **Agency Vehicle Upload Auth:** Pass `Authorization: Bearer ${token}` header in `src/components/agency/AgencyVehicleForm.tsx`.
6. **Login Redirect Navigation:** Update `src/app/[locale]/login/page.tsx` to redirect to `redirectPath` instead of hardcoded `'/'`.
7. **Rental Fallback Pages:** Add `src/app/[locale]/rent-cars/page.tsx` and `src/app/[locale]/rent-cars/[city]/page.tsx` redirecting or displaying available cities.

### Phase 3: Localization & Polish
8. **Auth Modal i18n:** Refactor `src/components/auth/AuthModal.tsx` to use `useTranslations('Auth')`.
9. **Listing View Counter:** Add an asynchronous view increment call on listing detail mount with session deduplication.
10. **Typo & Header Actions:** Fix brand name in agency detail metadata and use locale-aware paths in `Header.tsx`.

---

## 10. Final Assessment

The Cayn.ma codebase demonstrates high structural maturity:
- Database architecture, Prisma schema relations, and indexing are clean and well-structured.
- Security controls implemented during the API security audit (such as the rejected listing reactivation guard, centralized listing validation, and imported listing locks) remain **100% effective and intact**.
- The core marketplace flows (browsing listings, filtering, viewing vehicle details, user authentication, and admin moderation) function reliably.
- The identified issues are concentrated in specific frontend integration points (unwired settings, contact form, missing search query parameter) and localization details, all of which are straightforward to remediate in the next phase without requiring architectural overhauls.
