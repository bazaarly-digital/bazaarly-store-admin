import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { BAZAARLY, getBillingNotice } from '@/lib/bazaarly'

// Tells the admin panel whether to show a Bazaarly billing notice.
// Only the shop owner (superadmin) gets it; staff and everyone else get nothing.
export const dynamic = 'force-dynamic'

export async function GET() {
  const notice = getBillingNotice()
  if (!notice) return NextResponse.json({ notice: null })
  try {
    const cookieStore = cookies()
    const sb = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { get: (n) => cookieStore.get(n)?.value } }
    )
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return NextResponse.json({ notice: null })
    const { data: profile } = await sb.from('profiles').select('role').eq('id', user.id).maybeSingle()
    if (profile?.role !== 'superadmin') return NextResponse.json({ notice: null })
    return NextResponse.json({ notice, contact: BAZAARLY })
  } catch {
    return NextResponse.json({ notice: null })
  }
}
