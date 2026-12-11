import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'

export async function POST(request: Request) {
  try {
    const cookieStore = cookies()
    const anonClient = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { get: (n) => cookieStore.get(n)?.value } }
    )
    const { data: { user } } = await anonClient.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

    const { data: profile } = await anonClient.from('profiles')
      .select('role').eq('id', user.id).maybeSingle()
    const allowed = ['staff', 'admin', 'manager', 'superadmin']
    if (!profile || !allowed.includes(profile.role))
      return NextResponse.json({ error: 'Access denied' }, { status: 403 })

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const { orderId, fields } = await request.json()
    if (!orderId || !fields)
      return NextResponse.json({ error: 'Missing orderId or fields' }, { status: 400 })

    // Whitelist allowed fields — prevents privilege escalation via arbitrary column updates
    // e.g. a staff member posting { payment_status: 'paid' } or { user_id: 'attacker' }
    const ALLOWED_FIELDS = ['status', 'tracking_id', 'courier_name', 'notes', 'whatsapp_sent', 'return_reason', 'return_requested_at']
    const safeFields: Record<string, any> = {}
    for (const key of ALLOWED_FIELDS) {
      if (key in fields) safeFields[key] = fields[key]
    }
    if (Object.keys(safeFields).length === 0)
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 })

    // Read the current status, so stock is put back exactly once, and only
    // when the order really moves into cancelled / return approved
    const { data: current } = await supabase.from('orders').select('status').eq('id', orderId).maybeSingle()
    if (!current) return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    const from = current.status
    const to = safeFields.status ?? from
    const restore =
      (to === 'cancelled' && !['cancelled', 'refunded', 'return_approved'].includes(from)) ||
      (to === 'return_approved' && from === 'return_requested')

    // Only change it if nobody else changed it meanwhile (double click, two staff)
    const { data: updated, error } = await supabase
      .from('orders')
      .update({ ...safeFields, updated_at: new Date().toISOString() })
      .eq('id', orderId)
      .eq('status', from)
      .select('id')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!updated?.length) return NextResponse.json({ error: 'This order was just changed by someone else. Please refresh.' }, { status: 409 })

    if (!restore) return NextResponse.json({ ok: true })

    // ── Put the items back in stock, right here ──
    let stockError = ''
    const { data: items, error: itemsErr } = await supabase.from('order_items')
      .select('product_id, colour, quantity').eq('order_id', orderId)
    if (itemsErr) stockError = itemsErr.message
    for (const item of items || []) {
      if (stockError) break
      if (!item.product_id || !(Number(item.quantity) > 0)) continue
      const { error: e } = await supabase.rpc('restore_stock', {
        p_product_id: item.product_id, p_colour: item.colour, p_quantity: Number(item.quantity),
      })
      if (e) stockError = e.message
    }
    if (stockError) {
      await supabase.from('admin_notifications').insert({
        type: 'low_stock', title: 'Stock not restored — please update by hand',
        message: `Order ${String(orderId).slice(0, 8).toUpperCase()} (${to}): stock could not be added back: ${stockError}`,
        reference_type: 'order', reference_id: orderId, is_read: false,
      })
      return NextResponse.json({ ok: true, stockRestored: false, stockError })
    }

    // Tell customers waiting for these items (best effort, via the store's server)
    try {
      const { data: rows } = await supabase.from('site_config').select('key, value').in('key', ['setup_site_url', 'setup_internal_api_secret'])
      const cfg: Record<string, string> = {}
      rows?.forEach((r: any) => { cfg[r.key] = r.value })
      const siteUrl = (cfg.setup_site_url || '').replace(/\/+$/, '')
      const secret = cfg.setup_internal_api_secret || process.env.INTERNAL_API_SECRET || ''
      if (siteUrl && secret && items?.length) {
        await fetch(`${siteUrl}/api/update-stock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-internal-secret': secret },
          body: JSON.stringify({ type: 'notify', items }),
          cache: 'no-store',
        }).catch(() => {})
      }
    } catch {}

    return NextResponse.json({ ok: true, stockRestored: true })
  } catch (e: any) {
    console.error('update-order-status error:', e)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
