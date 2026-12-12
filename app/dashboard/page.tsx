'use client'
import { useEffect, useState } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { ShoppingBag, Users, Package, TrendingUp, Clock, Check, Truck, RefreshCw, Star } from 'lucide-react'
import Link from 'next/link'
import LaunchChecklist from '@/components/LaunchChecklist'
import toast from 'react-hot-toast'

const STATUS_COLORS: Record<string, string> = {
  confirmed:        '#059669',
  shipped:          '#D97706',
  delivered:        '#16A34A',
  cancelled:        '#DC2626',
  pending:          '#D97706',
  return_requested: '#7C3AED',
  return_approved:  '#1565C0',
  return_rejected:  '#DC2626',
  refunded:         '#059669',
}

// Replace all underscores for multi-word statuses
const fmtStatus = (s: string) => s.replace(/_/g, ' ')

const StatSkeleton = () => (
  <div className="card p-5 space-y-3">
    <div className="flex items-start justify-between">
      <div className="space-y-2 flex-1">
        <div className="skeleton h-3 w-24 rounded" />
        <div className="skeleton h-7 w-16 rounded" />
        <div className="skeleton h-3 w-20 rounded" />
      </div>
      <div className="skeleton w-10 h-10 rounded-lg flex-shrink-0" />
    </div>
  </div>
)

export default function DashboardPage() {
  const [stats, setStats] = useState({
    totalOrders: 0, todayOrders: 0, totalRevenue: 0,
    totalCustomers: 0, pendingOrders: 0, shippedOrders: 0,
    deliveredOrders: 0, totalProducts: 0, revenueAvailable: false, pendingReviews: 0,
  })
  const [recentOrders, setRecentOrders] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Show access denied toast when redirected
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    if (params.get('error') === 'access_denied') {
      toast.error('You do not have permission to access that page.')
      window.history.replaceState({}, '', '/dashboard')
    }
  }, [])

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      // Start of "today" in IST (UTC+5:30), expressed as a UTC ISO timestamp,
      // so the count matches the store's local day rather than the UTC day.
      const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000
      const nowIst = new Date(Date.now() + IST_OFFSET_MS)
      const istMidnightUtc = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate()) - IST_OFFSET_MS)
      const todayStart = istMidnightUtc.toISOString()

      const [ordersRes, todayRes, customersRes, pendingRes, shippedRes, deliveredRes, productsRes, recentRes, reviewsCountRes] =
        await Promise.all([
          supabase.from('orders').select('*', { count: 'exact', head: true }),
          supabase.from('orders').select('*', { count: 'exact', head: true }).gte('created_at', todayStart),
          supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'customer'),
          supabase.from('orders').select('*', { count: 'exact', head: true }).eq('status', 'confirmed'),
          supabase.from('orders').select('*', { count: 'exact', head: true }).eq('status', 'shipped'),
          supabase.from('orders').select('*', { count: 'exact', head: true }).eq('status', 'delivered'),
          supabase.from('products').select('*', { count: 'exact', head: true }).eq('is_active', true),
          supabase.from('orders')
            .select('id, order_number, total_amount, status, created_at, profiles(full_name, email)')
            .order('created_at', { ascending: false })
            .limit(8),
          supabase.from('reviews').select('*', { count: 'exact', head: true }).eq('is_approved', false),
        ])

      // Check for critical errors
      if (ordersRes.error) throw new Error(ordersRes.error.message)

      // Revenue via RPC — non-critical, show indicator if unavailable
      let totalRevenue = 0
      let revenueAvailable = false
      try {
        const rev = await supabase.rpc('get_total_revenue').maybeSingle()
        if (!rev.error) {
          totalRevenue = Number((rev.data as any)?.sum || (rev.data as any)?.total || 0)
          revenueAvailable = true
        }
      } catch {}

      setStats({
        totalOrders:     ordersRes.count    || 0,
        todayOrders:     todayRes.count     || 0,
        totalRevenue,
        revenueAvailable,
        totalCustomers:  customersRes.count || 0,
        pendingOrders:   pendingRes.count   || 0,
        shippedOrders:   shippedRes.count   || 0,
        deliveredOrders: deliveredRes.count || 0,
        totalProducts:   productsRes.count  || 0,
        pendingReviews:  reviewsCountRes?.count || 0,
      })
      setRecentOrders(recentRes.data || [])
    } catch (e: any) {
      setError(e.message || 'Failed to load dashboard')
      toast.error('Dashboard failed to load: ' + (e.message || 'Unknown error'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  return (
    <AdminLayout>
      <div>
        <LaunchChecklist />
        {/* Header */}
        <div className="page-header mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
            <p className="text-sm text-gray-500 mt-0.5">Welcome back! Here&apos;s what&apos;s happening today.</p>
          </div>
          <div className="flex gap-2 page-header-actions">
            <button type="button" onClick={load} disabled={loading}
              className="btn btn-secondary flex items-center gap-2">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
            <Link href="/products/new" className="btn btn-primary">+ New Product</Link>
          </div>
        </div>

        {error && (
          <div className="card p-4 mb-6 border border-red-200 bg-red-50 flex items-center gap-3">
            <p className="text-sm text-red-700 flex-1">Failed to load dashboard data: {error}</p>
            <button type="button" onClick={load} className="btn btn-secondary btn-sm">Retry</button>
          </div>
        )}

        {/* Stats grid */}
        <div className="stats-grid">
          {loading ? (
            [1,2,3,4].map(i => <StatSkeleton key={i} />)
          ) : (
            [
              {
                label: 'Total Orders',
                value: stats.totalOrders.toLocaleString('en-IN'),
                sub: `${stats.todayOrders} today`,
                icon: ShoppingBag, color: '#8B1A2B',
                href: '/orders',
              },
              {
                label: 'Revenue',
                value: loading ? '—' : stats.revenueAvailable
                  ? `₹${stats.totalRevenue.toLocaleString('en-IN')}`
                  : '—',
                sub: stats.revenueAvailable ? 'Paid orders only' : 'RPC unavailable',
                icon: TrendingUp, color: '#C9A84C',
                href: '/orders',
              },
              {
                label: 'Customers',
                value: stats.totalCustomers.toLocaleString('en-IN'),
                sub: 'Registered users',
                icon: Users, color: '#3B82F6',
                href: '/customers',
              },
              {
                label: 'Active Products',
                value: stats.totalProducts.toLocaleString('en-IN'),
                sub: 'Live listings',
                icon: Package, color: '#10B981',
                href: '/products',
              },
            ].map((s, i) => (
              <Link key={i} href={s.href} className="card p-5 block hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs text-gray-500 font-medium">{s.label}</p>
                    <p className="text-2xl font-bold mt-1 text-gray-900">{s.value}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{s.sub}</p>
                  </div>
                  <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                    style={{ background: s.color + '18' }}>
                    <s.icon size={20} style={{ color: s.color }} />
                  </div>
                </div>
              </Link>
            ))
          )}
        </div>

        {/* Order pipeline */}
        <div className="pipeline-grid">
          {[
            { label: 'Confirmed', value: stats.pendingOrders,   icon: Clock,  color: '#F59E0B', href: '/orders?status=confirmed' },
            { label: 'Shipped',   value: stats.shippedOrders,   icon: Truck,  color: '#3B82F6', href: '/orders?status=shipped'   },
            { label: 'Delivered', value: stats.deliveredOrders, icon: Check,  color: '#10B981', href: '/orders?status=delivered'  },
            { label: 'Reviews',   value: stats.pendingReviews,  icon: Star,   color: '#8B1A2B', href: '/reviews'                  },
          ].map((s, i) => (
            <Link key={i} href={s.href}
              className="card p-4 flex items-center gap-4 hover:shadow-md transition-shadow">
              <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0"
                style={{ background: s.color + '20' }}>
                <s.icon size={18} style={{ color: s.color }} />
              </div>
              <div>
                {loading
                  ? <div className="skeleton h-7 w-10 rounded mb-1" />
                  : <p className="text-2xl font-bold text-gray-900">{s.value}</p>}
                <p className="text-xs text-gray-500">{s.label}</p>
              </div>
            </Link>
          ))}
        </div>

        {/* Recent orders */}
        <div className="card">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <h2 className="font-semibold text-gray-900">Recent Orders</h2>
            <Link href="/orders" className="text-xs font-medium" style={{ color: 'var(--crimson)' }}>
              View All
            </Link>
          </div>

          {/* Mobile */}
          <div className="md:hidden divide-y divide-gray-100">
            {loading ? (
              [1,2,3].map(i => (
                <div key={i} className="p-4 space-y-2">
                  <div className="skeleton h-3 w-28 rounded" />
                  <div className="skeleton h-4 w-36 rounded" />
                  <div className="skeleton h-3 w-20 rounded" />
                </div>
              ))
            ) : recentOrders.length === 0 ? (
              <p className="text-center py-8 text-sm text-gray-400">No orders yet</p>
            ) : recentOrders.map(o => (
              <div key={o.id} className="p-4">
                <div className="flex items-start justify-between mb-1">
                  <div>
                    <p className="font-mono font-semibold text-xs" style={{ color: 'var(--crimson)' }}>
                      {o.order_number || `#${o.id.slice(0,8).toUpperCase()}`}
                    </p>
                    <p className="font-medium text-gray-900 text-sm">{o.profiles?.full_name || '—'}</p>
                    <p className="text-xs text-gray-400">₹{Number(o.total_amount).toLocaleString('en-IN')}</p>
                  </div>
                  <div className="text-right">
                    <span className="badge text-white text-xs capitalize"
                      style={{ background: STATUS_COLORS[o.status] || '#6B7280' }}>
                      {fmtStatus(o.status)}
                    </span>
                    <div className="mt-1">
                      <Link href={`/orders/${o.id}`} className="text-xs font-medium"
                        style={{ color: 'var(--crimson)' }}>View →</Link>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50">
                  {['Order #','Customer','Amount','Status','Date',''].map(h => (
                    <th key={h} className="text-left px-5 py-3 text-xs font-semibold text-gray-500">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [1,2,3,4].map(i => (
                    <tr key={i} className="border-b border-gray-50">
                      {[1,2,3,4,5,6].map(j => (
                        <td key={j} className="px-5 py-3">
                          <div className="skeleton h-4 rounded" style={{ width: j === 2 ? 120 : 64 }} />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : recentOrders.map(o => (
                  <tr key={o.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                    <td className="px-5 py-3 font-mono font-semibold text-xs" style={{ color: 'var(--crimson)' }}>
                      {o.order_number || `#${o.id.slice(0,8).toUpperCase()}`}
                    </td>
                    <td className="px-5 py-3">
                      <p className="font-medium text-gray-900">{o.profiles?.full_name || '—'}</p>
                      <p className="text-xs text-gray-400">{o.profiles?.email || ''}</p>
                    </td>
                    <td className="px-5 py-3 font-semibold text-gray-900">
                      ₹{Number(o.total_amount).toLocaleString('en-IN')}
                    </td>
                    <td className="px-5 py-3">
                      <span className="badge text-white text-xs capitalize"
                        style={{ background: STATUS_COLORS[o.status] || '#6B7280' }}>
                        {fmtStatus(o.status)}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-gray-500 text-xs">
                      {new Date(o.created_at).toLocaleDateString('en-IN', {
                        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                      })}
                    </td>
                    <td className="px-5 py-3">
                      <Link href={`/orders/${o.id}`} className="text-xs font-medium"
                        style={{ color: 'var(--crimson)' }}>View</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && recentOrders.length === 0 && (
              <p className="text-center py-8 text-sm text-gray-400">No orders yet</p>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  )
}
