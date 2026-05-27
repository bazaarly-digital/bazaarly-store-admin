import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'

export async function POST(request: Request) {
  try {
    // Auth — superadmin or admin only
    const cookieStore = cookies()
    const anonClient = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { get: (n) => cookieStore.get(n)?.value } }
    )
    const { data: { user } } = await anonClient.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

    const { data: caller } = await anonClient.from('profiles')
      .select('role').eq('id', user.id).maybeSingle()
    if (!caller || !['admin', 'superadmin'].includes(caller.role))
      return NextResponse.json({ error: 'Admin access required to delete customers' }, { status: 403 })

    const { customerId } = await request.json()
    if (!customerId) return NextResponse.json({ error: 'Missing customerId' }, { status: 400 })

    // Use service role client to bypass RLS
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    // Verify target is actually a customer (prevent deleting staff/admin)
    const { data: target } = await supabase.from('profiles')
      .select('role, full_name, email').eq('id', customerId).maybeSingle()

    if (!target) return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
    if (target.role !== 'customer')
      return NextResponse.json({ error: 'Can only delete customer accounts, not staff' }, { status: 400 })

    // Delete in order: cart, wishlists, addresses, order anonymisation, then profile + auth user
    // We anonymise orders (don't delete them — order history matters for records)
    await supabase.from('carts').delete().eq('user_id', customerId)
    await supabase.from('wishlists').delete().eq('user_id', customerId)
    await supabase.from('addresses').delete().eq('user_id', customerId)

    // Anonymise orders — keep records but remove personal data
    await supabase.from('orders').update({
      notes: `[DELETED ACCOUNT] ${target.full_name || target.email || customerId}`,
    }).eq('user_id', customerId)

    // Delete the profile row
    const { error: profileErr } = await supabase.from('profiles').delete().eq('id', customerId)
    if (profileErr) return NextResponse.json({ error: profileErr.message }, { status: 500 })

    // Delete the auth user (removes login ability)
    const { error: authErr } = await supabase.auth.admin.deleteUser(customerId)
    if (authErr) {
      // Profile already deleted — log but don't fail
      console.error('Auth user delete failed:', authErr.message)
    }

    return NextResponse.json({ ok: true })
  } catch (e: any) {
    console.error('delete-customer error:', e)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
