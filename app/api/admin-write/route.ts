/**
 * Generic admin write API — handles all table writes that require service role.
 * Single endpoint handles: banners, coupons, categories, products, product_images,
 * admin_notifications, profiles (block/unblock).
 * Auth: must be logged-in staff/admin/superadmin.
 */
import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'

const ALLOWED_TABLES = [
  // Product & inventory
  'products', 'product_images', 'product_variants', 'categories', 'banners',
  // Commerce
  'coupons',
  // Content & config
  'site_config',
  // Users & admin
  'profiles', 'admin_notifications',
  // Reviews
  'reviews',
  // Tier 2 new tables
  'occasions', 'fabric_guides', 'lookbook_photos', 'flash_sales',
  'flash_sale_products', 'weavers',
]
const ALLOWED_OPS = ['insert', 'update', 'delete', 'upsert']

export async function POST(request: Request) {
  // Auth check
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

  let table: string, op: string, payload: any, match: any
  try {
    ;({ table, op, payload, match } = await request.json())
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!ALLOWED_TABLES.includes(table))
    return NextResponse.json({ error: 'Table not allowed: ' + table }, { status: 400 })
  if (!ALLOWED_OPS.includes(op))
    return NextResponse.json({ error: 'Operation not allowed: ' + op }, { status: 400 })

  // Staff can't delete products/categories/banners/coupons — admin+ only
  const staffRestrictedOps = ['delete']
  const adminOnlyTables = ['products', 'categories', 'banners', 'coupons', 'profiles']
  if (staffRestrictedOps.includes(op) && adminOnlyTables.includes(table)) {
    if (!['admin', 'manager', 'superadmin'].includes(profile.role))
      return NextResponse.json({ error: 'Admin role required to delete' }, { status: 403 })
  }

  // site_config holds integrations and role permissions. Staff must not write it,
  // and the role_permissions key may ONLY be changed via /api/save-permissions
  // (superadmin-only) — otherwise this generic endpoint would be a privilege-escalation path.
  if (table === 'site_config') {
    if (!['admin', 'manager', 'superadmin'].includes(profile.role))
      return NextResponse.json({ error: 'Admin role required to modify site config' }, { status: 403 })
    const rows = Array.isArray(payload) ? payload : [payload]
    if (rows.some((r: any) => r && r.key === 'role_permissions'))
      return NextResponse.json({ error: 'role_permissions can only be changed from the Permissions page' }, { status: 403 })
  }

  // Profiles: only superadmin can block/unblock
  if (table === 'profiles' && !['superadmin', 'admin'].includes(profile.role))
    return NextResponse.json({ error: 'Admin required to modify profiles' }, { status: 403 })

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  let query: any = supabase.from(table)

  try {
    let result: any
    if (op === 'insert') {
      result = await query.insert(payload).select()
    } else if (op === 'upsert') {
      result = await query.upsert(payload, { onConflict: match?.conflict || 'id' }).select()
    } else if (op === 'update') {
      if (!match) return NextResponse.json({ error: 'match required for update' }, { status: 400 })
      let q = query.update(payload)
      Object.entries(match).forEach(([k, v]) => { q = q.eq(k, v) })
      result = await q.select()
    } else if (op === 'delete') {
      if (!match) return NextResponse.json({ error: 'match required for delete' }, { status: 400 })
      let q = query.delete()
      Object.entries(match).forEach(([k, v]) => { q = q.eq(k, v) })
      result = await q
    }

    if (result.error) return NextResponse.json({ error: result.error.message }, { status: 500 })
    return NextResponse.json({ ok: true, data: result.data })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
