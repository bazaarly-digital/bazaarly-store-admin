// Bazaarly (the company that runs this store) — contact details and the
// switches only Bazaarly controls. These live in the hosting settings
// (environment variables), which the shop owner cannot change.

export const BAZAARLY = {
  name: 'Bazaarly Digital Technology',
  phone: '+91 99166 30634',
  whatsapp: '919916630634',
}

/**
 * Billing notice shown to the shop owner (superadmin) only, never to customers:
 *   BAZAARLY_BILLING_NOTICE=due     → step 2: "payment due" notice in admin
 *   BAZAARLY_BILLING_NOTICE=paused  → step 3: store is paused (set STORE_PAUSED=true in the storefront project too)
 *   (empty)                         → no notice
 */
export type BillingNotice = 'due' | 'paused' | null

export function getBillingNotice(): BillingNotice {
  const v = String(process.env.BAZAARLY_BILLING_NOTICE || '').trim().toLowerCase()
  return v === 'due' || v === 'paused' ? v : null
}
