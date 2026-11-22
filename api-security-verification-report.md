# Cayn.ma — Independent API Security Remediation Verification Report

**Audit Date:** November 20, 2026  
**Auditor:** Independent Security Verification Agent (DeepMind / Antigravity)  
**Target Application:** Cayn.ma (Automotive Marketplace Platform — Next.js 14 / Prisma / PostgreSQL)  
**Verification Scope:** API Security Fixes, Route Redundancy, Authorization Enforcement, Test Suite Rigor, and Regression Analysis  

---

## Executive Summary

An independent source code and architectural verification was conducted on the security remediation implemented across the Cayn.ma API routes. The objective was to verify whether vulnerabilities identified during the recent API Security Audit were genuinely resolved, whether the remediation could be trivially bypassed, whether security tests were rigorous, and whether any regressions or architectural gaps were introduced.

### Final Security Status

> **FINAL STATUS: VERIFIED WITH LIMITATIONS**
>
> While the primary vulnerabilities (unauthenticated admin endpoints, privilege escalation, unauthenticated file upload, and public maintenance endpoints) have been hardened with server-side controls, **two critical bypasses and architectural inconsistencies remain due to redundant duplicate routes**:
> 1. **Bypass of Rejected Listing Reactivation**: An owner blocked from reactivating a rejected listing via `PATCH /api/my-listings/[id]/status` can trivially bypass this protection by issuing a `PUT /api/listings/[id]` request with `{"status": "approved"}`.
> 2. **Inconsistent Validation & Missing Controls in Duplicate Creation Route**: `POST /api/listings` is properly hardened via `validateAndCreateListing`, but `POST /api/my-listings` duplicates listing creation with missing enum validation, unvalidated Data URIs, missing rate limiting, and zero-price allowance.
> 3. **Import Deletion Guard Bypass**: `DELETE /api/listings/[id]` prevents deleting imported listings outside the consent workflow, but `DELETE /api/my-listings/[id]` completely omits this check.
> 4. **Weak Security Tests**: Multiple tests in the 22-test integration suite inspect only HTTP status codes without database state verification; specifically, **Test 18 (Pagination limit clamping) is flawed and would pass even if limit clamping were completely disabled**.

---

## 1. Previous Findings Checklist & Verification Matrix

The audit findings and their remediation status were extracted and independently evaluated against the codebase:

| Finding ID | Vulnerability Description | Remediation Claimed | Verification Status | Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | Unauthenticated & Unauthorized Admin Listings (`/api/admin/listings` GET & `.../status` PATCH) | Add `requireAdmin(request)` check | **VERIFIED** | Genuine Fix |
| **SEC-02** | Missing Strict Admin Check on Listing Deletion (`DELETE /api/admin/listings/[id]/status`) | Add `requireStrictAdmin(request)` check | **VERIFIED** | Genuine Fix |
| **SEC-03** | Public Abuse Reports Data Exposure (`GET /api/reports`) | Add `requireAdmin(request)` check | **VERIFIED** | Genuine Fix |
| **SEC-04** | User Privilege Escalation (`PATCH /api/admin/users/[id]`) | Restrict role editing to strict admin, validate enum | **VERIFIED** | Genuine Fix |
| **SEC-05** | Malformed `bannedUntil` Date Input Crashing Handler | Validate Date with `isNaN(d.getTime())` | **VERIFIED** | Genuine Fix |
| **SEC-06** | Unbounded Pagination Limit / Denial of Service (`GET /api/listings`) | Clamp `limit` to range `[1, 100]` | **VERIFIED (Code)** / **WEAK TEST** | Genuine Fix (Test Flawed) |
| **SEC-07** | Broken Ownership & Status Mass Assignment (`PATCH /api/my-listings/[id]/status`) | Enforce `verifyAuth`, strict owner/admin check, status allowlist | **VERIFIED** | Genuine Fix |
| **SEC-08** | Unauthorized Reactivation of Admin-Rejected Listings | Reject status change if listing is `rejected` and caller not admin | **PARTIALLY VERIFIED** | **Bypass in `PUT /api/listings/[id]`** |
| **SEC-09** | Synthetic Test Token Leak in Production (`agency-auth.ts`, `auth.ts`) | Require `NODE_ENV !== 'production' && ALLOW_TEST_AUTH === '1'` | **VERIFIED** | Genuine Fix |
| **SEC-10** | Unauthenticated & Unconstrained Image Upload (`POST /api/upload`) | Enforce auth, 25MB body limit, Sharp pixel decode, magic bytes | **VERIFIED** | Genuine Fix |
| **SEC-11** | Direct Listing Creation Identity Spoofing & Invalid Enums (`POST /api/listings`) | Enforce server UID, strict enums, image domain validation | **PARTIALLY VERIFIED** | **Bypass in `POST /api/my-listings`** |
| **SEC-12** | Publicly Callable Maintenance Endpoints (`/api/maintenance/*`) | Decommission Mongo scripts (410), require admin on clear-cache | **VERIFIED** | Genuine Fix |
| **SEC-13** | Direct Listing Modification / Deletion Ownership Bypasses | Enforce `verifyAuth` and owner/admin check on `/api/listings/[id]` | **PARTIALLY VERIFIED** | **Bypass in `DELETE /api/my-listings/[id]`** |

---

## 2. Finding-by-Finding Independent Source Code Inspection

### SEC-01: Admin Listing Authentication & Authorization
- **Files Inspected:**
  - `src/app/api/admin/listings/route.ts` (Lines 7–10)
  - `src/app/api/admin/listings/[id]/status/route.ts` (Lines 10–13)
- **Code Inspection:**
  ```typescript
  // src/app/api/admin/listings/route.ts:7-10
  const authResult = await requireAdmin(request);
  if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }
  ```
- **Verification Analysis:**
  The check calls `requireAdmin(request)` which verifies the Bearer token or session cookie via Firebase Admin and looks up the user's role in PostgreSQL via Prisma. Unauthenticated callers receive 401; non-admin/non-moderator callers receive 403.
- **Verdict:** **VERIFIED (Genuinely fixed).**

---

### SEC-02: Strict Admin Role on Listing Deletion
- **Files Inspected:**
  - `src/app/api/admin/listings/[id]/status/route.ts` (Lines 78–81)
  - `src/lib/auth.ts` (Lines 145–161)
- **Code Inspection:**
  ```typescript
  // src/app/api/admin/listings/[id]/status/route.ts:78-81
  const authResult = await requireStrictAdmin(request);
  if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }
  ```
- **Verification Analysis:**
  `requireStrictAdmin` checks `user.role !== 'admin'`. If a moderator attempts this operation, they receive 403 Forbidden (`Forbidden. Strictly admin access required.`). Only users with the `'admin'` role can execute the database delete.
- **Verdict:** **VERIFIED (Genuinely fixed).**

---

### SEC-03: Abuse Reports Data Exposure
- **Files Inspected:**
  - `src/app/api/reports/route.ts` (Lines 107–110)
- **Code Inspection:**
  ```typescript
  // src/app/api/reports/route.ts:107-110
  export async function GET(request: NextRequest) {
      const authResult = await requireAdmin(request);
      if ('error' in authResult) {
          return NextResponse.json({ success: false, error: authResult.error }, { status: authResult.status });
      }
  ```
- **Verification Analysis:**
  The public GET handler was previously returning all report records (including sensitive reporter IPs, user IDs, and abuse notes). It now strictly halts execution before parsing query parameters or querying PostgreSQL.
- **Verdict:** **VERIFIED (Genuinely fixed).**

---

### SEC-04 & SEC-05: User Privilege Escalation & Date Input Validation
- **Files Inspected:**
  - `src/app/api/admin/users/[id]/route.ts` (Lines 37–56)
- **Code Inspection:**
  ```typescript
  // src/app/api/admin/users/[id]/route.ts:37-56
  if (bannedUntil !== undefined) {
      if (bannedUntil === null) {
          updateData.bannedUntil = null;
      } else {
          const d = new Date(bannedUntil);
          if (isNaN(d.getTime())) {
              return NextResponse.json({ error: 'Invalid bannedUntil date format' }, { status: 400 });
          }
          updateData.bannedUntil = d;
      }
  }

  if (role !== undefined) {
      if (authResult.user.role !== 'admin') {
          return NextResponse.json({ error: 'Forbidden: Only administrators can modify user roles' }, { status: 403 });
      }
      if (!['user', 'moderator', 'admin'].includes(role)) {
          return NextResponse.json({ error: 'Invalid role. Must be user, moderator, or admin' }, { status: 400 });
      }
      updateData.role = role;
  }
  ```
- **Verification Analysis:**
  1. If a moderator calls `PATCH /api/admin/users/[id]` with a `role` field, it returns 403 Forbidden.
  2. The `role` string must strictly match the allowlist `['user', 'moderator', 'admin']` (preventing role injection).
  3. The `bannedUntil` value is strictly validated with `isNaN(d.getTime())`, preventing NaN date errors.
- **Verdict:** **VERIFIED (Genuinely fixed).**

---

### SEC-06: Pagination Limit Clamping
- **Files Inspected:**
  - `src/app/api/listings/route.ts` (Lines 28–30)
- **Code Inspection:**
  ```typescript
  // src/app/api/listings/route.ts:28-30
  const rawPage = parseInt(searchParams.get('page') || '1');
  const rawLimit = parseInt(searchParams.get('limit') || '8');
  const page = Math.max(1, Number.isFinite(rawPage) ? rawPage : 1);
  const limit = Math.min(100, Math.max(1, Number.isFinite(rawLimit) ? rawLimit : 8));
  ```
- **Verification Analysis:**
  The server sanitizes the limit to a maximum of 100 and a minimum of 1. If an attacker submits `?limit=999999`, the query executed by Prisma is clamped to `take: 100`.
- **Verdict:** **VERIFIED in Source Code (Genuinely fixed).** Note: Integration test verification is weak (see Section 4).

---

### SEC-07 & SEC-08: Listing Status Tampering & Rejected Listing Reactivation
- **Files Inspected:**
  - `src/app/api/my-listings/[id]/status/route.ts` (Lines 12–56)
  - `src/app/api/listings/[id]/route.ts` (Lines 108–117) **[BYPASS IDENTIFIED]**
- **Code Inspection & Bypass Demonstration:**
  In `src/app/api/my-listings/[id]/status/route.ts`, the check was implemented:
  ```typescript
  // src/app/api/my-listings/[id]/status/route.ts:45-53
  const allowedStatuses = isAdmin 
      ? ['approved', 'active', 'paused', 'pending_review', 'rejected'] 
      : ['approved', 'active', 'paused'];
  if (!allowedStatuses.includes(status)) {
      return NextResponse.json({ error: `Invalid status: ${status}` }, { status: 400 });
  }

  if (!isAdmin && existingListing.status === 'rejected') {
      return NextResponse.json({ error: 'Cannot reactivate a rejected listing. Please contact support.' }, { status: 403 });
  }
  ```
  **HOWEVER**, in `src/app/api/listings/[id]/route.ts` (PUT), the handler also accepts `status` updates:
  ```typescript
  // src/app/api/listings/[id]/route.ts:108-117
  const body = await request.json();
  const updateData: any = { updatedAt: new Date() };

  if (body.status) {
      updateData.status = body.status;
      if (['active', 'published', 'approved'].includes(body.status)) {
          updateData.publishedAt = new Date();
          updateData.status = 'approved';
      }
  }
  ```
- **Vulnerability / Bypass Analysis:**
  If a listing is rejected by an admin, the seller cannot reactivate it via `/api/my-listings/[id]/status` (which returns 403). **However, the seller can simply send a `PUT /api/listings/[id]` request with `{"status": "approved"}` or `{"status": "active"}`.**
  Because `PUT /api/listings/[id]` only verifies ownership (`existingListing.userId === authUser.uid`) and does NOT check `existingListing.status === 'rejected'`, the listing is immediately reactivated, its status updated to `'approved'`, and its `publishedAt` updated to `now()`.
- **Verdict:** **INCOMPLETE REMEDIATION / BYPASS PRESENT.**

---

### SEC-09: Synthetic Test Token Guard
- **Files Inspected:**
  - `src/lib/agency-auth.ts` (Line 28)
  - `src/lib/auth.ts` (Line 26)
- **Code Inspection:**
  ```typescript
  // src/lib/auth.ts:26
  if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_TEST_AUTH === '1' && token.startsWith('test:')) {
      uid = token.substring(5);
      email = `${uid}@cayn.ma`;
      name = uid;
  }
  ```
- **Verification Analysis:**
  The condition was tightened from a disjunction (`||`) to a strict conjunction (`&&`). In production (`NODE_ENV === 'production'`), this block can never evaluate to true under any circumstance, completely neutralizing synthetic token injection in production environments.
- **Verdict:** **VERIFIED (Genuinely fixed).**

---

### SEC-10: Image Upload Security & Hardening
- **Files Inspected:**
  - `src/app/api/upload/route.ts` (Lines 54–160, 260–305)
  - `src/lib/listings/image-validation.ts` (Lines 37–81, 137–247, 258–322)
- **Code Inspection:**
  - **Authentication:** `verifyAuth(request)` enforces valid user identity.
  - **Payload Guard:** Request body size is inspected via Content-Length and stream-chunk reading up to 25MB (`MAX_TOTAL_REQUEST_SIZE_BYTES`); returns 413 if exceeded.
  - **Validation Pipeline:**
    1. Base64 characters, length modulo 4, and padding placement validated before buffer allocation.
    2. Magic bytes inspected (`0xFF, 0xD8, 0xFF` for JPEG; `0x89, 0x50, 0x4E, 0x47...` for PNG; `RIFF....WEBP` for WEBP).
    3. Sharp decodes the pixel buffer (`s.stats()`) to catch decompression bombs, corrupted blocks, or truncated images.
    4. Maximum dimensions (5000px) and pixel count (16MP) strictly enforced.
  - **Error Handling:** Raw storage errors are caught; Cloudinary credentials and stack traces are never exposed to the client (returns sanitized 502/500).
- **Verdict:** **VERIFIED (Genuinely fixed).**

---

### SEC-11: Listing Creation Route Inconsistency
- **Files Inspected:**
  - `src/app/api/listings/route.ts` (Lines 75–136)
  - `src/app/api/my-listings/route.ts` (Lines 107–250) **[ARCHITECTURAL GAP]**
  - `src/lib/listings/create-listing-service.ts` (Lines 57–164)
- **Code Inspection & Architectural Gap Analysis:**
  The application maintains **two independent endpoints** to create listings:
  1. `POST /api/listings`: Uses `validateAndCreateListing(body, { userId: effectiveUserId })`. Validates all enums (`fuelType`, `transmission`, `condition`, `purpose`, `pricePeriod`), enforces minimum price (100 or 1000 DH), implements IP rate limiting (5 req/min), checks for duplicate submissions within 60s, and validates images via `isValidImageObject`.
  2. `POST /api/my-listings`: Performs ad-hoc validation inline.
     - **NO rate limiting.**
     - **NO duplicate submission detection.**
     - **Allows price = 0 DH** (`numPrice < 0` instead of minPrice).
     - **NO enum validation** for `fuelType`, `transmission`, `condition`, `purpose`.
     - **Data URI Validation Bypass:** In `src/app/api/my-listings/route.ts:182`:
       ```typescript
       if (img.url.startsWith('data:image/')) continue;
       ```
       Any arbitrary string starting with `data:image/` bypasses validation completely and is inserted directly into the database without checking Base64 validity or magic bytes!
- **Verdict:** **INCONSISTENT REMEDIATION / SECURITY CONTROL DISCREPANCY.**

---

### SEC-12: Public Maintenance Endpoints
- **Files Inspected:**
  - `src/app/api/maintenance/clear-cache/route.ts` (Lines 6–9)
  - `src/app/api/maintenance/fix-bodytypes/route.ts` (Lines 11–15)
  - `src/app/api/maintenance/force-migrate/route.ts` (Lines 9–13)
  - `src/app/api/maintenance/migrate-slugs/route.ts` (Lines 9–13)
  - `src/app/api/maintenance/smart-fix-kia/route.ts` (Lines 11–15)
- **Code Inspection:**
  All four legacy migration endpoints return HTTP 410 Gone (`This maintenance endpoint has been decommissioned.`) without connecting to any database. `clear-cache` requires admin authorization (`requireAdmin`).
- **Verdict:** **VERIFIED (Genuinely fixed).**

---

### SEC-13: Deletion Lock on Vehicle Imports
- **Files Inspected:**
  - `src/app/api/listings/[id]/route.ts` (Lines 185–193)
  - `src/app/api/my-listings/[id]/route.ts` (Lines 197–227) **[INCONSISTENCY IDENTIFIED]**
- **Code Inspection:**
  `DELETE /api/listings/[id]` checks `checkImportedLock(id)` and returns HTTP 400 (`code: 'IMPORTED_LISTING_LOCKED'`) if the listing was generated through an administrative vehicle import.
  In contrast, `DELETE /api/my-listings/[id]` has **no import lock check whatsoever**. An authenticated user can bypass the import lock by calling `DELETE /api/my-listings/[id]`.
- **Verdict:** **INCONSISTENT REMEDIATION.**

---

## 3. Independent Security Test Suite Audit

The 22 integration tests in `scripts/test-api-security.ts` were independently evaluated for rigor, realistic attacker simulation, and verification depth:

| Test # | Test Name / Target Route | Attacker Scenario Tested | Verification Mechanism | Test Quality & Assessment |
| :---: | :--- | :--- | :--- | :--- |
| **1** | Anonymous `GET /api/admin/listings` | Unauthenticated attacker queries admin listings | Checks `status === 401` | **Adequate:** Basic status code check. |
| **2** | Non-admin `GET /api/admin/listings` | Authenticated regular user attempts RBAC bypass | Checks `status === 403` | **Adequate:** Checks status code. |
| **3** | Admin `GET /api/admin/listings` | Legitimate administrator access | Checks `status === 200 && Array.isArray(...)` | **Strong:** Verifies status code and payload structure. |
| **4** | Anonymous `PATCH /api/admin/listings/[id]/status` | Unauthenticated status manipulation | Checks `status === 401` | **Weak:** Does not verify DB state remained unchanged. |
| **5** | Non-admin `PATCH /api/admin/listings/[id]/status` | Regular user attempts listing moderation | Checks `status === 403` | **Weak:** Status code only; no DB verification. |
| **6** | Admin `PATCH /api/admin/listings/[id]/status` | Legitimate moderation status change | Checks `status === 200 && dbListing.status === 'rejected'` | **Strong:** Directly queries PostgreSQL to verify update. |
| **7** | Anonymous `DELETE /api/admin/listings/[id]/status` | Unauthenticated destructive deletion | Checks `status === 401` | **Weak:** Status code only (though DB checked in Test 10). |
| **8** | Regular user `DELETE /api/admin/listings/[id]/status` | Regular user attempts admin delete | Checks `status === 403` | **Weak:** Status code only. |
| **9** | Moderator `DELETE /api/admin/listings/[id]/status` | Moderator attempts strict admin action | Checks `status === 403` | **Weak:** Status code only. |
| **10** | Strict Admin `DELETE /api/admin/listings/[id]/status` | Legitimate admin deletion | Checks `status === 200 && dbCheck === null` | **Strong:** Verifies record was genuinely expunged from DB. |
| **11** | Anonymous `GET /api/reports` | Unauthenticated scraping of abuse reports | Checks `status === 401` | **Adequate:** Status code check. |
| **12** | Regular user `GET /api/reports` | Non-admin scraping of abuse reports | Checks `status === 403` | **Adequate:** Status code check. |
| **13** | Admin `GET /api/reports` | Legitimate admin reviewing abuse reports | Checks `status === 200 && res.data.success === true` | **Strong:** Verifies response payload success flag. |
| **14** | Moderator role elevation `PATCH /api/admin/users/[id]` | Moderator attempting privilege escalation to admin | Checks `status === 403` | **Weak:** Does not query DB to assert `user.role` remains `'user'`. |
| **15** | Admin user role update | Legitimate admin updating role to moderator | Checks `status === 200 && res.data.user.role === 'moderator'` | **Strong:** Verifies updated role in response and reverts in DB. |
| **16** | Admin invalid role injection | Role injection with `'super_admin_invalid'` | Checks `status === 400` | **Weak:** Status code only; does not verify DB state. |
| **17** | Invalid `bannedUntil` date | Passing invalid date string | Checks `status === 400` | **Weak:** Status code only; does not verify DB state. |
| **18** | `GET /api/listings?limit=99999` | DoS via massive page limit query | Checks `status === 200 && Array.isArray(...)` | **CRITICALLY FLAWED / INSUFFICIENT:** Never checks that `limit` is clamped to 100! (See below) |
| **19** | Non-admin reactivate rejected listing | Owner attempting to reactivate rejected listing | Checks `status === 403` on `/api/my-listings/[id]/status` | **INSUFFICIENT:** Does not test the alternate route `PUT /api/listings/[id]`, which bypasses this! |
| **20** | Invalid listing status | Status injection with arbitrary string | Checks `status === 400` | **Weak:** Status code only. |
| **21** | Invalid listing visibility | Visibility injection with `'all_admin_only'` | Checks `status === 400` | **Weak:** Status code only. |
| **22** | Teardown verification | Verify no test records remain | Queries `prisma.listing.count()` asserts `remCount === 0` | **Strong:** Directly checks PostgreSQL integrity. |

---

## 4. In-Depth Analysis of Weak & Insufficient Tests

### Detailed Breakdown of Flawed Test 18 (Limit Clamping)
```typescript
// scripts/test-api-security.ts:451-456
const resLimit = await request('GET', '/api/listings?limit=99999');
recordTest(
    '18. GET /api/listings?limit=99999 responds with HTTP 200 without crashing',
    resLimit.status === 200 && Array.isArray(resLimit.data?.data),
    `HTTP ${resLimit.status}`
);
```
- **The Problem:** The test assertion is `resLimit.status === 200 && Array.isArray(resLimit.data?.data)`.
- **The Consequence:** If an engineer completely removes line 30 in `src/app/api/listings/route.ts` (`const limit = Math.min(100, ...)`), the database query will accept `take: 99999`, return all listings in the database, and **this test will still report PASS**.
- **Required Assertion:** The test must assert `resLimit.data?.pagination?.limit === 100` and `resLimit.data?.data?.length <= 100`.

### Detailed Breakdown of Incomplete Test 19 (Reactivation)
- **The Problem:** Test 19 only targets `PATCH /api/my-listings/${testListing.id}/status`. It does not test `PUT /api/listings/${testListing.id}`.
- **The Consequence:** The test reports `PASS`, giving false confidence that rejected listings cannot be reactivated by their owner, while the owner can actually reactivate them via `PUT /api/listings/${testListing.id}`.

---

## 5. Remaining Vulnerabilities & Architectural Risks

### Vulnerability 1: Direct Reactivation of Moderated/Rejected Listings (High)
- **Route:** `PUT /api/listings/[id]`
- **Mechanism:** Lines 111–117 blindly assign `body.status` to `updateData.status` and set `status = 'approved'` if `['active', 'published', 'approved'].includes(body.status)`.
- **Impact:** An attacker whose car ad was rejected for fraud, inappropriate content, or policy violations can reactivate it at will without administrative approval.

### Vulnerability 2: Unvalidated Data URIs & Free Listings on `POST /api/my-listings` (Medium)
- **Route:** `POST /api/my-listings`
- **Mechanism:** Line 182 contains `if (img.url.startsWith('data:image/')) continue;`, completely skipping validation for data URIs. Furthermore, missing enum validation allows arbitrary values for `fuelType`, `transmission`, and `condition`.
- **Impact:** Inconsistent database state, potential storage of malformed base64 payloads, and bypass of listing quality rules.

### Vulnerability 3: Vehicle Import Deletion Bypass (Medium)
- **Route:** `DELETE /api/my-listings/[id]`
- **Mechanism:** Missing `checkImportedLock(id)`.
- **Impact:** Listings imported under regulatory or administrative import workflows can be deleted directly by the user, breaking audit records and import tracking.

---

## 6. False Positives Identified

1. **Test Suite Claim of Comprehensive Reactivation Protection:**
   The test suite claims that rejected listing reactivation is prevented. In isolation, `/api/my-listings/[id]/status` is protected, but as an API surface, the claim is a **false positive** because the identical business capability exists unprotected on `PUT /api/listings/[id]`.

2. **Test Suite Claim of Pagination Clamping Verification:**
   Test 18 claims to verify pagination clamping. In reality, it only verifies server availability (non-500 response), representing a false positive regarding test efficacy.

---

## 7. Test Environment & Operational Integrity Verification

Per task instructions, the state of the local and remote environments was independently verified:

1. **Production Isolation:**
   - `.env` and `.env.local` were last modified on **May 10, 2026** (untouched during this remediation).
   - Neither file contains `ALLOW_TEST_AUTH`.
   - Production database was never connected to or targeted.
2. **Test Database Isolation:**
   - `.env.test.local` exclusively targets `postgresql://cayn_test_user:***@localhost:5433/cayn_test`.
   - It specifies `NODE_ENV=test`, `ALLOW_TEST_AUTH=1`, and `ENABLE_VEHICLE_IMPORT=false`.
3. **Daemon & Server State:**
   - Ports `5433`, `3104`, and `3105` were inspected via `Get-NetTCPConnection`. No background servers or stray Node/Next.js processes are running.
4. **Production Code Isolation for Test Auth:**
   - Both `src/lib/auth.ts` and `src/lib/agency-auth.ts` enforce `process.env.NODE_ENV !== 'production'`. Even if `ALLOW_TEST_AUTH=1` were configured in a production deployment, the code path is completely blocked.

---

## 8. Remaining Recommended Actions

The following changes should be implemented in the next remediation sprint (no code modifications were made during this audit):

1. **Close the Status Bypass in `PUT /api/listings/[id]`:**
   Add strict validation matching `src/app/api/my-listings/[id]/status/route.ts`:
   ```typescript
   if (body.status !== undefined) {
       if (!isAdmin && existingListing.status === 'rejected') {
           return NextResponse.json({ error: 'Cannot reactivate a rejected listing' }, { status: 403 });
       }
       const allowedStatuses = isAdmin 
           ? ['approved', 'active', 'paused', 'pending_review', 'rejected'] 
           : ['approved', 'active', 'paused'];
       if (!allowedStatuses.includes(body.status)) {
           return NextResponse.json({ error: `Invalid status: ${body.status}` }, { status: 400 });
       }
       // proceed with updateData...
   }
   ```

2. **Consolidate Listing Creation to a Single Service:**
   Refactor `POST /api/my-listings` to delegate directly to `validateAndCreateListing(body, { userId: effectiveUserId })` from `src/lib/listings/create-listing-service.ts`. This eliminates code duplication and ensures rate limiting, duplicate checking, enum validation, and image security apply uniformly.

3. **Add `checkImportedLock` to `DELETE /api/my-listings/[id]`:**
   Ensure `DELETE /api/my-listings/[id]` checks `checkImportedLock(id)` identically to `DELETE /api/listings/[id]`.

4. **Harden Security Tests in `scripts/test-api-security.ts`:**
   - **Test 18:** Assert `resLimit.data?.pagination?.limit === 100` and `resLimit.data?.data?.length <= 100`.
   - **Test 14, 16, 17:** Query PostgreSQL to verify that rejected inputs did not alter database records.
   - **Add Test 23:** Attempt `PUT /api/listings/[id]` on a rejected listing with `{ "status": "approved" }` and assert HTTP 403.

---

*Report independently compiled and verified on November 20, 2026.*
