# Admin Panel Audit Fix Package

## How to apply

Copy each file to the same relative path inside `skss-admin/`.

| File | Action | What changed |
|------|--------|--------------|
| `app/api/reset-data/route.ts` | **NEW FILE** | Reset page called this route but it never existed — creates it |
| `app/staff/page.tsx` | Replace | `getSession()` → `refreshSession()` for security-sensitive token |
| `app/notifications/page.tsx` | Replace | Mark-all-read: N individual API calls → 1 batch update |
| `app/products/bulk/page.tsx` | Replace | Add 20-row limit to prevent Vercel timeout |

## Also do manually (git commands)

Delete the two stale re-export files that create phantom routes:
```bash
git rm app/orders/id/page.tsx
git rm app/products/id/page.tsx
git commit -m "fix: remove stale literal routes /orders/id and /products/id"
```

Full details in `ADMIN_AUDIT_REPORT.md`.
