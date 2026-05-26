# Admin Panel — Full Audit Report
**Date:** May 2026 | **Repo:** skss-admin (post-previous-fixes)
**Previous fixes verified:** ✅ save-stock validation, ✅ orders/[id] tracking ID check, ✅ middleware rate-limiter comment

---

## Page-by-Page Audit Summary

| Page | Status | Notes |
|------|--------|-------|
| `/login` | ✅ Clean | Role check, blocked-user guard, window.location.href for cookie propagation |
| `/dashboard` | ✅ Clean | Parallel DB queries, error state, retry button, revenue RPC graceful fallback |
| `/orders` | ✅ Clean | Two-step name/email search, pagination, URL status param |
| `/orders/[id]` | ✅ Clean | Valid transition enforcement, tracking ID required, stock restore on cancel |
| `/products` | ✅ Clean | Permission-gated delete, debounced search, confirm dialog |
| `/products/new` | ✅ Clean | Slug uniqueness check, image type/size validation |
| `/products/[id]` | ✅ Clean | Slug uniqueness on edit, negative stock blocked |
| `/products/bulk` | 🟡 Medium | **No row limit** — can timeout Vercel function |
| `/customers` | ✅ Clean | Block/unblock confirm, search, pagination |
| `/staff` | 🟠 High | **getSession() used for token** — should use refreshSession() |
| `/stock` | ✅ Clean | Batch save via API, CSV import with column validation |
| `/coupons` | ✅ Clean | Expiry validation, per-user limit check, duplicate code check |
| `/returns` | ✅ Clean | Approve/reject with confirm dialog |
| `/reviews` | ✅ Clean | Approve syncs product average_rating, delete with confirm |
| `/notifications` | 🟡 Medium | **N+1 queries on mark-all-read** — fires one API call per notification |
| `/banners` | ✅ Clean | Multi-slide support, image/video upload, ordering |
| `/categories` | ✅ Clean | Slug auto-generation, image upload |
| `/config` | ✅ Clean | Setup keys masked in UI, integration tests (Cloudinary, Resend, Shiprocket) |
| `/permissions` | ✅ Clean | Superadmin-only, matches middleware defaults |
| `/pages` | 🟢 Low | `console.warn` on execCommand (benign — browser compatibility check) |
| `/flash-sales` | ✅ Clean | End date > start date validated |
| `/occasions` | ✅ Clean | Image upload, ordering |
| `/lookbook` | ✅ Clean | Image upload, ordering |
| `/fabric-guide` | ✅ Clean | CRUD, ordering |
| `/weavers` | ✅ Clean | Image upload, CRUD |
| `/reset` | 🔴 Critical | **`/api/reset-data` route does not exist** — Reset button always 404s |
| `orders/id/page.tsx` | 🟡 Note | Stale re-export — should be deleted per previous audit instructions |
| `products/id/page.tsx` | 🟡 Note | Same as above |
| `middleware.ts` | ✅ Clean | RBAC, rate limiter with new documentation comment |

---

## 🔴 CRITICAL

### BUG-1: Reset Page — `/api/reset-data` Route Missing
**File:** `app/reset/page.tsx` calls `fetch('/api/reset-data', ...)` but this API route **does not exist anywhere in the codebase**.

Every time a superadmin clicks "Proceed with Reset", the browser gets a 404 response. The page reads `res.json()` on a 404 HTML body which throws a parse error, and the catch block shows `"Reset failed: SyntaxError: Unexpected token '<'"`.

The Reset page UI, the RESET confirmation text input, and the checkbox selections all work — but the actual operation never runs.

**Fix:** Created `app/api/reset-data/route.ts` with superadmin auth check and three operations: reset stock to 0, clear carts, delete test orders. ✅ Fixed in zip.

---

## 🟠 HIGH

### BUG-2: Staff Page — `getSession()` Used for Security-Sensitive Token
**File:** `app/staff/page.tsx` — `getToken()` function line 43

`getSession()` reads the JWT from browser `localStorage` without server validation. If a session token has been revoked (e.g. after a password change or admin block), the stale token is still returned. For staff management operations — promote user, change role, remove staff — this creates a security gap.

**Fix:** Replaced `getSession()` with `refreshSession()` which always validates with Supabase before returning a token. ✅ Fixed in zip.

---

## 🟡 MEDIUM

### BUG-3: Notifications — N+1 Queries on "Mark All Read"
**File:** `app/notifications/page.tsx`

Both `markAllRead()` and the auto-mark timer fire **one `adminWrite()` call per notification**. With 50 unread notifications, that's 50 sequential HTTP round trips — each going through `adminWrite → /api/admin-write → Supabase`. On a slow connection this takes several seconds, and under load it can hit Vercel's rate limits.

**Fix:** Replaced with a single `supabase.from(...).update({ is_read: true }).eq('is_read', false)` batch update. ✅ Fixed in zip.

---

### BUG-4: Bulk Products — No Row Limit
**File:** `app/products/bulk/page.tsx`

The "Add Row" button has no upper limit. Each row on save triggers a Cloudinary upload + API call to `/api/create-product`. With 30+ rows, the save operation easily exceeds Vercel's 10-second serverless function timeout, causing a mid-batch failure with some products created and some not — a silent partial state.

**Fix:** Capped at 20 rows with a clear toast message. ✅ Fixed in zip.

---

## 🟢 LOW / CODE QUALITY

### L-1: `pages/page.tsx` — `console.warn` in Production
**Line 58:** `console.warn('execCommand not supported:', cmd)` — fires whenever a formatting button is clicked in a browser that doesn't support `document.execCommand`. This is IE-era code and modern browsers all support it, so it rarely fires, but it's unnecessary noise in prod console.

### L-2: Stale `orders/id/page.tsx` and `products/id/page.tsx` Still Present
Despite the previous audit's DELETE instructions being committed (the `.md` files are there), the actual `page.tsx` files still exist. These create literal routes `/orders/id` and `/products/id` — an admin who navigates to `/orders/id` would see the real order detail page (via the re-export), which is confusing.

**Action:** Run `git rm app/orders/id/page.tsx app/products/id/page.tsx` and commit.

### L-3: `AdminLayout` — `console.error` in ErrorBoundary
**Line 22:** `console.error('Admin panel error:', error, info)` inside the ErrorBoundary's `componentDidCatch`. This is actually fine practice for an error boundary — it helps with debugging. However, adding Sentry here would be more useful than `console.error` in production.

### L-4: `notifications/page.tsx` — Polling at 30s
The Supabase Realtime subscription is in place (good), but there's no fallback polling. If the realtime websocket drops (common on mobile), new notifications don't appear until page reload.

---

## Files Changed in This Fix Package

| File | Change |
|------|--------|
| `app/api/reset-data/route.ts` | **NEW** — missing route that Reset page calls |
| `app/staff/page.tsx` | `getSession()` → `refreshSession()` in `getToken()` |
| `app/notifications/page.tsx` | N+1 mark-all-read → single batch UPDATE |
| `app/products/bulk/page.tsx` | Add 20-row limit with clear error message |
