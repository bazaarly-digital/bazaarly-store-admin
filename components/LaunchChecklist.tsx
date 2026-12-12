'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { Cfg, LAUNCH_KEY, PROGRESS_KEY, needsSetup, isComingSoon, checklist, readProgress } from '@/lib/setup'
import { CheckCircle, Circle, Rocket, ExternalLink } from 'lucide-react'

const ADMIN_ROLES = ['superadmin', 'admin', 'manager']

// Dashboard card for new shops:
//  • before setup is finished, the owner is taken to admin → Setup;
//  • after it, a short list of what is left before (and just after) opening.
// Shops set up before the setup screen existed (no store_launch_status, like
// SKSS) never see any of this.
export default function LaunchChecklist() {
  const router = useRouter()
  const [state, setState] = useState<{ cfg: Cfg; role: string; counts: { products: number; bannersWithImage: number; orders: number } } | null>(null)

  useEffect(() => {
    (async () => {
      const { data: rows } = await supabase.from('site_config').select('key,value')
        .in('key', [LAUNCH_KEY, PROGRESS_KEY, 'setup_razorpay_key_id', 'setup_site_url'])
      const cfg: Cfg = {}
      rows?.forEach((r: any) => { cfg[r.key] = r.value ?? '' })
      if (!cfg[LAUNCH_KEY]) return            // older shop: nothing to show
      const { data: { user } } = await supabase.auth.getUser()
      const { data: profile } = user
        ? await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
        : { data: null }
      const role = profile?.role || ''
      if (needsSetup(cfg) && ADMIN_ROLES.includes(role)) { router.replace('/setup'); return }
      const [p, b, o] = await Promise.all([
        supabase.from('products').select('id', { count: 'exact', head: true }),
        supabase.from('banners').select('id', { count: 'exact', head: true }).not('image_url', 'is', null).neq('image_url', ''),
        supabase.from('orders').select('id', { count: 'exact', head: true }),
      ])
      setState({ cfg, role, counts: { products: p.count || 0, bannersWithImage: b.count || 0, orders: o.count || 0 } })
    })()
  }, [router])

  if (!state) return null
  const { cfg, role, counts } = state
  const isAdmin = ADMIN_ROLES.includes(role)

  if (needsSetup(cfg)) {
    return (
      <div className="card p-4 mb-6 text-sm text-gray-700 flex items-center gap-3" style={{ borderLeft: '4px solid var(--gold)' }}>
        <Rocket size={18} className="text-amber-600" />
        The store is being set up by the owner. Customers will see it once it is opened.
      </div>
    )
  }

  const items = checklist(cfg, counts)
  const left = items.filter(i => !i.done)
  if (left.length === 0) return null
  const pct = Math.round(((items.length - left.length) / items.length) * 100)
  const site = (cfg.setup_site_url || '').replace(/\/$/, '')
  const progress = readProgress(cfg)

  return (
    <div className="card p-5 mb-6" style={{ borderLeft: '4px solid var(--crimson)' }}>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <Rocket size={18} style={{ color: 'var(--crimson)' }} />
        <div className="flex-1 min-w-[200px]">
          <p className="font-semibold text-gray-900">{isComingSoon(cfg) ? 'Getting your store ready to open' : 'A few things left to finish'}</p>
          <p className="text-xs text-gray-500">{items.length - left.length} of {items.length} done{isComingSoon(cfg) ? ' · customers see “Coming soon” until you open' : ''}</p>
        </div>
        {isAdmin && <Link href={progress.finished ? '/setup?step=review' : '/setup'} className="btn btn-secondary btn-sm">Open setup</Link>}
      </div>
      <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden mb-3">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--crimson)' }} />
      </div>
      <ul className="space-y-2">
        {items.map(i => (
          <li key={i.id} className="flex items-center gap-2 text-sm">
            {i.done ? <CheckCircle size={15} className="text-green-600 flex-shrink-0" /> : <Circle size={15} className="text-gray-300 flex-shrink-0" />}
            <span className={i.done ? 'text-gray-400 line-through' : 'text-gray-800'}>{i.label}</span>
            {!i.done && i.id === 'test-order' && site && (
              <a href={site} target="_blank" rel="noopener noreferrer" className="text-xs underline text-gray-600 inline-flex items-center gap-0.5">Open store <ExternalLink size={11} /></a>
            )}
            {!i.done && i.href && (isAdmin || !i.href.startsWith('/setup')) && (
              <Link href={i.href} className="text-xs underline text-gray-600">Go</Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
