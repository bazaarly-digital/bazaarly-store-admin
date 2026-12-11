'use client'
import { useEffect, useState, useCallback, useRef } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { Search, X, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react'
import toast from 'react-hot-toast'
import Image from 'next/image'
import { useShopText } from '@/lib/use-shop-text'
import { SHOP_PROFILE } from '@/lib/shop-text'

const fmt     = (n: number) => '₹' + n.toLocaleString('en-IN')
const fmtDate = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' })
const PAGE    = 30

export default function CatalogueLeadsPage() {
  const shopText = useShopText()
  const [rows,    setRows]    = useState<any[]>([])
  const [total,   setTotal]   = useState(0)
  const [loading, setLoading] = useState(true)
  const [page,    setPage]    = useState(1)
  const [search,  setSearch]  = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [waTemplate, setWaTemplate] = useState('')
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    // Load WA message template from site_config
    supabase.from('site_config').select('value').eq('key', 'catalogue_wa_message_template').maybeSingle()
      .then(({ data }) => { if (data?.value) setWaTemplate(data.value) })
  }, [])

  const load = useCallback(async (p: number, q: string) => {
    setLoading(true)
    try {
      const from = (p - 1) * PAGE
      const to   = from + PAGE - 1
      let query  = supabase
        .from('catalogue_sessions')
        .select('id, name, phone, wishlist, occasion, device_id, created_at, updated_at', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, to)

      if (q.trim()) {
        // Strip characters that have special meaning in PostgREST filters (,()*%\)
        const safe = q.replace(/[,()*%\\]/g, ' ').trim()
        if (safe) query = query.or(`name.ilike.%${safe}%,phone.ilike.%${safe}%`)
      }

      const { data, count, error } = await query
      if (error) throw new Error(error.message)
      setRows(data || [])
      setTotal(count || 0)
    } catch (e: any) {
      toast.error('Failed to load: ' + e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load(1, '') }, [load])

  // Cleanup debounce timer on unmount to prevent setState on unmounted component
  useEffect(() => { return () => { if (debounce.current) clearTimeout(debounce.current) } }, [])

  const handleSearch = (v: string) => {
    setSearch(v)
    if (debounce.current) clearTimeout(debounce.current)
    debounce.current = setTimeout(() => { setPage(1); load(1, v) }, 350)
  }

  const totalPages = Math.ceil(total / PAGE)
  const goPage = (p: number) => { setPage(p); load(p, search) }

  const buildWA = (row: any) => {
    const items    = Array.isArray(row.wishlist) ? row.wishlist : []
    const rowTotal = items.reduce((s: number, it: any) => s + (it.salePrice ?? it.originalPrice ?? 0), 0)
    const list     = items.map((it: any, i: number) => `${i+1}. ${it.name} — ${fmt(it.salePrice ?? it.originalPrice)}`).join('\n')
    // Use the admin-configured template if available, otherwise fall back to default
    let msg: string
    if (waTemplate) {
      msg = waTemplate
        .replace('{greeting}', `Hi ${row.name}`)
        .replace('{occLine}', row.occasion ? `Shopping for: ${Array.isArray(row.occasion) ? row.occasion.join(', ') : row.occasion}` : '')
        .replace('{list}', list)
        .replace('{total}', fmt(rowTotal))
    } else {
      msg = `Hi ${row.name}, thanks for browsing our catalogue! You shortlisted:\n\n${list}\n\nTotal: ${fmt(rowTotal)}\n\nWould you like to schedule a video call to see these in detail?`
    }
    const rawDigits = String(row.phone || '').replace(/\D/g, '')
    const waPhone   = rawDigits.startsWith('91') ? rawDigits : `91${rawDigits}`
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`
  }

  return (
    <AdminLayout>
      <div className="max-w-5xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Catalogue Enquiries</h1>
            <p className="text-sm text-gray-500 mt-1">{total} lead{total !== 1 ? 's' : ''} captured from the swipe catalogue</p>
          </div>
          <button onClick={() => { load(page, search) }} className="btn btn-secondary btn-sm flex items-center gap-1.5">
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        {/* Search */}
        <div className="card px-4 py-3 mb-4">
          <div className="relative max-w-xs">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              className="input pl-8 pr-8 text-sm w-full"
              placeholder="Search by name or phone…"
              value={search}
              onChange={e => handleSearch(e.target.value)}
            />
            {search && (
              <button onClick={() => { setSearch(''); setPage(1); load(1, '') }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="card overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1,2,3,4,5].map(i => <div key={i} className="skeleton h-14 rounded" />)}
            </div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center">
              <div className="text-4xl mb-4">{SHOP_PROFILE.itemEmoji}</div>
              <p className="font-medium text-gray-700">
                {search ? 'No results match your search' : 'No enquiries yet'}
              </p>
              <p className="text-sm text-gray-400 mt-1">
                {search ? 'Try a different name or phone number' : 'Share your catalogue link to start collecting leads'}
              </p>
            </div>
          ) : (
            <div>
              {rows.map(row => {
                const items   = Array.isArray(row.wishlist) ? row.wishlist : []
                const rowTotal = items.reduce((s: number, it: any) => s + (it.salePrice ?? it.originalPrice ?? 0), 0)
                const isOpen  = expanded === row.id

                return (
                  <div key={row.id} className="border-b last:border-b-0" style={{ borderColor: '#F3F4F6' }}>
                    {/* Main row */}
                    <div className="flex items-center gap-4 px-5 py-4">
                      {/* Avatar */}
                      <div className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold text-white flex-shrink-0"
                        style={{ background: '#8B1A2B' }}>
                        {(row.name || '?')[0].toUpperCase()}
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-gray-900 text-sm">{row.name}</p>
                        <p className="text-xs text-gray-500">{row.phone} · {fmtDate(row.created_at)}</p>
                      </div>

                      {/* Wishlist summary */}
                      <div className="hidden sm:block text-right flex-shrink-0">
                        <p className="text-sm font-semibold text-gray-900">{fmt(rowTotal)}</p>
                        <p className="text-xs text-gray-400">{items.length} {items.length !== 1 ? shopText.itemPlural : shopText.itemSingular}</p>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {items.length > 0 && (
                          <button
                            onClick={() => setExpanded(isOpen ? null : row.id)}
                            className="btn btn-secondary btn-sm">
                            {isOpen ? 'Hide' : 'View list'}
                          </button>
                        )}
                        <a href={buildWA(row)} target="_blank" rel="noopener noreferrer"
                          className="btn btn-sm flex items-center gap-1.5"
                          style={{ background: '#25D366', color: '#fff', border: 'none' }}>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                          WhatsApp
                        </a>
                      </div>
                    </div>

                    {/* Expanded wishlist */}
                    {isOpen && items.length > 0 && (
                      <div className="px-5 pb-4" style={{ background: '#FAFAFA' }}>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Shortlisted {shopText.itemPlural}</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {items.map((it: any, i: number) => (
                            <div key={it.id || i} className="flex items-center gap-3 bg-white rounded-lg border p-2.5" style={{ borderColor: '#E5E7EB' }}>
                              {it.image ? (
                                <div className="w-12 h-16 rounded overflow-hidden flex-shrink-0 bg-gray-100 relative">
                                  <Image src={it.image} alt={it.name} fill style={{ objectFit: 'cover', objectPosition: 'top' }} sizes="48px" />
                                </div>
                              ) : (
                                <div className="w-12 h-16 rounded flex-shrink-0 bg-gray-100 flex items-center justify-center text-xl">{SHOP_PROFILE.itemEmoji}</div>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-gray-900 leading-tight">{it.name}</p>
                                <p className="text-xs text-gray-400 mt-0.5">{it.fabric || it.categoryName}</p>
                                <p className="text-sm font-semibold mt-1" style={{ color: '#8B1A2B' }}>{fmt(it.salePrice ?? it.originalPrice)}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 flex justify-between items-center border-t pt-3" style={{ borderColor: '#E5E7EB' }}>
                          <span className="text-sm text-gray-500">{items.length} {items.length !== 1 ? shopText.itemPlural : shopText.itemSingular}</span>
                          <span className="font-bold text-gray-900">{fmt(rowTotal)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-5 py-3 border-t flex items-center justify-between" style={{ borderColor: '#E5E7EB' }}>
              <p className="text-sm text-gray-500">Page {page} of {totalPages}</p>
              <div className="flex gap-2">
                <button onClick={() => goPage(page - 1)} disabled={page === 1} className="btn btn-secondary btn-sm">
                  <ChevronLeft size={14} />
                </button>
                <button onClick={() => goPage(page + 1)} disabled={page === totalPages} className="btn btn-secondary btn-sm">
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  )
}
