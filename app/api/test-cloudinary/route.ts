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

  const { cloudName, apiKey, apiSecret } = await request.json()
  if (!cloudName) return NextResponse.json({ ok: false, error: 'Missing cloud name' })
  // Sanitize cloudName to prevent SSRF — only alphanumeric, hyphens, underscores
  if (!/^[a-zA-Z0-9_-]+$/.test(cloudName))
    return NextResponse.json({ ok: false, error: 'Invalid cloud name format' })

  try {
    // Ping Cloudinary ping endpoint — requires cloud name only, confirms it exists
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/ping`, {
      headers: apiKey && apiSecret
        ? { Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}` }
        : {},
    })
    const data = await res.json()
    if (data.status === 'ok') return NextResponse.json({ ok: true })
    // 401 = cloud name valid but wrong credentials — still confirm cloud name reachable
    if (res.status === 401) return NextResponse.json({ ok: true, note: 'Cloud name valid (API key not verified)' })
    return NextResponse.json({ ok: false, error: 'Cloud name not found' })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e.message })
  }
}
