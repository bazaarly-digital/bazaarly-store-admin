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

  const { apiKey } = await request.json()
  if (!apiKey) return NextResponse.json({ ok: false, error: 'Missing API key' })

  try {
    const res = await fetch('https://api.resend.com/domains', {
      headers: { Authorization: `Bearer ${apiKey}` },
    })
    if (res.ok) return NextResponse.json({ ok: true })
    const data = await res.json()
    return NextResponse.json({ ok: false, error: data.message || 'Invalid API key' })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e.message })
  }
}
