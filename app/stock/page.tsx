'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import toast from 'react-hot-toast'
import { Upload, Save, Download, Search, ChevronDown, ChevronUp, RefreshCw, X } from 'lucide-react'
import { SHOP_PROFILE } from '@/lib/shop-text'

// Jewellery shops keep sizes in the same place as colours
const SIZES = SHOP_PROFILE.optionKind === 'size'
const METAL = SHOP_PROFILE.materialColumn === 'metal'

interface VariantStock {
  id: string; colour: string; colour_hex: string
  stock: number; newStock: number; changed: boolean
}
interface ProductStock {
  id: string; name: string; fabric: string; category: string
  totalStock: number; variants: VariantStock[]; expanded: boolean
}

// Parse a single CSV line, respecting double-quoted fields that may contain commas.
// e.g. `"Banarasi, Red",Maroon,12` -> ['Banarasi, Red', 'Maroon', '12']
function parseCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++ }  // escaped quote
        else inQuotes = false
      } else cur += ch
    } else {
      if (ch === '"') inQuotes = true
      else if (ch === ',') { out.push(cur.trim()); cur = '' }
      else cur += ch
    }
  }
  out.push(cur.trim())
  return out
}

const normName = (s: string) => (s || '').toLowerCase().trim().replace(/\s+/g, ' ')

export default function StockPage() {
  const [products, setProducts] = useState<ProductStock[]>([])
  const [loading, setLoading]   = useState(true)
  const [saving, setSaving]     = useState(false)
  const [search, setSearch]     = useState('')
  const [tab, setTab]           = useState<'editor' | 'csv'>('editor')
  const [csvPreview, setCsvPreview] = useState<any[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  const loadProducts = useCallback(async () => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('products')
        .select(`id, name, fabric, ${METAL ? 'metal, purity, ' : ''}categories(name), product_variants(id, colour, colour_hex, stock)`)
        .order('name')
      if (error) throw new Error(error.message)
      setProducts((data || []).map((p: any) => ({
        id: p.id, name: p.name,
        fabric: (METAL ? [p.purity, p.metal].filter(Boolean).join(' ') : p.fabric) || '',
        category: p.categories?.name || '',
        totalStock: (p.product_variants || []).reduce((s: number, v: any) => s + (v.stock || 0), 0),
        variants: (p.product_variants || []).map((v: any) => ({
          id: v.id, colour: v.colour,
          colour_hex: v.colour_hex || '#8B1A2B',
          stock: v.stock || 0, newStock: v.stock || 0, changed: false,
        })).sort((a: any, b: any) => a.colour.localeCompare(b.colour)),
        expanded: false,
      })))
    } catch (e: any) {
      toast.error('Failed to load stock: ' + e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadProducts() }, [loadProducts])

  const updateVariant = (productId: string, variantId: string, value: number) => {
    const safe = Math.max(0, Number.isNaN(value) ? 0 : value)
    setProducts(prev => prev.map(p => {
      if (p.id !== productId) return p
      const variants = p.variants.map(v =>
        v.id === variantId ? { ...v, newStock: safe, changed: v.stock !== safe } : v
      )
      return { ...p, variants }
    }))
  }

  const toggleExpand = (id: string) =>
    setProducts(prev => prev.map(p => p.id === id ? { ...p, expanded: !p.expanded } : p))

  const expandAll  = () => setProducts(prev => prev.map(p => ({ ...p, expanded: true  })))
  const collapseAll = () => setProducts(prev => prev.map(p => ({ ...p, expanded: false })))

  const saveAll = async () => {
    const changed = products.flatMap(p =>
      p.variants.filter(v => v.changed).map(v => ({ variantId: v.id, newStock: v.newStock }))
    )
    if (changed.length === 0) { toast.error('No changes to save'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/save-stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates: changed }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        toast.error(`${(data.errors || []).length || 1} update(s) failed`)
      } else {
        toast.success(`${changed.length} variant${changed.length > 1 ? 's' : ''} updated!`)
      }
      loadProducts()
    } catch (e: any) { toast.error('Save failed: ' + e.message) }
    setSaving(false)
  }

  const downloadTemplate = () => {
    const rows = [`Product Name,${SHOP_PROFILE.optionLabel},New Stock`]
    products.forEach(p =>
      p.variants.forEach(v => rows.push(`"${p.name}","${v.colour}",${v.stock}`))
    )
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `skss-stock-${new Date().toISOString().split('T')[0]}.csv`
    a.click()
  }

  const handleCSV = (file: File) => {
    const reader = new FileReader()
    reader.onload = e => {
      const text = e.target?.result as string
      const lines = text.trim().split('\n')
      if (lines.length < 2) { toast.error('CSV appears empty'); return }
      const headers = parseCsvLine(lines[0]).map(h => h.toLowerCase().replace(/"/g, ''))
      const nameIdx   = headers.findIndex(h => h.includes('name') || h.includes('product'))
      const colourIdx = headers.findIndex(h => h.includes('colour') || h.includes('color') || h.includes('variant') || h.includes('size'))
      const stockIdx  = headers.findIndex(h => h.includes('stock') || h.includes('qty'))
      if (nameIdx === -1 || stockIdx === -1) {
        toast.error('CSV must have "Product Name" and "Stock" columns'); return
      }
      const parsed = lines.slice(1)
        .map(line => {
          const cols = parseCsvLine(line)
          const stock = parseInt(cols[stockIdx], 10)
          return { name: cols[nameIdx], colour: colourIdx !== -1 ? cols[colourIdx] : '', stock }
        })
        .filter(r => r.name && !isNaN(r.stock) && r.stock >= 0)
      if (parsed.length === 0) { toast.error('No valid rows found in CSV'); return }
      setCsvPreview(parsed)
    }
    reader.readAsText(file)
  }

  const applyCSV = async () => {
    if (csvPreview.length === 0) return
    setSaving(true)
    let updated = 0, notFound = 0, ambiguous = 0
    // Collect all updates in a single array and send as ONE batch request
    const batchUpdates: { variantId: string; newStock: number }[] = []
    for (const row of csvPreview) {
      const rn = normName(row.name)
      // Prefer an exact name match; only fall back to a "contains" match if it's unambiguous.
      let candidates = products.filter(p => normName(p.name) === rn)
      if (candidates.length === 0) {
        candidates = products.filter(p => normName(p.name).includes(rn) || rn.includes(normName(p.name)))
      }
      if (candidates.length === 0) { notFound++; continue }
      if (candidates.length > 1) { ambiguous++; continue }  // don't guess — skip ambiguous rows
      const product = candidates[0]

      if (row.colour) {
        const rc = normName(row.colour)
        let variant = product.variants.find(v => normName(v.colour) === rc)
        if (!variant) {
          const vc = product.variants.filter(v => normName(v.colour).includes(rc))
          variant = vc.length === 1 ? vc[0] : undefined
        }
        if (variant) { batchUpdates.push({ variantId: variant.id, newStock: row.stock }); updated++ }
        else { notFound++ }
      } else {
        const perVariant = Math.floor(row.stock / Math.max(1, product.variants.length))
        product.variants.forEach(v => batchUpdates.push({ variantId: v.id, newStock: perVariant }))
        updated++
      }
    }
    if (batchUpdates.length > 0) {
      try {
        const res = await fetch('/api/save-stock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ updates: batchUpdates }),
        })
        const data = await res.json()
        if (!res.ok || !data.ok) toast.error(`Some updates failed`)
        else toast.success(`Updated ${updated} product${updated !== 1 ? 's' : ''}${notFound > 0 ? ` · ${notFound} not found` : ''}${ambiguous > 0 ? ` · ${ambiguous} skipped (ambiguous name)` : ''}`)
      } catch { toast.error('Batch update failed') }
    } else {
      toast.error(`No matching products found${notFound > 0 ? ` (${notFound} rows had no match)` : ''}${ambiguous > 0 ? ` · ${ambiguous} ambiguous` : ''}`)
    }
    setCsvPreview([])
    if (fileRef.current) fileRef.current.value = ''
    loadProducts()
    setSaving(false)
  }

  const filtered = products.filter(p =>
    !search.trim() ||
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.category.toLowerCase().includes(search.toLowerCase()) ||
    p.fabric.toLowerCase().includes(search.toLowerCase())
  )

  const totalChanges = products.reduce((s, p) => s + p.variants.filter(v => v.changed).length, 0)
  const outOfStock   = products.filter(p => p.totalStock === 0).length
  const lowStock     = products.filter(p => p.totalStock > 0 && p.totalStock <= 5).length

  return (
    <AdminLayout>
      <div className="max-w-4xl">
        <div className="page-header">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Stock Management</h1>
            <p className="text-sm text-gray-500 mt-0.5">{SIZES ? 'Update stock per size' : 'Update stock per colour variant'}</p>
          </div>
          <div className="page-header-actions">
            <button type="button" onClick={loadProducts} disabled={loading}
              className="btn btn-secondary flex items-center gap-2">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            {tab === 'editor' && totalChanges > 0 && (
              <button type="button" onClick={saveAll} disabled={saving}
                className="btn btn-primary flex items-center gap-2">
                <Save size={15} />
                {saving ? 'Saving...' : `Save ${totalChanges} Change${totalChanges > 1 ? 's' : ''}`}
              </button>
            )}
          </div>
        </div>

        {/* Summary badges */}
        {!loading && (
          <div className="flex gap-3 mb-5 flex-wrap">
            <span className="badge bg-gray-100 text-gray-700">{products.length} products</span>
            {outOfStock > 0 && <span className="badge bg-red-100 text-red-700">{outOfStock} out of stock</span>}
            {lowStock > 0 && <span className="badge bg-orange-100 text-orange-700">{lowStock} low stock (≤5)</span>}
            {totalChanges > 0 && <span className="badge bg-yellow-100 text-yellow-700">{totalChanges} unsaved changes</span>}
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-0 mb-6 border-b border-gray-200">
          {[['editor', '📋 Inline Editor'], ['csv', '📄 CSV Upload']].map(([t, label]) => (
            <button key={t} type="button" onClick={() => setTab(t as any)}
              className="px-5 py-3 text-sm font-medium border-b-2 transition-all"
              style={{
                borderBottomColor: tab === t ? 'var(--crimson)' : 'transparent',
                color: tab === t ? 'var(--crimson)' : '#6B7280',
              }}>
              {label}
            </button>
          ))}
        </div>

        {tab === 'editor' && (
          <>
            <div className="flex gap-3 mb-4">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input className="input pl-9 pr-8" aria-label="Search products" placeholder={`Search by product, category or ${SHOP_PROFILE.materialLabel.toLowerCase()}...`}
                  value={search} onChange={e => setSearch(e.target.value)} />
                {search && (
                  <button type="button" onClick={() => setSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 hover:bg-gray-100 rounded">
                    <X size={12} className="text-gray-400" />
                  </button>
                )}
              </div>
              <button type="button" onClick={expandAll}
                className="btn btn-secondary btn-sm text-xs">Expand All</button>
              <button type="button" onClick={collapseAll}
                className="btn btn-secondary btn-sm text-xs">Collapse</button>
            </div>

            {loading ? (
              <div className="space-y-2">
                {[1,2,3,4].map(i => <div key={i} className="skeleton h-14 rounded-xl" />)}
              </div>
            ) : (
              <div className="space-y-2">
                {filtered.map(p => {
                  const hasChanges = p.variants.some(v => v.changed)
                  return (
                    <div key={p.id} className="card overflow-hidden"
                      style={{ borderColor: hasChanges ? '#F59E0B' : undefined }}>
                      <div className="flex items-center gap-4 px-4 py-3 cursor-pointer hover:bg-gray-50"
                        onClick={() => toggleExpand(p.id)}>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-gray-900 truncate">{p.name}</p>
                          <p className="text-xs text-gray-400">
                            {p.category}{p.fabric ? ` · ${p.fabric}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 flex-shrink-0">
                          <span className={`text-sm font-bold ${p.totalStock === 0 ? 'text-red-500' : p.totalStock <= 5 ? 'text-orange-500' : 'text-green-600'}`}>
                            {p.totalStock} units
                          </span>
                          {hasChanges && (
                            <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full font-medium">
                              Unsaved
                            </span>
                          )}
                          <span className="text-xs text-gray-400">
                            {p.variants.length} {SIZES ? 'size' : 'colour'}{p.variants.length !== 1 ? 's' : ''}
                          </span>
                          {p.expanded ? <ChevronUp size={15} className="text-gray-400" /> : <ChevronDown size={15} className="text-gray-400" />}
                        </div>
                      </div>

                      {p.expanded && (
                        <div className="border-t border-gray-100">
                          {p.variants.length === 0 ? (
                            <p className="text-xs text-gray-400 px-4 py-3">{SIZES ? 'No sizes — add sizes from the product editor' : 'No colour variants — add variants from the product editor'}</p>
                          ) : p.variants.map(v => (
                            <div key={v.id} className="flex items-center gap-4 px-4 py-2.5 border-b last:border-0 border-gray-50"
                              style={{ background: v.changed ? '#FFFBEB' : 'white' }}>
                              {!SIZES && <div className="w-4 h-4 rounded-full border flex-shrink-0"
                                style={{ background: v.colour_hex, borderColor: '#E5E7EB' }} />}
                              <p className="text-sm text-gray-700 flex-1">{v.colour}</p>
                              <div className="flex items-center gap-3">
                                <span className="text-xs text-gray-400">
                                  Was: <strong>{v.stock}</strong>
                                </span>
                                <input type="number" min="0" step="1"
                                  value={v.newStock}
                                  onChange={e => updateVariant(p.id, v.id, parseInt(e.target.value) || 0)}
                                  className="w-24 text-center border rounded-lg px-3 py-1.5 text-sm font-medium focus:outline-none"
                                  style={{
                                    borderColor: v.changed ? '#F59E0B' : '#E5E7EB',
                                    background: v.changed ? '#FFFBEB' : 'white',
                                  }} />
                                {v.changed && (
                                  <button type="button"
                                    onClick={() => updateVariant(p.id, v.id, v.stock)}
                                    className="text-xs text-gray-400 hover:text-gray-600" title="Reset">
                                    <X size={12} />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
                {filtered.length === 0 && (
                  <p className="text-center py-8 text-sm text-gray-400">
                    {search ? `No products matching "${search}"` : 'No products found'}
                  </p>
                )}
              </div>
            )}

            {totalChanges > 0 && (
              <div className="sticky bottom-4 mt-4 flex justify-end">
                <button type="button" onClick={saveAll} disabled={saving}
                  className="btn btn-primary shadow-lg flex items-center gap-2">
                  <Save size={15} />
                  {saving ? 'Saving...' : `Save ${totalChanges} Change${totalChanges > 1 ? 's' : ''}`}
                </button>
              </div>
            )}
          </>
        )}

        {tab === 'csv' && (
          <div className="space-y-5">
            <div className="card p-5" style={{ background: 'var(--cream)' }}>
              <h3 className="font-semibold text-gray-900 mb-3">CSV Instructions</h3>
              <ol className="text-sm text-gray-600 space-y-1 list-decimal list-inside">
                <li>Download the template — pre-filled with all your products and variants</li>
                <li>Edit only the <strong>New Stock</strong> column</li>
                <li>Save as CSV → upload → check preview → Apply</li>
              </ol>
              <p className="text-xs text-gray-400 mt-2">
                ✅ Per-variant · ✅ Partial name matching · ❌ Negative stock not allowed
              </p>
            </div>

            <div className="card p-5">
              <h3 className="font-semibold text-gray-900 mb-3">Step 1 — Download Template</h3>
              <button type="button" onClick={downloadTemplate} disabled={loading}
                className="btn btn-secondary flex items-center gap-2">
                <Download size={15} /> Download CSV Template
              </button>
            </div>

            <div className="card p-5">
              <h3 className="font-semibold text-gray-900 mb-3">Step 2 — Upload Updated CSV</h3>
              <label className="flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-8 cursor-pointer hover:border-red-300 transition-colors"
                style={{ borderColor: '#E5E7EB' }}>
                <Upload size={22} className="text-gray-400 mb-2" />
                <p className="text-sm font-medium text-gray-600">Click to upload CSV</p>
                <p className="text-xs text-gray-400 mt-1">
                  Must have &quot;Product Name&quot; and &quot;Stock&quot; columns
                </p>
                <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden"
                  onChange={e => e.target.files?.[0] && handleCSV(e.target.files[0])} />
              </label>
            </div>

            {csvPreview.length > 0 && (
              <div className="card p-5">
                <h3 className="font-semibold text-gray-900 mb-3">
                  Step 3 — Preview ({csvPreview.length} rows)
                </h3>
                <div className="overflow-auto max-h-64 mb-4 border rounded-lg" style={{ borderColor: '#E5E7EB' }}>
                  <table className="w-full text-sm">
                    <thead style={{ background: 'var(--cream)' }}>
                      <tr>
                        {['Product',SHOP_PROFILE.optionLabel,'New Stock','Match'].map(h => (
                          <th key={h} className="text-left px-4 py-2 font-semibold text-gray-600 text-xs">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {csvPreview.map((row, i) => {
                        const match = products.find(p =>
                          p.name.toLowerCase().includes(row.name.toLowerCase()) ||
                          row.name.toLowerCase().includes(p.name.toLowerCase())
                        )
                        return (
                          <tr key={i} className="border-t border-gray-100">
                            <td className="px-4 py-2 text-gray-900">{row.name}</td>
                            <td className="px-4 py-2 text-gray-500">{row.colour || '—'}</td>
                            <td className="px-4 py-2 font-semibold" style={{ color: 'var(--crimson)' }}>{row.stock}</td>
                            <td className="px-4 py-2">
                              {match
                                ? <span className="text-green-600 text-xs font-medium">✅ {match.name.slice(0,20)}</span>
                                : <span className="text-red-500 text-xs">❌ Not found</span>}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={() => { setCsvPreview([]); if (fileRef.current) fileRef.current.value = '' }}
                    className="btn btn-secondary flex-1">Clear</button>
                  <button type="button" onClick={applyCSV} disabled={saving}
                    className="btn btn-primary flex-1">
                    {saving ? 'Applying...' : 'Apply Updates'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </AdminLayout>
  )
}
