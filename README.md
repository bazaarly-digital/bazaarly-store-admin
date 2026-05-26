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
