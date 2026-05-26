import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'

export async function POST(request: Request) {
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

  const body = await request.json()
  const { updates } = body
  if (!Array.isArray(updates) || updates.length === 0)
    return NextResponse.json({ error: 'No updates provided' }, { status: 400 })

  // FIX (C-3): Validate every update entry before touching the database.
  // Previously any value — including negative numbers, strings, or NaN — could
  // be written to product_variants.stock, silently corrupting inventory.
  const MAX_STOCK = 100_000
  for (const u of updates) {
    // variantId must be a non-empty string (UUID expected)
    if (!u.variantId || typeof u.variantId !== 'string' || u.variantId.trim().length < 10) {
      return NextResponse.json({ error: `Invalid variantId: ${u.variantId}` }, { status: 400 })
    }
    // newStock must be a finite non-negative integer
    if (
      u.newStock === undefined ||
      u.newStock === null ||
      typeof u.newStock !== 'number' ||
      !Number.isFinite(u.newStock) ||
      u.newStock < 0 ||
      !Number.isInteger(u.newStock) ||
      u.newStock > MAX_STOCK
    ) {
      return NextResponse.json({
        error: `Invalid stock value for variant ${u.variantId}: must be a whole number between 0 and ${MAX_STOCK.toLocaleString()}`,
      }, { status: 400 })
    }
  }

  // Cap batch size — prevents accidental full-table scans via a huge payload
  if (updates.length > 500) {
    return NextResponse.json({ error: 'Too many updates in one request (max 500)' }, { status: 400 })
  }

  const results = await Promise.all(
    updates.map((u: { variantId: string; newStock: number }) =>
      supabase.from('product_variants').update({ stock: u.newStock }).eq('id', u.variantId)
    )
  )
  const errors = results.filter(r => r.error).map(r => r.error!.message)
  if (errors.length > 0)
    return NextResponse.json({ ok: false, errors }, { status: 500 })

  return NextResponse.json({ ok: true, updated: updates.length })
}
