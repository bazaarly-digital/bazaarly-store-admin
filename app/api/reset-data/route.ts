import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'

// FIX (CRITICAL): This route was missing entirely — app/reset/page.tsx calls
// POST /api/reset-data but no such route existed. The Reset page always returned
// a 404 and the "Reset" button silently failed for every user.

const ALLOWED_OPERATIONS = ['variants_stock', 'carts', 'test_orders'] as const
type Operation = typeof ALLOWED_OPERATIONS[number]

export async function POST(request: Request) {
  // Auth — superadmin only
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
  if (profile?.role !== 'superadmin') {
    return NextResponse.json({ error: 'Superadmin access required' }, { status: 403 })
  }

  const body = await request.json()
  const { operations } = body as { operations: string[] }

  if (!Array.isArray(operations) || operations.length === 0) {
    return NextResponse.json({ error: 'No operations specified' }, { status: 400 })
  }

  // Validate — only known operations allowed
  const invalid = operations.filter(op => !ALLOWED_OPERATIONS.includes(op as Operation))
  if (invalid.length > 0) {
    return NextResponse.json({ error: `Unknown operations: ${invalid.join(', ')}` }, { status: 400 })
  }

  // Use service role for destructive operations
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const completed: string[] = []
  const failed: string[] = []

  for (const op of operations) {
    try {
      if (op === 'variants_stock') {
        // Set all product variant stock to 0
        const { error } = await supabase
          .from('product_variants')
          .update({ stock: 0 })
          .gte('stock', 0)  // matches all rows
        if (error) throw new Error(error.message)
        completed.push(op)
      }

      else if (op === 'carts') {
        // Clear all customer carts
        const { error } = await supabase
          .from('carts')
          .delete()
          .gte('created_at', '2000-01-01') // matches all rows
        if (error) throw new Error(error.message)
        completed.push(op)
      }

      else if (op === 'test_orders') {
        // Delete all order_items first (FK constraint), then orders
        const { error: itemsErr } = await supabase
          .from('order_items')
          .delete()
          .gte('created_at', '2000-01-01')
        if (itemsErr) throw new Error('order_items: ' + itemsErr.message)

        const { error: ordersErr } = await supabase
          .from('orders')
          .delete()
          .gte('created_at', '2000-01-01')
        if (ordersErr) throw new Error('orders: ' + ordersErr.message)

        completed.push(op)
      }
    } catch (e: any) {
      failed.push(op)
      console.error(`Reset operation "${op}" failed:`, e.message)
    }
  }

  return NextResponse.json({ completed, failed })
}
