import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

// FIX (BUG-1): This route was missing entirely.
// app/config/page.tsx calls POST /api/test-razorpay when the admin clicks
// "Test Connection" on the Razorpay section, but no route existed.
// The button silently failed every time (caught error → testResult = 'fail').

export async function POST(request: Request) {
  // Auth — any staff member can test the connection
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { get: (n) => cookieStore.get(n)?.value } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorised' }, { status: 401 })

  const { data: _profile } = await supabase
    .from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (!_profile || !['staff', 'admin', 'manager', 'superadmin'].includes((_profile as any).role))
    return NextResponse.json({ ok: false, error: 'Access denied' }, { status: 403 })

  const { keyId, keySecret } = await request.json()
  if (!keyId || !keySecret) {
    return NextResponse.json({ ok: false, error: 'Both Key ID and Key Secret are required' })
  }

  // Validate key format — live keys start with rzp_live_, test with rzp_test_
  if (!keyId.startsWith('rzp_live_') && !keyId.startsWith('rzp_test_')) {
    return NextResponse.json({ ok: false, error: 'Invalid Key ID format — should start with rzp_live_ or rzp_test_' })
  }

  try {
    // Use Razorpay's /orders endpoint with a tiny GET to verify credentials
    // Razorpay returns 401 for bad creds and 200 for valid ones
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64')
    const res = await fetch('https://api.razorpay.com/v1/orders?count=1', {
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
    })

    if (res.ok || res.status === 200) {
      const isLive = keyId.startsWith('rzp_live_')
      return NextResponse.json({
        ok: true,
        message: `Razorpay connected ✓ (${isLive ? 'Live' : 'Test'} mode)`,
      })
    }

    if (res.status === 401) {
      return NextResponse.json({ ok: false, error: 'Invalid credentials — check your Key ID and Key Secret' })
    }

    return NextResponse.json({ ok: false, error: `Razorpay returned HTTP ${res.status}` })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e.message || 'Connection failed' })
  }
}
