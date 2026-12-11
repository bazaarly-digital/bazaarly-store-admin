'use client'
import { useEffect, useState } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { PhoneCall, Users, ShoppingBag, TrendingUp, ExternalLink, RefreshCw } from 'lucide-react'
import Link from 'next/link'
import { useShopText } from '@/lib/use-shop-text'
import { SHOP_PROFILE } from '@/lib/shop-text'

const fmt = (n: number) => '₹' + n.toLocaleString('en-IN')
const fmtDate = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' })

export default function CatalogueAppPage() {
  const shopText = useShopText()
  const [stats, setStats]   = useState({ total: 0, today: 0, thisWeek: 0, totalValue: 0 })
  const [recent, setRecent] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [catalogueUrl, setCatalogueUrl] = useState('')

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      setLoadError(false)
      try {
        const now   = new Date()
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
        const week  = new Date(now.getTime() - 7 * 86400000).toISOString()

        const [totalRes, todayRes, weekRes, recentRes, cfgRes] = await Promise.all([
          supabase.from('catalogue_sessions').select('*', { count: 'exact', head: true }),
          supabase.from('catalogue_sessions').select('*', { count: 'exact', head: true }).gte('created_at', today),
          supabase.from('catalogue_sessions').select('*', { count: 'exact', head: true }).gte('created_at', week),
          supabase.from('catalogue_sessions').select('id, name, phone, wishlist, created_at').order('created_at', { ascending: false }).limit(5),
          supabase.from('site_config').select('value').eq('key', 'catalogue_url').maybeSingle(),
        ])

        // Calculate total wishlist value — batched to avoid loading all rows at once
        let totalValue = 0
        let wlFrom = 0
        const WL_BATCH = 1000
        while (true) {
          const { data: batch, error: batchErr } = await supabase
            .from('catalogue_sessions')
            .select('wishlist')
            .range(wlFrom, wlFrom + WL_BATCH - 1)
          if (batchErr) throw new Error(batchErr.message)
          if (!batch || batch.length === 0) break
          totalValue += batch.reduce((sum: number, row: any) => {
            const items = Array.isArray(row.wishlist) ? row.wishlist : []
            return sum + items.reduce((s: number, it: any) => s + (it.salePrice ?? it.originalPrice ?? 0), 0)
          }, 0)
          if (batch.length < WL_BATCH) break
          wlFrom += WL_BATCH
        }

        setStats({
          total:      totalRes.count || 0,
          today:      todayRes.count || 0,
          thisWeek:   weekRes.count  || 0,
          totalValue,
        })
        setRecent(recentRes.data || [])
        setCatalogueUrl(cfgRes.data?.value || process.env.NEXT_PUBLIC_CATALOGUE_URL || '')
      } catch (e) {
        console.error('Catalogue app load error:', e)
        setLoadError(true)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const statCards = [
    { label: 'Total enquiries', value: stats.total,    icon: Users,       color: '#8B1A2B' },
    { label: 'Today',           value: stats.today,    icon: PhoneCall,   color: '#059669' },
    { label: 'This week',       value: stats.thisWeek, icon: TrendingUp,  color: '#1D4ED8' },
    { label: 'Total wishlist value', value: fmt(stats.totalValue), icon: ShoppingBag, color: '#C9A84C' },
  ]

  return (
    <AdminLayout>
      <div className="max-w-4xl">
        {/* Header */}
        <div className="flex items-start justify-between mb-6 gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Catalogue App</h1>
            <p className="text-sm text-gray-500 mt-1">Swipe catalogue performance and lead overview</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {catalogueUrl && (
              <a href={catalogueUrl} target="_blank" rel="noopener noreferrer"
                className="btn btn-secondary btn-sm flex items-center gap-1.5">
                <ExternalLink size={13} /> Open Catalogue
              </a>
            )}
            <button onClick={() => window.location.reload()} className="btn btn-secondary btn-sm flex items-center gap-1.5">
              <RefreshCw size={13} /> Refresh
            </button>
          </div>
        </div>

        {/* Error banner */}
        {loadError && (
          <div className="mb-6 p-4 rounded-lg border border-red-200 bg-red-50 flex items-center justify-between gap-4">
            <p className="text-sm text-red-700">Failed to load catalogue stats. Check your connection.</p>
            <button onClick={() => window.location.reload()} className="btn btn-sm text-red-700 border-red-300 bg-white">Retry</button>
          </div>
        )}

        {/* Stat cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {statCards.map(({ label, value, icon: Icon, color }) => (
            <div key={label} className="card p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-gray-500 mb-1">{label}</p>
                  <p className="text-2xl font-bold text-gray-900">{loading ? '—' : value}</p>
                </div>
                <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: color + '18' }}>
                  <Icon size={18} style={{ color }} />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Recent enquiries */}
        <div className="card">
          <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: '#E5E7EB' }}>
            <h2 className="font-semibold text-gray-900">Recent enquiries</h2>
            <Link href="/catalogue-leads" className="text-sm font-medium" style={{ color: '#8B1A2B' }}>
              View all →
            </Link>
          </div>
          {loading ? (
            <div className="p-5 space-y-3">
              {[1,2,3].map(i => <div key={i} className="skeleton h-12 rounded" />)}
            </div>
          ) : recent.length === 0 ? (
            <div className="p-10 text-center">
              <div className="text-3xl mb-3">{SHOP_PROFILE.itemEmoji}</div>
              <p className="text-gray-500 text-sm">No enquiries yet.</p>
              <p className="text-gray-400 text-xs mt-1">Make sure to run the SQL migration if you just set this up.</p>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: '#F3F4F6' }}>
              {recent.map((row: any) => {
                const items = Array.isArray(row.wishlist) ? row.wishlist : []
                const total = items.reduce((s: number, it: any) => s + (it.salePrice ?? it.originalPrice ?? 0), 0)
                return (
                  <div key={row.id} className="flex items-center gap-4 px-5 py-3.5">
                    <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold text-white flex-shrink-0" style={{ background: '#8B1A2B' }}>
                      {(row.name || '?')[0].toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-900 text-sm">{row.name}</p>
                      <p className="text-xs text-gray-400">{row.phone} · {items.length} {items.length !== 1 ? shopText.itemPlural : shopText.itemSingular}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-sm font-semibold text-gray-900">{fmt(total)}</p>
                      <p className="text-xs text-gray-400">{fmtDate(row.created_at)}</p>
                    </div>
                    <a href={`https://wa.me/${(() => { const d = String(row.phone||'').replace(/\D/g,''); return d.startsWith('91') ? d : `91${d}` })()}`} target="_blank" rel="noopener noreferrer"
                      className="btn btn-sm flex-shrink-0" style={{ background: '#25D366', color: '#fff', border: 'none' }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                    </a>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  )
}
