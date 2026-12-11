'use client'
import { useState, useEffect, useRef } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import toast from 'react-hot-toast'
import { Upload, X, Save, Plus, Image as ImageIcon, AlertCircle, Smartphone } from 'lucide-react'
import { useShopText } from '@/lib/use-shop-text'
import { SHOP_PROFILE, SHOP_TYPE, materialList } from '@/lib/shop-text'

const IS_JEWELLERY = SHOP_TYPE === 'jewellery'

const OCCASIONS = ['Wedding','Festive','Casual','Office','Party','Religious','Daily Wear']
const DEFAULT_WEAVE_TYPES = ['Kanjivaram','Banarasi','Chanderi','Tant','Patola','Sambalpuri','Ikkat','Jamdani','Phulkari','Gadwal','Paithani','Maheshwari','Bhagalpuri','Pochampally','Kasavu','Narayanpet','Handloom','Powerloom']
const DEFAULT_FABRICS = ['Silk','Cotton','Georgette','Chiffon','Linen','Organza','Net','Crepe','Tussar','Chanderi','Satin','Velvet','Khadi','Viscose']

interface BulkProduct {
  id: string
  imageFile: File | null
  imagePreview: string
  imageUrl: string
  uploading: boolean
  name: string
  description: string
  fabric: string
  weaveType: string
  originRegion: string
  categoryId: string
  originalPrice: string
  salePrice: string
  stock: string
  colour: string
  colourHex: string
  occasions: string[]
  careInstructions: string
  gstRate: string
  isFeatured: boolean
  isBestseller: boolean
  error: string   // per-row validation error shown inline
  // Jewellery shops
  metal: string
  purity: string
  netWeight: string
  grossWeight: string
  huid: string
}

const emptyProduct = (): BulkProduct => ({
  id: Math.random().toString(36).slice(2),
  imageFile: null, imagePreview: '', imageUrl: '',
  uploading: false, name: '', description: '', fabric: '', weaveType: '',
  originRegion: '', categoryId: '', originalPrice: '', salePrice: '',
  stock: '1', colour: '', colourHex: '#8B1A2B',
  occasions: [], careInstructions: SHOP_PROFILE.defaultCare,
  gstRate: String(SHOP_PROFILE.defaultGstRate), isFeatured: false, isBestseller: false, error: '',
  metal: '', purity: '', netWeight: '', grossWeight: '', huid: '',
})

const MAX_BULK_ROWS = 20

export default function CatalogueBulkAddPage() {
  const shopText = useShopText()
  const [rows, setRows]           = useState<BulkProduct[]>([emptyProduct()])
  const [categories, setCategories] = useState<any[]>([])
  const [saving, setSaving]       = useState(false)
  const [cloudName, setCloudName] = useState('')
  const [fabrics, setFabrics]     = useState<string[]>(DEFAULT_FABRICS)
  const [weaveTypes]              = useState<string[]>(DEFAULT_WEAVE_TYPES)
  const [metals, setMetals]       = useState<string[]>(IS_JEWELLERY ? SHOP_PROFILE.materialDefaults : [])
  const multiRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    supabase.from('categories').select('id, name').eq('is_active', true)
      .then(({ data }) => setCategories(data || []))
    supabase.from('site_config').select('key,value').in('key', ['cloudinary_cloud_name','fabric_types','metal_types'])
      .then(({ data }) => {
        if (!data) return
        data.forEach((r: any) => {
          if (r.key === 'cloudinary_cloud_name' && r.value) setCloudName(r.value)
          if (r.key === 'fabric_types' && r.value) { try { setFabrics(JSON.parse(r.value)) } catch {} }
          if (r.key === 'metal_types' && IS_JEWELLERY) setMetals(materialList(r.value))
        })
      })
  }, [])

  const update = (id: string, field: keyof BulkProduct, value: any) =>
    setRows(prev => prev.map(r => r.id === id ? { ...r, [field]: value, error: '' } : r))

  const uploadImage = async (_rowId: string, file: File): Promise<string> => {
    if (!cloudName) { toast.error('Set Cloudinary Cloud Name in Config first'); return '' }
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
    if (!allowed.includes(file.type)) { toast.error('Use JPEG, PNG or WebP only'); return '' }
    if (file.size > 10 * 1024 * 1024) { toast.error('Image must be under 10MB'); return '' }
    const fd = new FormData()
    fd.append('file', file)
    fd.append('upload_preset', 'skss_products')
    fd.append('folder', 'skss/products')
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: 'POST', body: fd })
    const data = await res.json()
    if (!data.secure_url) throw new Error(data.error?.message || 'Upload failed')
    return data.secure_url
  }

  const handleSingleImage = async (id: string, file: File) => {
    update(id, 'imagePreview', URL.createObjectURL(file))
    update(id, 'imageFile', file)
    update(id, 'uploading', true)
    try {
      const url = await uploadImage(id, file)
      if (url) { update(id, 'imageUrl', url); toast.success('Image uploaded!') }
    } catch { toast.error('Image upload failed') }
    update(id, 'uploading', false)
  }

  const handleMultipleImages = async (files: FileList) => {
    // Respect MAX_BULK_ROWS — each row triggers a Cloudinary upload + API call on save.
    const currentCount = rows.filter(r => r.name || r.imagePreview).length
    const hasOnlyEmpty = rows.length === 1 && !rows[0].name && !rows[0].imagePreview
    const slots = MAX_BULK_ROWS - (hasOnlyEmpty ? 0 : currentCount)
    const filesToUse = Array.from(files).slice(0, slots)
    if (filesToUse.length < files.length) {
      toast.error(`Only ${slots} slot(s) available — ${files.length - filesToUse.length} image(s) skipped. Save this batch first.`)
    }
    if (filesToUse.length === 0) return
    const newRows: BulkProduct[] = filesToUse.map(file => ({
      ...emptyProduct(),
      imageFile: file,
      imagePreview: URL.createObjectURL(file),
      name: file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ')
        .split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
      uploading: true,
    }))
    setRows(prev => {
      const hasEmpty = prev.length === 1 && !prev[0].name && !prev[0].imagePreview
      return hasEmpty ? newRows : [...prev, ...newRows]
    })
    if (!cloudName) {
      toast.error('Set Cloudinary Cloud Name in Config first')
      newRows.forEach(r => setRows(prev => prev.map(p => p.id === r.id ? { ...p, uploading: false } : p)))
      return
    }
    // All uploads in parallel
    await Promise.all(newRows.map(async (row, i) => {
      try {
        const url = await uploadImage(row.id, filesToUse[i])
        setRows(prev => prev.map(r => r.id === row.id ? { ...r, imageUrl: url, uploading: false } : r))
      } catch {
        setRows(prev => prev.map(r => r.id === row.id ? { ...r, uploading: false } : r))
      }
    }))
    toast.success(`${newRows.length} images uploaded!`)
  }

  const removeRow = (id: string) => setRows(prev => prev.filter(r => r.id !== id))

  const addRow = () => {
    if (rows.length >= MAX_BULK_ROWS) {
      toast.error(`Maximum ${MAX_BULK_ROWS} products per bulk upload. Save this batch first.`)
      return
    }
    setRows(prev => [...prev, emptyProduct()])
  }

  const toggleOccasion = (id: string, occ: string) =>
    setRows(prev => prev.map(r => r.id === id ? {
      ...r, occasions: r.occasions.includes(occ)
        ? r.occasions.filter(o => o !== occ)
        : [...r.occasions, occ]
    } : r))

  const saveAll = async () => {
    // Validate all rows
    let hasErrors = false
    setRows(prev => prev.map(r => {
      if (!r.name.trim()) { hasErrors = true; return { ...r, error: 'Product name is required' } }
      if (!r.originalPrice || Number(r.originalPrice) <= 0) { hasErrors = true; return { ...r, error: 'Original price must be > 0' } }
      if (r.salePrice && Number(r.salePrice) >= Number(r.originalPrice)) { hasErrors = true; return { ...r, error: 'Sale price must be less than original price' } }
      if (IS_JEWELLERY && r.netWeight && r.grossWeight && Number(r.netWeight) > Number(r.grossWeight)) { hasErrors = true; return { ...r, error: 'Net weight cannot be more than gross weight' } }
      if (IS_JEWELLERY && r.huid.trim() && !/^[A-Za-z0-9]{6}$/.test(r.huid.trim())) { hasErrors = true; return { ...r, error: 'HUID should be 6 letters or numbers' } }
      if (!r.categoryId) { hasErrors = true; return { ...r, error: 'Category is required' } }
      if (!r.stock || Number(r.stock) < 0) { hasErrors = true; return { ...r, error: 'Stock must be 0 or more' } }
      if (r.uploading) { hasErrors = true; return { ...r, error: 'Wait for image to finish uploading' } }
      return { ...r, error: '' }
    }))
    if (hasErrors) { toast.error('Fix errors before saving'); return }

    const valid = rows.filter(r => r.name.trim())
    if (valid.length === 0) { toast.error('Add at least one product'); return }

    // Soft warning: catalogue groups by occasion, so an item with no occasion only
    // shows under "Browse all" — let the user proceed but make them aware.
    if (valid.some(r => r.occasions.length === 0)) {
      toast('Tip: items with no occasion only appear under "Browse all" in the catalogue.', { icon: SHOP_PROFILE.itemEmoji })
    }

    setSaving(true)
    let saved = 0

    // Use create-product API (service role — bypasses RLS). refreshSession avoids a stale token.
    const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession()
    const session = refreshed.session
    if (!session || refreshErr) { toast.error('Session expired — please log in again'); setSaving(false); return }
    const token = session.access_token

    for (const row of valid) {
      try {
        const slug = row.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
          + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5)

        const productData = {
          name: row.name.trim(), slug,
          description: row.description,
          fabric: row.fabric, weave_type: row.weaveType,
          origin_region: row.originRegion, occasion: row.occasions,
          care_instructions: row.careInstructions,
          category_id: row.categoryId,
          original_price: Number(row.originalPrice),
          sale_price: row.salePrice ? Number(row.salePrice) : null,
          gst_rate: Number(row.gstRate),
          is_featured: row.isFeatured, is_bestseller: row.isBestseller, is_active: true,
          // This is the catalogue bulk-add — every product is published to the swipe catalogue.
          show_in_catalogue: true,
          // Note: stock is NOT on products table — it lives on product_variants
          ...(IS_JEWELLERY ? {
            fabric: null, weave_type: null, origin_region: null, length: null,
            metal: row.metal || null, purity: row.purity.trim() || null,
            net_weight_g: row.netWeight ? Number(row.netWeight) : null,
            gross_weight_g: row.grossWeight ? Number(row.grossWeight) : null,
            huid: row.huid.trim().toUpperCase() || null,
          } : {}),
        }

        const images = row.imageUrl ? [{ url: row.imageUrl, publicId: row.imageUrl, isPrimary: true }] : []
        // jewellery: no size entered = one size (the size picker stays hidden)
        const variantColour = row.colour.trim() || (IS_JEWELLERY ? 'Single Piece' : 'Default')
        const variants = [{
          colour: variantColour,
          colour_hex: row.colourHex || '#8B1A2B',
          stock: Math.max(0, Number(row.stock)),
          sku: `${slug}-${variantColour.toLowerCase().replace(/\s+/g, '-')}`,
          image_url: null,
        }]

        const res = await fetch('/api/create-product', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ productData, images, variants }),
        })
        const result = await res.json()
        if (!result.success) throw new Error(result.error || 'Failed to create product')
        saved++
      } catch (e: any) {
        setRows(prev => prev.map(r => r.id === row.id ? { ...r, error: e.message } : r))
        toast.error(`Failed: "${row.name}" — ${e.message}`)
      }
    }

    if (saved > 0) {
      toast.success(`${saved} product${saved > 1 ? 's' : ''} added to the catalogue!`)
      setRows([emptyProduct()])
    }
    setSaving(false)
  }

  const filledCount = rows.filter(r => r.name.trim()).length

  return (
    <AdminLayout>
      {IS_JEWELLERY && (<>
        <datalist id="bulk-purity">{SHOP_PROFILE.puritySuggestions.map(x => <option key={x} value={x} />)}</datalist>
        <datalist id="bulk-sizes">{SHOP_PROFILE.optionSuggestions.map(x => <option key={x} value={x} />)}</datalist>
      </>)}
      <div className="max-w-6xl">
        <div className="page-header">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Bulk Add to Catalogue</h1>
            <p className="text-sm text-gray-500 mt-0.5">Add multiple {shopText.itemPlural} at once — each is published straight to the swipe catalogue</p>
          </div>
          <div className="page-header-actions">
            <button type="button" onClick={addRow} className="btn btn-secondary flex items-center gap-2">
              <Plus size={15} /> Add Row
            </button>
            <button type="button" onClick={saveAll} disabled={saving || filledCount === 0}
              className="btn btn-primary flex items-center gap-2">
              <Save size={15} />
              {saving ? 'Saving...' : `Add ${filledCount} to Catalogue`}
            </button>
          </div>
        </div>

        {/* Catalogue note */}
        <div className="card p-4 mb-6 flex items-start gap-3" style={{ background: '#FFFBEB', borderColor: '#FDE68A' }}>
          <Smartphone size={18} style={{ color: '#C9A84C' }} className="flex-shrink-0 mt-0.5" />
          <p className="text-sm text-gray-600">
            Every product created here is automatically marked <strong>Show in Catalogue</strong>. Pick one or more
            occasions per row so each {shopText.itemSingular} appears under the right occasion screen in the swipe catalogue.
          </p>
        </div>

        {/* Multi-image drop */}
        <div className="card p-5 mb-6" style={{ background: 'var(--cream)' }}>
          <h3 className="font-semibold text-gray-900 mb-1">Quick Start — Drop Multiple Images</h3>
          <p className="text-sm text-gray-500 mb-3">
            Select multiple images at once — each creates a row with the filename as the product name.
          </p>
          <label className="flex items-center justify-center gap-3 border-2 border-dashed rounded-xl p-5 cursor-pointer hover:border-red-300 transition-colors"
            style={{ borderColor: '#E5E7EB' }}>
            <Upload size={18} className="text-gray-400" />
            <span className="text-sm font-medium text-gray-600">Click to select multiple images</span>
            <input ref={multiRef} type="file" multiple accept="image/*" className="hidden"
              onChange={e => e.target.files && e.target.files.length > 0 && handleMultipleImages(e.target.files)} />
          </label>
        </div>

        <div className="space-y-4">
          {rows.map((row, idx) => (
            <div key={row.id} className="card p-5"
              style={{ borderColor: row.error ? '#FCA5A5' : undefined, borderWidth: row.error ? 1 : undefined }}>
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-gray-700">{shopText.itemSingular.charAt(0).toUpperCase() + shopText.itemSingular.slice(1)} #{idx + 1}</h3>
                {rows.length > 1 && (
                  <button type="button" onClick={() => removeRow(row.id)}
                    className="text-gray-400 hover:text-red-500">
                    <X size={18} />
                  </button>
                )}
              </div>

              {row.error && (
                <div className="flex items-center gap-2 text-red-600 text-sm mb-3 p-2 rounded bg-red-50">
                  <AlertCircle size={14} />
                  {row.error}
                </div>
              )}

              <div className="grid grid-cols-12 gap-4">
                {/* Image */}
                <div className="col-span-12 sm:col-span-2">
                  <label className="text-xs text-gray-600 font-medium mb-1 block">Image</label>
                  <label className="flex flex-col items-center justify-center border-2 border-dashed rounded-lg cursor-pointer h-32 overflow-hidden hover:border-red-300 relative"
                    style={{ borderColor: '#E5E7EB' }}>
                    {row.imagePreview ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={row.imagePreview} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <div className="flex flex-col items-center gap-1">
                        <ImageIcon size={20} className="text-gray-300" />
                        <span className="text-xs text-gray-400">Upload</span>
                      </div>
                    )}
                    {row.uploading && (
                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      </div>
                    )}
                    <input type="file" accept="image/*" className="hidden"
                      onChange={e => e.target.files?.[0] && handleSingleImage(row.id, e.target.files[0])} />
                  </label>
                  {row.imageUrl && <p className="text-xs text-green-600 mt-1 text-center">✅ Uploaded</p>}
                </div>

                {/* Fields */}
                <div className="col-span-12 sm:col-span-10 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="col-span-2">
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Product Name *</label>
                    <input className="input" value={row.name}
                      onChange={e => update(row.id, 'name', e.target.value)}
                      placeholder={shopText.examples.productName} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Category *</label>
                    <select className="input" value={row.categoryId}
                      onChange={e => update(row.id, 'categoryId', e.target.value)}>
                      <option value="">Select...</option>
                      {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  {IS_JEWELLERY ? (<>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Metal</label>
                    <select className="input" value={row.metal} onChange={e => update(row.id, 'metal', e.target.value)}>
                      <option value="">Select...</option>
                      {metals.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Purity</label>
                    <input className="input" list="bulk-purity" value={row.purity}
                      onChange={e => update(row.id, 'purity', e.target.value)} placeholder="22K" />
                  </div>
                  </>) : (<>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Fabric</label>
                    <select className="input" value={row.fabric}
                      onChange={e => update(row.id, 'fabric', e.target.value)}>
                      <option value="">Select...</option>
                      {fabrics.map(f => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Weave Type</label>
                    <input className="input" list={`weave-${row.id}`} value={row.weaveType}
                      onChange={e => update(row.id, 'weaveType', e.target.value)}
                      placeholder="e.g. Kanjivaram" />
                    <datalist id={`weave-${row.id}`}>
                      {weaveTypes.map(w => <option key={w} value={w} />)}
                    </datalist>
                  </div>
                  </>)}
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Original Price (₹) *</label>
                    <input className="input" type="number" min="0" value={row.originalPrice}
                      onChange={e => update(row.id, 'originalPrice', e.target.value)}
                      placeholder="18000" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Sale Price (₹)</label>
                    <input className="input" type="number" min="0" value={row.salePrice}
                      onChange={e => update(row.id, 'salePrice', e.target.value)}
                      placeholder="Optional" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Stock *</label>
                    <input className="input" type="number" min="0" value={row.stock}
                      onChange={e => update(row.id, 'stock', e.target.value)}
                      placeholder="10" />
                  </div>
                  {IS_JEWELLERY ? (<>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Net Weight (g)</label>
                    <input className="input" type="number" step="0.001" min="0" value={row.netWeight}
                      onChange={e => update(row.id, 'netWeight', e.target.value)} placeholder="Metal only" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Gross Weight (g)</label>
                    <input className="input" type="number" step="0.001" min="0" value={row.grossWeight}
                      onChange={e => update(row.id, 'grossWeight', e.target.value)} placeholder="With stones" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Size (optional)</label>
                    <input className="input" list="bulk-sizes" value={row.colour}
                      onChange={e => update(row.id, 'colour', e.target.value)} placeholder="e.g. 2.6 — leave empty if none" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">HUID</label>
                    <input className="input" value={row.huid} maxLength={6} style={{ textTransform: 'uppercase' }}
                      onChange={e => update(row.id, 'huid', e.target.value)} placeholder="6 characters" />
                  </div>
                  </>) : (<>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Origin Region</label>
                    <input className="input" value={row.originRegion}
                      onChange={e => update(row.id, 'originRegion', e.target.value)}
                      placeholder="Kanjivaram, TN" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Colour Name</label>
                    <input className="input" value={row.colour}
                      onChange={e => update(row.id, 'colour', e.target.value)}
                      placeholder="Maroon" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Colour Swatch</label>
                    <div className="flex gap-2">
                      <input type="color" value={row.colourHex}
                        onChange={e => update(row.id, 'colourHex', e.target.value)}
                        className="w-10 h-10 border rounded cursor-pointer p-0.5"
                        style={{ borderColor: '#E5E7EB' }} />
                      <input className="input flex-1 font-mono text-xs" value={row.colourHex}
                        onChange={e => update(row.id, 'colourHex', e.target.value)}
                        placeholder="#8B1A2B" />
                    </div>
                  </div>
                  </>)}
                  <div className="col-span-2">
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Description</label>
                    <textarea className="input" rows={2} style={{ resize: 'none' }}
                      value={row.description}
                      onChange={e => update(row.id, 'description', e.target.value)}
                      placeholder="Brief product description..." />
                  </div>
                  <div className="col-span-2">
                    <label className="text-xs text-gray-600 font-medium mb-1 block">Occasions <span className="text-gray-400">(for catalogue screens)</span></label>
                    <div className="flex flex-wrap gap-1">
                      {OCCASIONS.map(o => (
                        <button key={o} type="button" onClick={() => toggleOccasion(row.id, o)}
                          className="px-2 py-0.5 text-xs border rounded transition-all"
                          style={{
                            borderColor: row.occasions.includes(o) ? 'var(--crimson)' : '#E5E7EB',
                            background: row.occasions.includes(o) ? 'var(--crimson)' : 'white',
                            color: row.occasions.includes(o) ? 'white' : '#374151',
                          }}>
                          {o}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="col-span-2 flex items-center gap-4">
                    <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-600">
                      <input type="checkbox" checked={row.isFeatured}
                        onChange={e => update(row.id, 'isFeatured', e.target.checked)}
                        style={{ accentColor: 'var(--crimson)' }} />
                      Featured
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-600">
                      <input type="checkbox" checked={row.isBestseller}
                        onChange={e => update(row.id, 'isBestseller', e.target.checked)}
                        style={{ accentColor: 'var(--crimson)' }} />
                      Bestseller
                    </label>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex gap-3 mt-6">
          <button type="button" onClick={addRow} className="btn btn-secondary flex items-center gap-2">
            <Plus size={15} /> Add Another
          </button>
          <button type="button" onClick={saveAll}
            disabled={saving || filledCount === 0}
            className="btn btn-primary flex items-center gap-2 flex-1 justify-center">
            <Save size={15} />
            {saving ? 'Adding to Catalogue...' : `Add ${filledCount} ${filledCount !== 1 ? shopText.itemPlural : shopText.itemSingular} to Catalogue`}
          </button>
        </div>
      </div>
    </AdminLayout>
  )
}
