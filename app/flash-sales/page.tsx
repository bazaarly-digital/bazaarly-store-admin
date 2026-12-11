'use client'
import { useEffect, useState } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { adminWrite } from '@/lib/admin-write'
import { Plus, Trash2, Edit2, Check, X, Zap, Package, Upload, AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { useConfirm } from '@/components/ui/ConfirmModal'
import { useShopText } from '@/lib/use-shop-text'

interface FlashSale { id: string; title: string; description: string; starts_at: string; ends_at: string; is_active: boolean; banner_image: string }
interface SaleProduct { id: string; flash_sale_id: string; product_id: string | null; sale_name: string; sale_description: string; sale_image_url: string; original_price: number; sale_price: number; stock_quantity: number; is_standalone: boolean; products?: { name: string; images?: any[] } }
interface CatalogueProduct { id: string; name: string; original_price: number; sale_price: number | null }

type Tab = 'sales' | 'products'

export default function FlashSalesPage() {
  const shopText = useShopText()
  const [sales, setSales] = useState<FlashSale[]>([])
  const [activeSaleId, setActiveSaleId] = useState<string | null>(null)
  const [saleProducts, setSaleProducts] = useState<SaleProduct[]>([])
  const [catalogueProducts, setCatalogueProducts] = useState<CatalogueProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [cloudName, setCloudName] = useState('')
  const [tab, setTab] = useState<Tab>('sales')
  const [showSaleForm, setShowSaleForm] = useState(false)
  const [showProductForm, setShowProductForm] = useState(false)
  const [editingSaleId, setEditingSaleId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const { confirm, ConfirmModal } = useConfirm()

  const [saleForm, setSaleForm] = useState({ title: '', description: '', starts_at: '', ends_at: '', is_active: false, banner_image: '' })
  const [productForm, setProductForm] = useState({ product_id: '', sale_name: '', sale_description: '', sale_image_url: '', original_price: '', sale_price: '', stock_quantity: '', is_standalone: false })

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    const [{ data: s }, { data: cfg }, { data: cp }] = await Promise.all([
      supabase.from('flash_sales').select('*').order('created_at', { ascending: false }),
      supabase.from('site_config').select('value').eq('key', 'cloudinary_cloud_name').maybeSingle(),
      supabase.from('products').select('id, name, original_price, sale_price').eq('is_active', true).order('name').limit(200),
    ])
    setSales(s || [])
    setCatalogueProducts(cp || [])
    if ((cfg as any)?.value) setCloudName((cfg as any).value)
    setLoading(false)
  }

  async function loadSaleProducts(saleId: string) {
    const { data } = await supabase.from('flash_sale_products').select('*, products(name)').eq('flash_sale_id', saleId)
    setSaleProducts(data || [])
  }

  async function uploadImage(file: File): Promise<string | null> {
    if (!cloudName) { toast.error('Cloudinary not configured'); return null }
    setUploading(true)
    const fd = new FormData(); fd.append('file', file); fd.append('upload_preset', 'skss_banners')
    try {
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: 'POST', body: fd })
      const data = await res.json(); return data.secure_url || null
    } catch { toast.error('Upload failed'); return null }
    finally { setUploading(false) }
  }

  // Only one sale can be active at a time
  async function saveSale() {
    if (!saleForm.title.trim() || !saleForm.starts_at || !saleForm.ends_at) { toast.error('Title, start and end time required'); return }
    if (new Date(saleForm.ends_at) <= new Date(saleForm.starts_at)) { toast.error('End time must be after start time'); return }
    // Enforce one active sale at a time
    if (saleForm.is_active && !editingSaleId) {
      const hasActive = sales.some(s => s.is_active)
      if (hasActive) { toast.error('Another sale is already active. Deactivate it first.'); return }
    }
    setSaving(true)
    const payload = { ...saleForm, title: saleForm.title.trim(), description: saleForm.description.trim() }
    const res = editingSaleId
      ? await adminWrite('flash_sales', 'update', payload, { id: editingSaleId })
      : await adminWrite('flash_sales', 'insert', payload)
    if (res.ok) { toast.success(editingSaleId ? 'Sale updated' : 'Sale created'); resetSaleForm(); load() }
    else toast.error(res.error || 'Failed')
    setSaving(false)
  }

  async function addSaleProduct() {
    if (!activeSaleId) { toast.error('Select a sale first'); return }
    if (!productForm.sale_price || Number(productForm.sale_price) <= 0) { toast.error('Sale price required'); return }
    if (productForm.is_standalone && !productForm.sale_name.trim()) { toast.error('Product name required for standalone items'); return }
    if (!productForm.is_standalone && !productForm.product_id) { toast.error('Select a product from catalogue'); return }
    setSaving(true)
    const payload: any = {
      flash_sale_id: activeSaleId,
      is_standalone: productForm.is_standalone,
      sale_price: Number(productForm.sale_price),
      original_price: Number(productForm.original_price) || Number(productForm.sale_price),
      stock_quantity: Number(productForm.stock_quantity) || 0,
    }
    if (productForm.is_standalone) {
      payload.sale_name = productForm.sale_name.trim()
      payload.sale_description = productForm.sale_description.trim()
      payload.sale_image_url = productForm.sale_image_url
    } else {
      payload.product_id = productForm.product_id
    }
    const res = await adminWrite('flash_sale_products', 'insert', payload)
    if (res.ok) { toast.success('Product added to sale'); resetProductForm(); loadSaleProducts(activeSaleId) }
    else toast.error(res.error || 'Failed')
    setSaving(false)
  }

  async function delSaleProduct(id: string) {
    if (!await confirm({ title: 'Remove product', message: 'Remove this product from the sale?', confirmLabel: 'Remove', danger: true })) return
    const res = await adminWrite('flash_sale_products', 'delete', {}, { id })
    if (res.ok && activeSaleId) { toast.success('Removed'); loadSaleProducts(activeSaleId) }
    else toast.error(res.error || 'Failed')
  }

  async function delSale(id: string, title: string) {
    if (!await confirm({ title: 'Delete sale', message: `Delete "${title}"? All associated sale products will also be deleted.`, confirmLabel: 'Delete', danger: true })) return
    const res = await adminWrite('flash_sales', 'delete', {}, { id })
    if (res.ok) { toast.success('Sale deleted'); if (activeSaleId === id) { setActiveSaleId(null); setSaleProducts([]) }; load() }
    else toast.error(res.error || 'Failed')
  }

  function resetSaleForm() { setSaleForm({ title: '', description: '', starts_at: '', ends_at: '', is_active: false, banner_image: '' }); setEditingSaleId(null); setShowSaleForm(false) }
  function resetProductForm() { setProductForm({ product_id: '', sale_name: '', sale_description: '', sale_image_url: '', original_price: '', sale_price: '', stock_quantity: '', is_standalone: false }); setShowProductForm(false) }

  function startEditSale(s: FlashSale) {
    setSaleForm({ title: s.title, description: s.description || '', starts_at: s.starts_at.slice(0,16), ends_at: s.ends_at.slice(0,16), is_active: s.is_active, banner_image: s.banner_image || '' })
    setEditingSaleId(s.id); setShowSaleForm(true); window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function selectSale(id: string) { setActiveSaleId(id); loadSaleProducts(id); setTab('products') }

  const activeSale = sales.find(s => s.is_active)
  const isExpired = (sale: FlashSale) => new Date(sale.ends_at) < new Date()

  return (
    <AdminLayout>
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Zap size={22} className="text-yellow-500" /> Flash Sales</h1>
            <p className="text-sm text-gray-500 mt-1">Create time-limited sales with countdown timers on the storefront</p>
          </div>
          {tab === 'sales' && !showSaleForm && (
            <button type="button" onClick={() => setShowSaleForm(true)} className="btn-primary flex items-center gap-2"><Plus size={16} /> New Sale</button>
          )}
          {tab === 'products' && activeSaleId && !showProductForm && (
            <button type="button" onClick={() => setShowProductForm(true)} className="btn-primary flex items-center gap-2"><Plus size={16} /> Add Product</button>
          )}
        </div>

        {/* Tab switcher */}
        <div className="flex border-b mb-6" style={{ borderColor: '#E5E7EB' }}>
          {(['sales', 'products'] as Tab[]).map(t => (
            <button key={t} type="button" onClick={() => setTab(t)}
              className={`px-4 py-2 text-sm font-medium capitalize border-b-2 transition-colors ${tab === t ? 'border-crimson text-crimson' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
              {t === 'products' ? `Products${activeSaleId ? '' : ' (select a sale)'}` : t}
            </button>
          ))}
        </div>

        {/* SALES TAB */}
        {tab === 'sales' && (
          <>
            {showSaleForm && (
              <div className="card p-6 mb-6 space-y-4">
                <h2 className="font-semibold text-gray-900">{editingSaleId ? 'Edit Sale' : 'New Flash Sale'}</h2>
                {!editingSaleId && activeSale && (
                  <div className="flex items-start gap-2 p-3 bg-yellow-50 rounded border border-yellow-200">
                    <AlertTriangle size={16} className="text-yellow-600 mt-0.5 flex-shrink-0" />
                    <p className="text-sm text-yellow-800">&quot;{activeSale.title}&quot; is currently active. You can create a new sale but cannot activate it until the current one is deactivated.</p>
                  </div>
                )}
                <div><label className="label">Sale Title *</label><input className="input" value={saleForm.title} onChange={e => setSaleForm(f => ({ ...f, title: e.target.value }))} placeholder="e.g. Diwali Mega Sale" /></div>
                <div><label className="label">Description</label><input className="input" value={saleForm.description} onChange={e => setSaleForm(f => ({ ...f, description: e.target.value }))} placeholder={shopText.examples.saleDescription} /></div>
                <div className="grid grid-cols-2 gap-4">
                  <div><label className="label">Start Date & Time *</label><input type="datetime-local" className="input" value={saleForm.starts_at} onChange={e => setSaleForm(f => ({ ...f, starts_at: e.target.value }))} /></div>
                  <div><label className="label">End Date & Time *</label><input type="datetime-local" className="input" value={saleForm.ends_at} onChange={e => setSaleForm(f => ({ ...f, ends_at: e.target.value }))} /></div>
                </div>
                <div className="flex items-center gap-2">
                  <input type="checkbox" id="sale-active" checked={saleForm.is_active}
                    onChange={e => {
                      if (e.target.checked && !editingSaleId && activeSale) { toast.error('Deactivate the current active sale first'); return }
                      setSaleForm(f => ({ ...f, is_active: e.target.checked }))
                    }} />
                  <label htmlFor="sale-active" className="text-sm text-gray-700 font-medium">Activate this sale now</label>
                  <span className="text-xs text-gray-400">(only one sale can be active at a time)</span>
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={saveSale} disabled={saving} className="btn-primary flex items-center gap-2"><Check size={15} /> {saving ? 'Saving...' : editingSaleId ? 'Update Sale' : 'Create Sale'}</button>
                  <button type="button" onClick={resetSaleForm} className="btn-outline">Cancel</button>
                </div>
              </div>
            )}

            {loading ? (
              <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-crimson border-t-transparent rounded-full animate-spin" /></div>
            ) : sales.length === 0 ? (
              <div className="card p-12 text-center text-gray-400"><p className="text-4xl mb-3">⚡</p><p className="text-lg font-medium mb-1">No flash sales yet</p><p className="text-sm">Create your first flash sale for Diwali, Navratri, or any festival</p></div>
            ) : (
              <div className="space-y-3">
                {sales.map(s => {
                  const expired = isExpired(s)
                  return (
                    <div key={s.id} className={`card p-4 border-l-4 ${s.is_active ? 'border-l-green-500' : expired ? 'border-l-gray-300' : 'border-l-yellow-400'}`}>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <p className="font-semibold text-gray-900">{s.title}</p>
                            {s.is_active && <span className="text-xs bg-green-100 text-green-700 font-medium px-2 py-0.5 rounded-full">● LIVE</span>}
                            {!s.is_active && expired && <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">Expired</span>}
                            {!s.is_active && !expired && <span className="text-xs bg-yellow-50 text-yellow-700 px-2 py-0.5 rounded-full">Scheduled</span>}
                          </div>
                          {s.description && <p className="text-sm text-gray-500 mb-1">{s.description}</p>}
                          <p className="text-xs text-gray-400">
                            {new Date(s.starts_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} →{' '}
                            {new Date(s.ends_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <button type="button" onClick={() => selectSale(s.id)} className="btn-outline text-xs py-1.5 px-3 flex items-center gap-1"><Package size={13} /> Products</button>
                          <button type="button" onClick={() => startEditSale(s)} className="p-1.5 text-gray-400 hover:text-blue-600"><Edit2 size={15} /></button>
                          <button type="button" onClick={() => delSale(s.id, s.title)} className="p-1.5 text-gray-400 hover:text-red-500"><Trash2 size={15} /></button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}

        {/* PRODUCTS TAB */}
        {tab === 'products' && (
          <>
            {!activeSaleId ? (
              <div className="card p-12 text-center text-gray-400">
                <p className="text-4xl mb-3">⚡</p>
                <p className="text-lg font-medium mb-1">Select a sale first</p>
                <p className="text-sm">Go to the Sales tab and click &quot;Products&quot; on a sale to manage its products</p>
                <button type="button" onClick={() => setTab('sales')} className="btn-primary mt-4">Go to Sales</button>
              </div>
            ) : (
              <>
                <div className="card p-3 mb-4 flex items-center gap-2 bg-blue-50 border-blue-200">
                  <Zap size={15} className="text-blue-500" />
                  <span className="text-sm text-blue-800 font-medium">Managing: {sales.find(s => s.id === activeSaleId)?.title}</span>
                  <button type="button" onClick={() => { setActiveSaleId(null); setSaleProducts([]); setTab('sales') }} className="ml-auto text-xs text-blue-600 hover:underline">Change</button>
                </div>

                {showProductForm && (
                  <div className="card p-6 mb-4 space-y-4">
                    <h3 className="font-semibold text-gray-900">Add Product to Sale</h3>
                    <div className="flex rounded overflow-hidden border" style={{ borderColor: '#E5E7EB' }}>
                      <button type="button" onClick={() => setProductForm(f => ({ ...f, is_standalone: false, sale_name: '', sale_image_url: '' }))}
                        className={`flex-1 py-2 text-sm font-medium transition-colors ${!productForm.is_standalone ? 'bg-crimson text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                        From Catalogue
                      </button>
                      <button type="button" onClick={() => setProductForm(f => ({ ...f, is_standalone: true, product_id: '' }))}
                        className={`flex-1 py-2 text-sm font-medium transition-colors ${productForm.is_standalone ? 'bg-crimson text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                        Standalone Item
                      </button>
                    </div>

                    {!productForm.is_standalone ? (
                      <div>
                        <label className="label">Select Product *</label>
                        <select className="input" value={productForm.product_id} onChange={e => {
                          const p = catalogueProducts.find(c => c.id === e.target.value)
                          setProductForm(f => ({ ...f, product_id: e.target.value, original_price: String(p?.original_price || ''), sale_price: String(p?.sale_price || '') }))
                        }}>
                          <option value="">Choose from catalogue...</option>
                          {catalogueProducts.map(p => <option key={p.id} value={p.id}>{p.name} — ₹{p.original_price.toLocaleString('en-IN')}</option>)}
                        </select>
                      </div>
                    ) : (
                      <>
                        <div><label className="label">Product Name *</label><input className="input" value={productForm.sale_name} onChange={e => setProductForm(f => ({ ...f, sale_name: e.target.value }))} placeholder={shopText.examples.productName} /></div>
                        <div><label className="label">Description</label><textarea className="input" rows={2} value={productForm.sale_description} onChange={e => setProductForm(f => ({ ...f, sale_description: e.target.value }))} /></div>
                        <div>
                          <label className="label">Image</label>
                          {productForm.sale_image_url ? (
                            <div className="relative w-20 h-28 rounded overflow-hidden border">
                              <img src={productForm.sale_image_url} alt="" className="w-full h-full object-cover" />
                              <button type="button" onClick={() => setProductForm(f => ({ ...f, sale_image_url: '' }))} className="absolute top-0.5 right-0.5 w-5 h-5 bg-red-500 text-white rounded-full flex items-center justify-center"><X size={10} /></button>
                            </div>
                          ) : (
                            <label className="btn-outline flex items-center gap-2 w-fit cursor-pointer">
                              <Upload size={14} />{uploading ? 'Uploading...' : 'Upload Image'}
                              <input type="file" className="hidden" accept="image/*" disabled={uploading} onChange={async e => { const f = e.target.files?.[0]; if (!f) return; const url = await uploadImage(f); if (url) setProductForm(fm => ({ ...fm, sale_image_url: url })) }} />
                            </label>
                          )}
                        </div>
                      </>
                    )}

                    <div className="grid grid-cols-3 gap-3">
                      <div><label className="label">Original Price *</label><input type="number" className="input" value={productForm.original_price} onChange={e => setProductForm(f => ({ ...f, original_price: e.target.value }))} placeholder="5000" /></div>
                      <div><label className="label">Sale Price *</label><input type="number" className="input" value={productForm.sale_price} onChange={e => setProductForm(f => ({ ...f, sale_price: e.target.value }))} placeholder="3500" /></div>
                      <div><label className="label">Stock Qty</label><input type="number" className="input" value={productForm.stock_quantity} onChange={e => setProductForm(f => ({ ...f, stock_quantity: e.target.value }))} placeholder="10" /></div>
                    </div>
                    <div className="flex gap-3">
                      <button type="button" onClick={addSaleProduct} disabled={saving} className="btn-primary flex items-center gap-2"><Check size={15} />{saving ? 'Adding...' : 'Add to Sale'}</button>
                      <button type="button" onClick={resetProductForm} className="btn-outline">Cancel</button>
                    </div>
                  </div>
                )}

                {saleProducts.length === 0 ? (
                  <div className="card p-8 text-center text-gray-400"><p className="text-2xl mb-2">📦</p><p className="font-medium mb-1">No products in this sale yet</p><p className="text-sm">Add catalogue products or create standalone sale items</p></div>
                ) : (
                  <div className="space-y-2">
                    {saleProducts.map(p => {
                      const discount = p.original_price > 0 ? Math.round((1 - p.sale_price / p.original_price) * 100) : 0
                      return (
                        <div key={p.id} className="card p-4 flex items-center gap-4">
                          {p.sale_image_url && <img src={p.sale_image_url} alt="" className="w-12 h-16 object-cover rounded flex-shrink-0" />}
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-gray-900 text-sm">{p.is_standalone ? p.sale_name : (p.products as any)?.name || 'Product'}</p>
                            <p className="text-xs text-gray-500 mt-0.5">
                              <span className="line-through mr-1">₹{Number(p.original_price).toLocaleString('en-IN')}</span>
                              <span className="text-green-700 font-semibold">₹{Number(p.sale_price).toLocaleString('en-IN')}</span>
                              {discount > 0 && <span className="ml-1 bg-red-50 text-red-600 text-xs px-1 rounded">{discount}% off</span>}
                            </p>
                            <p className="text-xs text-gray-400 mt-0.5">Stock: {p.stock_quantity} · {p.is_standalone ? 'Standalone item' : 'Catalogue product'}</p>
                          </div>
                          <button type="button" onClick={() => delSaleProduct(p.id)} className="p-1.5 text-gray-400 hover:text-red-500 flex-shrink-0"><Trash2 size={15} /></button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
      {ConfirmModal}
    </AdminLayout>
  )
}
