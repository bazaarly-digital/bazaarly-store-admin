# Files to DELETE from your repo

Run these in your skss-admin repo root:

```bash
git rm app/orders/id/page.tsx app/orders/id/DELETE_THIS_FILE.md
git rm app/products/id/page.tsx app/products/id/DELETE_THIS_FILE.md
git commit -m "chore: remove stale id/ placeholder pages"
```

Then add and commit the new files:
```bash
git add .gitignore package.json package-lock.json .env.example
git add app/catalogue-app/page.tsx
git add app/api/clear-notifications/route.ts app/api/delete-customer/route.ts
git add app/api/save-permissions/route.ts app/api/update-order-status/route.ts app/api/whatsapp/route.ts
git commit -m "fix: gitignore, next upgrade to 14.2.35, error handling, env example"
```
