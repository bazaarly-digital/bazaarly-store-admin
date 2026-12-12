# Bazaarly online store — the shop admin panel

This repository is `bazaarly-digital/bazaarly-store-admin` (moved from `sujay1816/skss-admin` in December 2026).
Its partner repository is `bazaarly-digital/bazaarly-store`. Setup steps: see `SETUP.md` in bazaarly-store.
The notes below are an older audit fix package, kept for reference.
Deploys: Vercel builds every push to `main` (reconnected to this repository on 11 Dec 2026; Vercel app installed on bazaarly-digital 12 Dec 2026).

---

# Admin Panel — Round 2 Audit Fix Package

## Files to copy into skss-admin/

| Source | Destination | Fix |
|--------|-------------|-----|
| `app/api/test-razorpay/route.ts` | **NEW FILE** `app/api/test-razorpay/route.ts` | Razorpay Test Connection was 404 |
| `app/orders/[id]/page.tsx` | Replace existing | WhatsApp call now sends Bearer token |
| `app/returns/page.tsx` | Replace existing | Spinner no longer gets stuck |
| `app/products/bulk/page.tsx` | Replace existing | Multi-image drop respects 20-row limit |

## Delete manually (run in skss-admin/)
```bash
git rm app/orders/id/page.tsx app/products/id/page.tsx
git commit -m "fix: remove stale literal routes /orders/id and /products/id"
```

See `ADMIN_AUDIT_REPORT_V2.md` for full details.
