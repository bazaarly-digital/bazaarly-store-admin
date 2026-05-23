'use client'
import { useEffect, useState, useRef, useCallback } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { Search, ChevronLeft, ChevronRight, RefreshCw, X, ShieldOff, ShieldCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { adminWrite } from '@/lib/admin-write'
import { useConfirm } from '@/components/ui/ConfirmModal'

const PAGE_SIZE = 25

export default function CustomersPage() {
  const [customers, setCustomers]   = useState<any[]>([])
  const [search, setSearch]         = useState('')
  const [loading, setLoading]       = useState(true)
  const [page, setPage]             = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { confirm, ConfirmModal }   = useConfirm()

  const load = useCallback(async (p: number, q: string) => {
    setLoading(true)
    const from = (p - 1) * PAGE_SIZE
    const to   = from + PAGE_SIZE - 1
    try {
      let query = supabase
        .from('profiles')
        // Select only existing columns — removed whatsapp_opted_in (not in schema)
        // orders count via subquery not supported in select — show order count separately
        .select('id, full_name, email, phone, avatar_url, is_blocked, created_at', { count: 'exact' })
        .eq('role', 'customer')
        .order('created_at', { ascending: false })
        .range(from, to)

      if (q.trim()) {
        query = query.or(
          `full_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`
        )
      }

      const { data, count, error } = await query
      if (error) throw new Error(error.message)
      setCustomers(data || [])
      setTotalCount(count || 0)
    } catch (e: any) {
      toast.error('Failed to load customers: ' + e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load(1, '') }, [load])

  const handleSearch = (val: string) => {
    setSearch(val)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => { setPage(1); load(1, val) }, 400)
  }

  const clearSearch = () => { setSearch(''); setPage(1); load(1, '') }

  const goPage = (p: number) => { setPage(p); load(p, search) }

  const toggleBlock = async (id: string, blocked: boolean, name: string) => {
    const action = blocked ? 'Unblock' : 'Block'
    const ok = await confirm({
      title: `${action} Customer`,
      message: blocked
        ? `Allow ${name || 'this customer'} to access the store again?`
        : `Block ${name || 'this customer'} from placing orders and logging in?`,
      confirmLabel: action,
      danger: !blocked,
    })
    if (!ok) return

    const { ok: writeOk, error: writeErr } = await adminWrite('profiles', 'update', { is_blocked: !blocked }, { id })
    if (!writeOk) { toast.error('Update failed: ' + writeErr); return }
    setCustomers(prev => prev.map(c => c.id === id ? { ...c, is_blocked: !blocked } : c))
    toast.success(blocked ? 'Customer unblocked' : 'Customer blocked')
  }

  const totalPages = Math.ceil(totalCount / PAGE_SIZE)

  return (
    <AdminLayout>
      <div>
        <div className="page-header">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Customers</h1>
            <p className="text-sm text-gray-500">
              {loading ? 'Loading...' : `${totalCount.toLocaleString('en-IN')} registered customers`}
            </p>
          </div>
          <button type="button" onClick={() => { setPage(1); load(1, search) }}
            disabled={loading} className="btn btn-secondary flex items-center gap-2">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        <div className="card">
          <div className="filter-bar">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input className="input pl-9 pr-8" style={{ height: 36 }}
                aria-label="Search customers" placeholder="Search by name, email or phone..."
                value={search} onChange={e => handleSearch(e.target.value)} />
              {search && (
                <button type="button" onClick={clearSearch}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 hover:bg-gray-100 rounded">
                  <X size={12} className="text-gray-400" />
                </button>
              )}
            </div>
            {totalPages > 1 && (
              <p className="text-xs text-gray-400 flex-shrink-0">
                {totalCount} results · Page {page}/{totalPages}
              </p>
            )}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50">
                  {['Customer','Phone','Joined','Status','Action'].map(h => (
                    <th key={h} className="text-left px-5 py-3 text-xs font-semibold text-gray-500">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [1,2,3,4,5].map(i => (
                    <tr key={i} className="border-b border-gray-50">
                      {[160,80,80,60,70].map((w,j) => (
                        <td key={j} className="px-5 py-3">
                          <div className="skeleton h-4 rounded" style={{ width: w }} />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : customers.map(c => (
                  <tr key={c.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                    <td className="px-5 py-3">
                      <p className="font-medium text-gray-900">{c.full_name || '—'}</p>
                      <p className="text-xs text-gray-400">{c.email || '—'}</p>
                    </td>
                    <td className="px-5 py-3 text-gray-600 text-sm">{c.phone || '—'}</td>
                    <td className="px-5 py-3 text-gray-500 text-xs">
                      {new Date(c.created_at).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })}
                    </td>
                    <td className="px-5 py-3">
                      <span className={`badge ${c.is_blocked ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
                        {c.is_blocked ? 'Blocked' : 'Active'}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <button type="button"
                        onClick={() => toggleBlock(c.id, c.is_blocked, c.full_name)}
                        className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded border transition-colors"
                        style={{
                          borderColor: c.is_blocked ? '#16A34A' : '#DC2626',
                          color: c.is_blocked ? '#16A34A' : '#DC2626',
                        }}>
                        {c.is_blocked
                          ? <><ShieldCheck size={12} /> Unblock</>
                          : <><ShieldOff size={12} /> Block</>}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && customers.length === 0 && (
              <p className="text-center py-10 text-sm text-gray-400">
                {search ? `No customers matching "${search}"` : 'No customers yet'}
              </p>
            )}
          </div>

          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-gray-100">
            {loading ? (
              [1,2,3].map(i => (
                <div key={i} className="flex items-center gap-3 p-4 animate-pulse">
                  <div className="skeleton w-10 h-10 rounded-full flex-shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="skeleton h-4 w-32 rounded" />
                    <div className="skeleton h-3 w-40 rounded" />
                  </div>
                </div>
              ))
            ) : customers.map(c => (
              <div key={c.id} className="flex items-center gap-3 p-4">
                <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 text-white font-bold text-sm"
                  style={{ background: c.is_blocked ? '#DC2626' : 'var(--crimson)' }}>
                  {(c.full_name || c.email || '?').charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900 truncate text-sm">{c.full_name || '—'}</p>
                  <p className="text-xs text-gray-400 truncate">{c.email || '—'}</p>
                  <p className="text-xs text-gray-400">{c.phone || 'No phone'}</p>
                </div>
                <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                  <span className={`badge text-xs ${c.is_blocked ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
                    {c.is_blocked ? 'Blocked' : 'Active'}
                  </span>
                  <button type="button"
                    onClick={() => toggleBlock(c.id, c.is_blocked, c.full_name)}
                    className="text-xs font-medium"
                    style={{ color: c.is_blocked ? '#16A34A' : '#DC2626' }}>
                    {c.is_blocked ? 'Unblock' : 'Block'}
                  </button>
                </div>
              </div>
            ))}
            {!loading && customers.length === 0 && (
              <p className="text-center py-10 text-sm text-gray-400">
                {search ? `No customers matching "${search}"` : 'No customers yet'}
              </p>
            )}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 p-4 border-t border-gray-100">
              <button type="button" onClick={() => goPage(Math.max(1, page - 1))}
                disabled={page === 1 || loading}
                className="p-2 rounded border disabled:opacity-30" style={{ borderColor: '#E5E7EB' }}>
                <ChevronLeft size={16} />
              </button>
              <span className="text-sm text-gray-600">Page {page} of {totalPages}</span>
              <button type="button" onClick={() => goPage(Math.min(totalPages, page + 1))}
                disabled={page === totalPages || loading}
                className="p-2 rounded border disabled:opacity-30" style={{ borderColor: '#E5E7EB' }}>
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      </div>
      {ConfirmModal}
    </AdminLayout>
  )
}
