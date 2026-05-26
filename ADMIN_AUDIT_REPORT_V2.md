# Admin Panel — Deep Audit Report (Round 2)
**Date:** May 2026 | **Repo:** skss-admin (post all previous fixes)
**Audit scope:** Logical, semantic, systematic, and runtime errors across all 29 pages and API routes

---

## All Previously Fixed Issues — Verified ✅

| Fix | Verified |
|-----|---------|
| `/api/reset-data` route created | ✅ Present and correct |
| `staff/page.tsx` — `getSession()` → `refreshSession()` | ✅ Fixed |
| `notifications/page.tsx` — N+1 mark-all-read → batch UPDATE | ✅ Fixed |
| `products/bulk/page.tsx` — `addRow()` capped at 20 rows | ✅ Fixed |
| `api/save-stock/route.ts` — stock value validation | ✅ Fixed |
| `orders/[id]/page.tsx` — tracking ID required when shipping | ✅ Fixed |
| `middleware.ts` — rate limiter serverless caveat documented | ✅ Fixed |

---

## New Bugs Found in This Audit

### 🔴 BUG-1 (Critical): Config Page — Razorpay "Test Connection" Always Fails
**File:** `app/config/page.tsx` line 432

`testConnection('razorpay')` calls `POST /api/test-razorpay` — but this route **does not exist**. When an admin clicks "Test Connection" on the Razorpay section, the request returns a 404, the catch block fires, and `testResults.razorpay` is set to `'fail'`. The button shows a red "Failed — check keys" badge even with valid credentials.

The other test routes exist (`test-resend`, `test-cloudinary`, `test-shiprocket`) — only Razorpay was missing.

**Fix:** Created `app/api/test-razorpay/route.ts` that calls `GET /v1/orders?count=1` with Basic auth to verify the credentials. ✅

---

### 🔴 BUG-2 (Critical): Orders Detail — WhatsApp Notification Always 401 Silently
**File:** `app/orders/[id]/page.tsx` line 183

When an admin marks an order as "Shipped" and a customer has WhatsApp opted in, the code calls:
```
fetch('/api/whatsapp', { headers: { 'Content-Type': 'application/json' } })
```

The `/api/whatsapp` route was hardened in a previous audit to **require a `Bearer` token** in the `Authorization` header. Since no token is sent, the route returns 401. The call is wrapped in `try { } catch {}` so the error is completely swallowed. The admin sees "WhatsApp notification sent!" (optimistic `setWaNotified(true)`) but nothing was actually sent.

**Fix:** Fetch the current session token and include `Authorization: Bearer ${token}` in the request headers. ✅

---

### 🟠 BUG-3 (High): Returns Page — Spinner Stuck in 3 Situations
**File:** `app/returns/page.tsx`

The `update()` function has three separate paths that leave the loading spinner running forever:

**A — Spinner appears before user decides:** `setUpdating(id)` is called immediately at the start of `update()`, before `await confirm(...)`. The Approve/Reject buttons show a spinner while the confirmation dialog is visible.

**B — User clicks "Cancel" on confirm dialog:** `if (!ok) return` exits the function without calling `setUpdating(null)`. The spinner never stops.

**C — API request fails:** `if (!res.ok) { ...; return }` exits without calling `setUpdating(null)`. The spinner never stops after an HTTP error.

**Fix:** Moved `setUpdating(id)` to after the confirmation, and wrapped the async operation in `try/finally` so `setUpdating(null)` always runs. ✅

---

### 🟠 BUG-4 (High): Bulk Products — Drag & Drop Bypasses Row Limit
**File:** `app/products/bulk/page.tsx`

The "Add Row" button correctly checks `MAX_BULK_ROWS = 20` before adding. However, `handleMultipleImages()` — triggered when the admin drops multiple image files at once — creates one row per file with **no limit check**. Dropping 30+ images creates 30+ rows, which then causes Vercel timeout on save (each row is one Cloudinary upload + one API call).

**Fix:** `handleMultipleImages` now checks available slots against `MAX_BULK_ROWS`, slices the file list, and shows a clear message if any files were skipped. ✅

---

## Low / Informational Issues (No Fix Required)

### L-1: `orders/id/page.tsx` and `products/id/page.tsx` Still Present
The DELETE instructions from the previous audit exist as `.md` files but the actual `page.tsx` files were not deleted. These create literal routes `/orders/id` and `/products/id`.

**Action:** Run manually:
```bash
git rm app/orders/id/page.tsx app/products/id/page.tsx
git commit -m "fix: remove stale literal routes"
```

### L-2: `pages/page.tsx` — `console.warn` in execCommand
Line 58: `console.warn('execCommand not supported:', cmd)` — benign compatibility check. Modern browsers always support `execCommand`. This fires only as a fallback and is not user-facing.

### L-3: `reset/page.tsx` — `selected` Reset Happens Outside `try/catch`
Lines 74–77: `setSelected([])`, `setConfirming(false)`, `setConfirmText('')`, `setLoading(false)` are called in the `finally`-equivalent outside the try block — actually correct since they're after `catch` but there's no `finally`. If `res.json()` throws (e.g. server returns HTML on network error), these cleanup calls still run, which is the desired behavior. Not a bug.

### L-4: `config/page.tsx` — Secrets Stored as Plaintext in Supabase
The Config page correctly notes this in the UI ("stored as plain text in your Supabase site_config table"). The table should have RLS restricting read access to superadmin roles only. This is a deployment concern, not a code bug.

---

## Files Changed in This Fix Package

| File | Change |
|------|--------|
| `app/api/test-razorpay/route.ts` | **NEW** — Missing route for Razorpay Test Connection |
| `app/orders/[id]/page.tsx` | Added `Authorization: Bearer` header to WhatsApp fetch |
| `app/returns/page.tsx` | Moved `setUpdating` after confirm, added `try/finally` |
| `app/products/bulk/page.tsx` | `handleMultipleImages` now respects `MAX_BULK_ROWS` |
