'use client'
import { useEffect, useState, useRef, useCallback } from 'react'
import { useConfirm } from '@/components/ui/ConfirmModal'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'
import Image from 'next/image'
import { Plus, Search, Edit, Trash2, Eye, EyeOff, ChevronLeft, ChevronRight, X, RefreshCw } from 'lucide-react'
import toast from 'react-hot-toast'
import { adminWrite } from '@/lib/admin-write'
import { SHOP_PROFILE } from '@/lib/shop-text'

const PAGE_SIZE = 20

export default function ProductsPage() {
  const [products, setProducts]   = useState<any[]>([])
  const [search, setSearch]       = useState('')
  const [loading, setLoading]     = useState(true)
  const [page, setPage]           = useState(1)
  const [totalCount, setTotal]    = useState(0)
  const [canDelete, setCanDelete] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { confirm, ConfirmModal } = useConfirm()

  // Load permission ONCE on mount — not inside the load() function
  useEffect(() => {
    const checkPerm = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
      const role = profile?.role || ''
      if (role === 'superadmin') { setCanDelete(true); return }
      if (!['admin', 'manager'].includes(role)) return
      const { data: permConfig } = await supabase.from('site_config')
        .select('value').eq('key', 'role_permissions').maybeSingle()
      if (permConfig?.value) {
        try {
          const all = JSON.parse(permConfig.value)
          const key = role === 'manager' ? 'admin' : role
          setCanDelete(all[key]?.products_delete !== false)
        } catch { setCanDelete(true) }
      } else { setCanDelete(true) }
    }
    checkPerm()
  }, [])

  const load = useCallback(async (p: number, q: string) => {
    setLoading(true)
    const from = (p - 1) * PAGE_SIZE
    const to   = from + PAGE_SIZE - 1
    try {
      let query = supabase
        .from('products')
        .select(`id, name, slug, fabric, ${SHOP_PROFILE.materialColumn === 'metal' ? 'metal, purity, ' : ''}is_active, is_featured, is_bestseller, original_price, sale_price, created_at, categories(name), product_images(url,is_primary), product_variants(stock)`, { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, to)
      if (q.trim()) query = query.ilike('name', `%${q.trim()}%`)
      const { data, count, error } = await query
      if (error) throw new Error(error.message)
      setProducts(data || [])
      setTotal(count || 0)
    } catch (e: any) {
      toast.error('Failed to load products: ' + e.message)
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

  const searchInputRef = useRef<HTMLInputElement>(null)
  const clearSearch = () => { setSearch(''); setPage(1); load(1, ''); searchInputRef.current?.focus() }

  const goPage = (p: number) => { setPage(p); load(p, search) }

  const toggleActive = async (id: string, current: boolean) => {
    const toggleResult = await adminWrite('products', 'update', { is_active: !current }, { id })
    if (!toggleResult.ok) { toast.error('Update failed: ' + toggleResult.error); return }
    setProducts(prev => prev.map(p => p.id === id ? { ...p, is_active: !current } : p))
    toast.success(current ? 'Product hidden' : 'Product published')
  }

  const deleteProduct = async (id: string, name: string) => {
    if (!canDelete) { toast.error('Only admins can delete products'); return }
    const confirmed = await confirm({
      title: 'Delete Product',
      message: `Permanently delete "${name}"? This removes the product, all images and variants. Cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!confirmed) return
    const delResult = await adminWrite('products', 'delete', undefined, { id })
    if (!delResult.ok) { toast.error('Delete failed: ' + delResult.error); return }
    setProducts(prev => prev.filter(p => p.id !== id))
    setTotal(prev => prev - 1)
    toast.success('Product deleted')
  }

  const totalPages = Math.ceil(totalCount / PAGE_SIZE)

  return (
    <AdminLayout>
      <div>
        <div className="page-header">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Products</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              {loading ? 'Loading...' : `${totalCount.toLocaleString('en-IN')} products`}
            </p>
          </div>
          <div className="page-header-actions">
            <button type="button" onClick={() => { setPage(1); load(1, search) }}
              className="btn btn-secondary flex items-center gap-1.5">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link href="/products/bulk" className="btn btn-secondary">Bulk Add</Link>
            <Link href="/products/new" className="btn btn-primary flex items-center gap-1.5">
              <Plus size={15} /> Add Product
            </Link>
          </div>
        </div>

        <div className="card">
          {/* Filter bar */}
          <div className="filter-bar">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input ref={searchInputRef} className="input pl-9 pr-8" style={{ height: 36 }}
                aria-label="Search products" placeholder="Search by product name..."
                value={search}
                onChange={e => handleSearch(e.target.value)} />
              {search && (
                <button type="button" onClick={clearSearch}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 hover:bg-gray-100 rounded">
                  <X size={12} className="text-gray-400" />
                </button>
              )}
            </div>
            {totalPages > 1 && (
              <p className="text-xs text-gray-400 hidden sm:block flex-shrink-0">
                {totalCount} results · Page {page}/{totalPages}
              </p>
            )}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm" style={{ minWidth: 640 }}>
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50">
                  {['Product','Category','Price','Stock','Status','Actions'].map(h => (
                    <th key={h} className="text-left px-5 py-3 text-xs font-semibold text-gray-500">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [1,2,3,4,5].map(i => (
                    <tr key={i} className="border-b border-gray-50">
                      {[200,80,80,80,70,80].map((w,j) => (
                        <td key={j} className="px-5 py-3">
                          <div className="skeleton h-4 rounded" style={{ width: w }} />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : products.map(p => {
                  const img = p.product_images?.find((i: any) => i.is_primary) || p.product_images?.[0]
                  const totalStock = (p.product_variants || []).reduce((s: number, v: any) => s + (v.stock || 0), 0)
                  const price = p.sale_price || p.original_price
                  return (
                    <tr key={p.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-14 border rounded overflow-hidden flex-shrink-0"
                            style={{ background: '#F5EDE3', borderColor: '#E8DDD4' }}>
                            {img?.url
                              ? <Image src={img.url} alt={p.name} width={40} height={56} className="w-full h-full object-cover" />
                              : <div className="w-full h-full flex items-center justify-center text-lg">{SHOP_PROFILE.itemEmoji}</div>}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-gray-900 truncate max-w-xs">{p.name}</p>
                            <p className="text-xs text-gray-400">{(SHOP_PROFILE.materialColumn === 'metal' ? [p.purity, p.metal].filter(Boolean).join(' ') : p.fabric) || '—'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-gray-600 text-sm">{p.categories?.name || '—'}</td>
                      <td className="px-5 py-3">
                        <span className="font-semibold text-gray-900">₹{Number(price).toLocaleString('en-IN')}</span>
                        {p.sale_price && (
                          <span className="text-xs line-through text-gray-400 ml-1">
                            ₹{Number(p.original_price).toLocaleString('en-IN')}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`badge ${totalStock === 0 ? 'bg-red-100 text-red-700' : totalStock <= 5 ? 'bg-orange-100 text-orange-700' : 'bg-green-100 text-green-700'}`}>
                          {totalStock === 0 ? 'Out of stock' : `${totalStock} units`}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`badge ${p.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                          {p.is_active ? 'Published' : 'Hidden'}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-1">
                          <Link href={`/products/${p.id}`}
                            className="p-1.5 rounded hover:bg-gray-100 transition-colors" title="Edit">
                            <Edit size={14} style={{ color: 'var(--crimson)' }} />
                          </Link>
                          <button type="button" onClick={() => toggleActive(p.id, p.is_active)} aria-label={p.is_active ? "Deactivate product" : "Activate product"}
                            className="p-1.5 rounded hover:bg-gray-100 transition-colors"
                            title={p.is_active ? 'Hide' : 'Publish'}>
                            {p.is_active ? <EyeOff size={14} className="text-gray-500" /> : <Eye size={14} className="text-gray-500" />}
                          </button>
                          {canDelete && (
                            <button type="button" onClick={() => deleteProduct(p.id, p.name)}
                              className="p-1.5 rounded hover:bg-red-50 transition-colors" title="Delete">
                              <Trash2 size={14} className="text-red-400" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {!loading && products.length === 0 && (
              <div className="text-center py-12">
                <p className="text-sm text-gray-400 mb-3">{search ? `No products matching "${search}"` : 'No products yet'}</p>
                {search
                  ? <button type="button" onClick={clearSearch} className="text-xs font-medium" style={{ color: 'var(--crimson)' }}>Clear search</button>
                  : <a href="/products/new" className="btn btn-primary btn-sm">+ Add First Product</a>}
              </div>
            )}
          </div>

          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-gray-100">
            {loading ? (
              [1,2,3].map(i => (
                <div key={i} className="flex items-center gap-3 p-4 animate-pulse">
                  <div className="skeleton w-12 h-16 rounded flex-shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="skeleton h-4 w-36 rounded" />
                    <div className="skeleton h-3 w-24 rounded" />
                  </div>
                </div>
              ))
            ) : products.map(p => {
              const img = p.product_images?.find((i: any) => i.is_primary) || p.product_images?.[0]
              const totalStock = (p.product_variants || []).reduce((s: number, v: any) => s + (v.stock || 0), 0)
              return (
                <div key={p.id} className="flex items-center gap-3 p-4">
                  <div className="w-12 h-16 border rounded overflow-hidden flex-shrink-0"
                    style={{ background: '#F5EDE3', borderColor: '#E8DDD4' }}>
                    {img?.url
                      ? <Image src={img.url} alt={p.name} width={48} height={64} className="w-full h-full object-cover" />
                      : <div className="w-full h-full flex items-center justify-center">{SHOP_PROFILE.itemEmoji}</div>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 truncate text-sm">{p.name}</p>
                    <p className="text-xs text-gray-400">
                      {p.categories?.name || '—'} · ₹{Number(p.sale_price || p.original_price).toLocaleString('en-IN')}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className={`badge text-xs ${totalStock === 0 ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
                        {totalStock} units
                      </span>
                      <span className={`badge text-xs ${p.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                        {p.is_active ? 'Live' : 'Hidden'}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5 flex-shrink-0">
                    <Link href={`/products/${p.id}`} className="p-2 rounded bg-gray-100">
                      <Edit size={13} style={{ color: 'var(--crimson)' }} />
                    </Link>
                    <button type="button" onClick={() => toggleActive(p.id, p.is_active)} aria-label={p.is_active ? "Deactivate product" : "Activate product"}
                      className="p-2 rounded bg-gray-100">
                      {p.is_active ? <EyeOff size={13} className="text-gray-500" /> : <Eye size={13} className="text-gray-500" />}
                    </button>
                    {canDelete && (
                      <button type="button" onClick={() => deleteProduct(p.id, p.name)}
                        className="p-2 rounded bg-red-50">
                        <Trash2 size={13} className="text-red-400" />
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
            {!loading && products.length === 0 && (
              <p className="text-center py-10 text-sm text-gray-400">
                {search ? `No products matching "${search}"` : 'No products yet'}
              </p>
            )}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 p-4 border-t border-gray-100">
              <button type="button" onClick={() => goPage(Math.max(1, page - 1))}
                disabled={page === 1 || loading} className="p-2 rounded border disabled:opacity-30"
                style={{ borderColor: '#E5E7EB' }}>
                <ChevronLeft size={16} />
              </button>
              <span className="text-sm text-gray-600">Page {page} of {totalPages}</span>
              <button type="button" onClick={() => goPage(Math.min(totalPages, page + 1))}
                disabled={page === totalPages || loading} className="p-2 rounded border disabled:opacity-30"
                style={{ borderColor: '#E5E7EB' }}>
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
