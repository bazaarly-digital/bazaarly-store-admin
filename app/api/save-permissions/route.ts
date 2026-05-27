import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'

export async function POST(request: Request) {
  try {
    // Auth check — superadmin only
    const cookieStore = cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { get: (n) => cookieStore.get(n)?.value } }
    )
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

    const { data: profile } = await supabase.from('profiles')
      .select('role').eq('id', user.id).maybeSingle()
    if (profile?.role !== 'superadmin')
      return NextResponse.json({ error: 'Superadmin only' }, { status: 403 })

    const { permissions } = await request.json()
    if (!permissions) return NextResponse.json({ error: 'No permissions provided' }, { status: 400 })

    // Use service role client to bypass RLS for site_config write
    const serviceClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const { error } = await serviceClient.from('site_config').upsert(
      { key: 'role_permissions', value: JSON.stringify(permissions), updated_at: new Date().toISOString() },
      { onConflict: 'key' }
    )

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    console.error('save-permissions error:', e)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
