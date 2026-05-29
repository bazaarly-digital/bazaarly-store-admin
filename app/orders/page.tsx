'use client'
import { useEffect, useState, useRef, useCallback } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'
import { Search, ChevronLeft, ChevronRight, X } from 'lucide-react'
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

const fmtStatus = (s: string) => s.replace(/_/g, ' ')

const PAGE_SIZE = 30

export default function OrdersPage() {
  const [orders, setOrders] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Cleanup debounce timer on unmount
  useEffect(() => { return () => { if (debounceRef.current) clearTimeout(debounceRef.current) } }, [])

  // Read URL param and trigger initial load in one shot to avoid race condition
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const s = params.get('status') || ''
    setStatusFilter(s)
    load(1, '', s)
    setPage(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const load = useCallback(async (p: number, s: string, st: string) => {
    setLoading(true)
    const from = (p - 1) * PAGE_SIZE
    const to   = from + PAGE_SIZE - 1

    try {
      let q = supabase
        .from('orders')
        .select('id, order_number, total_amount, status, payment_status, payment_method, created_at, profiles(full_name, email, phone)', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, to)

      if (st) q = q.eq('status', st)

      // Search by order_number only via DB — searching on joined table columns
      // in .or() is not supported by Supabase. For name/email search, we do a
      // two-step: first find matching profile IDs, then filter orders.
      if (s.trim()) {
        // Strip characters that have special meaning in PostgREST filters (,()*%\)
        const safe = s.replace(/[,()*%\\]/g, ' ').trim()
        // Treat as an order-number search only if it starts with '#' or contains a digit.
        // A purely alphabetic term (e.g. "Priya") is a customer name, not an order number.
        const looksLikeOrderNumber = safe.startsWith('#') || (/\d/.test(safe) && /^[#A-Z0-9\- ]+$/i.test(safe))
        if (looksLikeOrderNumber) {
          const term = safe.replace('#', '').trim()
          q = q.ilike('order_number', `%${term}%`)
        } else {
          // Name/email/phone search: find matching profiles first, then filter orders
          const { data: profiles } = await supabase
            .from('profiles')
            .select('id')
            .or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%,phone.ilike.%${safe}%`)
            .limit(100)
          const ids = (profiles || []).map((p: any) => p.id)
          if (ids.length === 0) {
            // No matching profiles — fall back to order_number
            q = q.ilike('order_number', `%${safe}%`)
          } else {
            q = q.in('user_id', ids)
          }
        }
      }

      const { data, count, error } = await q
      if (error) throw new Error(error.message)
      setOrders(data || [])
      setTotalCount(count || 0)
    } catch (e: any) {
      toast.error('Failed to load orders: ' + e.message)
      setOrders([])
    } finally {
      setLoading(false)
    }
  }, [])

  // Reload when status filter changes (but not on mount — handled by URL param effect above)
  const didMountRef = useRef(false)
  useEffect(() => {
    if (!didMountRef.current) { didMountRef.current = true; return }
    load(1, search, statusFilter)
    setPage(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter])

  // Debounce search — wait 400ms after last keystroke before querying DB
  const handleSearchChange = (val: string) => {
    setSearch(val)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      setPage(1)
      load(1, val, statusFilter)
    }, 400)
  }

  const clearSearch = () => {
    setSearch('')
    setPage(1)
    load(1, '', statusFilter)
  }

  const goPage = (p: number) => {
    setPage(p)
    load(p, search, statusFilter)
  }

  const totalPages = Math.ceil(totalCount / PAGE_SIZE)

  return (
    <AdminLayout>
      <div>
        <div className="page-header">
          <h1 className="text-2xl font-bold text-gray-900">Orders</h1>
          <p className="text-sm text-gray-500">{totalCount > 0 ? `${totalCount.toLocaleString('en-IN')} total` : ''}</p>
        </div>

        <div className="card">
          {/* Filters */}
          <div className="filter-bar">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                className="input pl-9 pr-8"
                style={{ height: 36 }}
                aria-label="Search orders" placeholder="Search order #, name, email, phone..."
                value={search}
                onChange={e => handleSearchChange(e.target.value)}
              />
              {search && (
                <button type="button" onClick={clearSearch}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 hover:bg-gray-100 rounded">
                  <X size={12} className="text-gray-400" />
                </button>
              )}
            </div>
            <select className="input" style={{ height: 36, minWidth: 170 }}
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              {['confirmed','shipped','delivered','cancelled','pending','return_requested','return_approved','return_rejected','refunded'].map(s => (
                <option key={s} value={s} className="capitalize">{fmtStatus(s)}</option>
              ))}
            </select>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-gray-100">
            {loading ? (
              [1,2,3].map(i => (
                <div key={i} className="p-4 space-y-2 animate-pulse">
                  <div className="skeleton h-3 w-28 rounded" />
                  <div className="skeleton h-4 w-36 rounded" />
                  <div className="skeleton h-3 w-20 rounded" />
                </div>
              ))
            ) : orders.length === 0 ? (
              <div className="text-center py-10">
                <p className="text-sm text-gray-400 mb-2">{search || statusFilter ? 'No orders match your filters' : 'No orders yet'}</p>
                {(search || statusFilter) && (
                  <button type="button" onClick={() => { setSearch(''); setStatusFilter(''); load(1,'','') }}
                    className="text-xs font-medium" style={{ color: 'var(--crimson)' }}>Clear filters</button>
                )}
              </div>
            ) : orders.map(o => (
              <div key={o.id} className="p-4">
                <div className="flex items-start justify-between mb-1">
                  <div>
                    <p className="font-mono font-semibold text-xs" style={{ color: 'var(--crimson)' }}>
                      {o.order_number || `#${o.id.slice(0,8).toUpperCase()}`}
                    </p>
                    <p className="font-medium text-gray-900 text-sm">{o.profiles?.full_name || '—'}</p>
                    <p className="text-xs text-gray-400">{o.profiles?.phone || o.profiles?.email || ''}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-gray-900 text-sm">
                      ₹{Number(o.total_amount).toLocaleString('en-IN')}
                    </p>
                    <span className="badge text-white text-xs capitalize"
                      style={{ background: STATUS_COLORS[o.status] || '#6B7280' }}>
                      {fmtStatus(o.status)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between mt-1">
                  <p className="text-xs text-gray-400">
                    {new Date(o.created_at).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })}
                  </p>
                  <Link href={`/orders/${o.id}`} className="text-xs font-medium" style={{ color: 'var(--crimson)' }}>
                    Manage →
                  </Link>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm" style={{ minWidth: 680 }}>
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50">
                  {['Order #','Customer','Amount','Payment','Status','Date',''].map(h => (
                    <th key={h} className="text-left px-5 py-3 text-xs font-semibold text-gray-500">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [1,2,3,4,5].map(i => (
                    <tr key={i} className="border-b border-gray-50">
                      {[80,120,60,80,80,60,40].map((w,j) => (
                        <td key={j} className="px-5 py-3">
                          <div className="skeleton h-4 rounded" style={{ width: w }} />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : orders.map(o => (
                  <tr key={o.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                    <td className="px-5 py-3 font-mono text-xs font-semibold" style={{ color: 'var(--crimson)' }}>
                      {o.order_number || `#${o.id.slice(0,8).toUpperCase()}`}
                    </td>
                    <td className="px-5 py-3">
                      <p className="font-medium text-gray-900">{o.profiles?.full_name || '—'}</p>
                      <p className="text-xs text-gray-400">{o.profiles?.phone || o.profiles?.email || ''}</p>
                    </td>
                    <td className="px-5 py-3 font-semibold text-gray-900">
                      ₹{Number(o.total_amount).toLocaleString('en-IN')}
                    </td>
                    <td className="px-5 py-3">
                      {o.payment_method && o.payment_status ? (
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs font-medium text-gray-700">{o.payment_method.toUpperCase()}</span>
                          <span className={`badge w-fit ${o.payment_status === 'paid' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                            {o.payment_status}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <span className="badge text-white text-xs capitalize"
                        style={{ background: STATUS_COLORS[o.status] || '#6B7280' }}>
                        {fmtStatus(o.status)}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-gray-500 text-xs">
                      {new Date(o.created_at).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })}
                    </td>
                    <td className="px-5 py-3">
                      <Link href={`/orders/${o.id}`} className="text-xs font-medium"
                        style={{ color: 'var(--crimson)' }}>Manage</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && orders.length === 0 && (
              <p className="text-center py-10 text-sm text-gray-400">
                {search || statusFilter ? 'No orders match your filters' : 'No orders yet'}
              </p>
            )}
          </div>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 mt-4">
            <button type="button" onClick={() => goPage(Math.max(1, page - 1))}
              disabled={page === 1 || loading}
              className="p-2 rounded border disabled:opacity-30" style={{ borderColor: '#E5E7EB' }}>
              <ChevronLeft size={16} />
            </button>
            <span className="text-sm text-gray-600">
              Page {page} of {totalPages} · {totalCount.toLocaleString('en-IN')} orders
            </span>
            <button type="button" onClick={() => goPage(Math.min(totalPages, page + 1))}
              disabled={page === totalPages || loading}
              className="p-2 rounded border disabled:opacity-30" style={{ borderColor: '#E5E7EB' }}>
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    </AdminLayout>
  )
}
