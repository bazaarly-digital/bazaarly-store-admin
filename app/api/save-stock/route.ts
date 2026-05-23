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

  const { updates } = await request.json()
  if (!Array.isArray(updates) || updates.length === 0)
    return NextResponse.json({ error: 'No updates provided' }, { status: 400 })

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
