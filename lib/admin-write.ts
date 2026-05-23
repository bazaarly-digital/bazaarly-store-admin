/**
 * Client-side helper for /api/admin-write
 * Replaces all direct supabase.from().update/insert/delete/upsert calls
 * that fail due to RLS "Service role write" policies.
 */
export async function adminWrite(
  table: string,
  op: 'insert' | 'update' | 'delete' | 'upsert',
  payload?: Record<string, any> | Record<string, any>[],
  match?: Record<string, any>
): Promise<{ ok: boolean; data?: any; error?: string }> {
  try {
    const res = await fetch('/api/admin-write', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ table, op, payload, match }),
    })
    const data = await res.json()
    if (!res.ok) return { ok: false, error: data.error || 'Request failed' }
    return { ok: true, data: data.data }
  } catch (e: any) {
    return { ok: false, error: e.message }
  }
}
