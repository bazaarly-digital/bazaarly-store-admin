# ⚠️ DELETE THIS FILE

**File:** `app/orders/id/page.tsx`

**Issue (C-1):** This file creates a literal route `/orders/id` that re-exports from the dynamic route `/orders/[id]`. This route collision can intercept navigation to the dynamic order detail page on some Next.js versions.

**Action:** Delete the file `app/orders/id/page.tsx` from your repository. The real implementation is at `app/orders/[id]/page.tsx`.

```bash
git rm app/orders/id/page.tsx
git commit -m "fix: remove stale literal route that conflicts with [id] dynamic route"
```
