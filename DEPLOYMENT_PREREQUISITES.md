# Deployment Prerequisites — Cayn.ma

> Last updated: 2026-11-21

This document tracks all items that must be completed **before deploying to staging or production**.
It is updated after each audit or remediation phase.

---

## ✅ Completed (Safe to Deploy)

| # | Item | Resolved In |
|---|------|-------------|
| 1 | TypeScript compiles with 0 errors | Functional Remediation |
| 2 | 344 integration/security tests passing | Final Verification |
| 3 | `maxYear` / `minYear` search filters corrected | Bug 1 — Remediation |
| 4 | React listing key uses stable UUID | Bug 2 — Remediation |
| 5 | Agency vehicle image upload sends auth token | Bug 3 — Remediation |
| 6 | Login redirect validated (no open redirect) | Bug 4 — Remediation |
| 7 | Listing views counter implemented (`useEffect` guard) | Bug 5 — Remediation |
| 8 | Formal Prisma migration created for `Listing.views` | 2026-11-21 |

---

## 🟠 Pending — Must Complete Before Deployment

### P1 — Apply `Listing.views` Migration on Target Database

**Migration file:** `prisma/migrations/20261121000000_add_listing_views/migration.sql`

**What it does:** Adds `views INTEGER NOT NULL DEFAULT 0` to the `Listing` table.

**How to apply (staging/production):**
```bash
npx prisma migrate deploy
```
> Run this as part of the deployment pipeline **before** starting the Next.js server.
> `IF NOT EXISTS` guard prevents failure if column already exists.

**Risk:** LOW — `ADD COLUMN` with a constant default is non-locking on PostgreSQL 14+.

---

### P2 — Cloudinary Configuration

The image upload route returns HTTP 503 `"External image storage service is not configured"` when `CLOUDINARY_*` environment variables are absent.

**Required env vars for production:**
```
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
```

---

### P3 — Firebase Configuration

Real JWT authentication requires valid Firebase project credentials.

**Required env vars for production:**
```
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
FIREBASE_ADMIN_PROJECT_ID=...
FIREBASE_ADMIN_CLIENT_EMAIL=...
FIREBASE_ADMIN_PRIVATE_KEY=...
```

---

### P4 — Contact Form Backend

The contact form (`/contact`) has no backend handler. It currently has no submission path.

**Options (choose one before deploying):**
- Integrate an email provider (Resend, SendGrid, Mailgun).
- Store messages in a `ContactMessage` DB table.
- Use a third-party form service (Formspree, etc.).

**Impact if unresolved:** Contact form submissions are silently lost.

---

### P5 — Performance Audit

Not yet performed. Pending.

---

### P6 — SEO Audit

Not yet performed. Pending.

---

### P7 — Deployment Readiness Audit

Not yet performed. Pending.

---

## ℹ️ Not Blocking (Known Limitations)

| Item | Notes |
|------|-------|
| Profile Settings | Server action exists; end-to-end requires real Firebase session. |
| Rent-Cars routes | Implemented under existing localized routes; links corrected. |
| Cloudinary asset cleanup on delete | By design — Cloudinary assets are not auto-deleted when listings are removed. |

---

## 📋 Audit Checklist

| Phase | Status |
|-------|--------|
| Functional Bug Remediation | ✅ Complete |
| Final Functional Verification (344 tests) | ✅ Complete |
| `Listing.views` Migration | ✅ Created (pending apply on deploy) |
| Performance Audit | 🔲 Pending |
| SEO Audit | 🔲 Pending |
| Deployment Readiness Audit | 🔲 Pending |
| Safe Deployment Plan | 🔲 Pending |
| Production Deployment | 🔲 Pending (requires all above) |
