import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function POST(request: Request) {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { get: (n) => cookieStore.get(n)?.value } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const { data: _profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (!_profile || !['staff','admin','manager','superadmin'].includes((_profile as any).role))
    return NextResponse.json({ error: 'Access denied' }, { status: 403 })

  const { email, password } = await request.json()
  if (!email || !password) return NextResponse.json({ ok: false, error: 'Missing credentials' })

  try {
    const res = await fetch('https://apiv2.shiprocket.in/v1/external/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    const data = await res.json()
    if (data.token) return NextResponse.json({ ok: true })
    return NextResponse.json({ ok: false, error: data.message || 'Invalid credentials' })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e.message })
  }
}
