/**
 * Passes admin requests to the store's server (customer emails).
 * (Stock is put back directly by api/update-order-status.) Browsers block the admin website from calling the store website
 * directly, and the internal secret must not travel through the browser,
 * so the admin panel's server makes the call. Staff only.
 */
import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'

const ALLOWED: Record<string, string[] | null> = {
  'send-email': ['order_status_update', 'shipping_update', 'restock_available'],
}

export async function POST(request: Request) {
  const cookieStore = cookies()
  const anonClient = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { get: (n) => cookieStore.get(n)?.value } }
  )
  const { data: { user } } = await anonClient.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const { data: profile } = await anonClient.from('profiles').select('role, is_blocked').eq('id', user.id).maybeSingle()
  if (!profile || profile.is_blocked || !['staff', 'admin', 'manager', 'superadmin'].includes(profile.role))
    return NextResponse.json({ error: 'Access denied' }, { status: 403 })

  let path: string, payload: any
  try { ({ path, payload } = await request.json()) } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }) }
  if (!(path in ALLOWED)) return NextResponse.json({ error: 'Not allowed: ' + path }, { status: 400 })
  const types = ALLOWED[path]
  if (types && !types.includes(payload?.type)) return NextResponse.json({ error: 'Not allowed: ' + payload?.type }, { status: 400 })

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const { data: rows } = await supabase.from('site_config').select('key, value').in('key', ['setup_site_url', 'setup_internal_api_secret'])
  const cfg: Record<string, string> = {}
  rows?.forEach((r: any) => { cfg[r.key] = r.value })
  const siteUrl = (cfg.setup_site_url || process.env.NEXT_PUBLIC_STOREFRONT_URL || '').replace(/\/+$/, '')
  const secret = cfg.setup_internal_api_secret || process.env.INTERNAL_API_SECRET || ''
  if (!siteUrl || !secret) {
    return NextResponse.json({ error: 'Store website address or Internal API Secret missing in Config → Site URLs' }, { status: 500 })
  }

  try {
    const res = await fetch(`${siteUrl}/api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-secret': secret },
      body: JSON.stringify(payload ?? {}),
      cache: 'no-store',
    })
    const data = await res.json().catch(() => ({}))
    return NextResponse.json(data, { status: res.status })
  } catch (e: any) {
    return NextResponse.json({ error: 'Could not reach the store: ' + (e?.message || 'network error') }, { status: 502 })
  }
}
