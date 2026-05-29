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

    const { error } = await supabase
      .from('orders')
      .update({ ...safeFields, updated_at: new Date().toISOString() })
      .eq('id', orderId)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (e: any) {
    console.error('update-order-status error:', e)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
