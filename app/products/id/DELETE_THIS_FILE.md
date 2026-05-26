# ⚠️ DELETE THIS FILE

**File:** `app/products/id/page.tsx`

**Issue (C-1):** Same as orders/id — this creates a literal route `/products/id` that conflicts with the dynamic route `/products/[id]`.

**Action:** Delete the file `app/products/id/page.tsx` from your repository.

```bash
git rm app/products/id/page.tsx
git commit -m "fix: remove stale literal route that conflicts with [id] dynamic route"
```
