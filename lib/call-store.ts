/**
 * Ask the store's server to do something for the admin panel (customer
 * emails, stock restore). Goes through this admin panel's own server
 * (app/api/storefront), which adds the internal secret.
 */
export async function callStore(path: 'send-email' | 'update-stock', payload: any): Promise<{ ok: boolean; error: string }> {
  try {
    const res = await fetch('/api/storefront', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, payload }),
    })
    const data = await res.json().catch(() => ({}))
    return res.ok ? { ok: true, error: '' } : { ok: false, error: data.error || `error ${res.status}` }
  } catch (e: any) {
    return { ok: false, error: e?.message || 'network error' }
  }
}
