'use client'
// QA FIXES: PROD-005 (neg price), PROD-006 (sale>orig), PROD-008 (neg stock), PROD-027/028 (img validation)
import { useEffect, useState, useRef } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import { Plus, Trash2, Upload, X, Star } from 'lucide-react'
import Image from 'next/image'
import toast from 'react-hot-toast'
import { adminWrite } from '@/lib/admin-write'
import { SHOP_PROFILE, SHOP_TYPE, materialList } from '@/lib/shop-text'
import JewelleryFields, { EMPTY_JEWELLERY, jewelleryFromRow, jewelleryToRow, checkJewellery, type JewelleryValues } from '@/components/products/JewelleryFields'

const IS_JEWELLERY = SHOP_TYPE === 'jewellery'
const SIZES = SHOP_PROFILE.optionKind === 'size'

// Outside component — prevents focus loss on every keystroke
const F = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><label className="text-xs text-gray-600 mb-1 block">{label}</label>{children}</div>
)

// Converts product name to URL-safe slug
const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

export default function EditProductPage({ params }: { params: { id: string } }) {
  const router = useRouter()
  const [form, setForm] = useState<any>(null)
  const [variants, setVariants] = useState<any[]>([])
  const [images, setImages] = useState<any[]>([])
  const [videoUrl, setVideoUrl] = useState<string>('')
  const [jewel, setJewel] = useState<JewelleryValues>(EMPTY_JEWELLERY)
  const [metals, setMetals] = useState<string[]>(IS_JEWELLERY ? SHOP_PROFILE.materialDefaults : [])
  const [fabrics, setFabrics] = useState<string[]>(['Silk','Cotton','Georgette','Chiffon','Linen','Organza','Net','Crepe','Tussar','Chanderi','Satin','Velvet','Khadi','Viscose'])
  const [weaveTypes, setWeaveTypes] = useState<string[]>(['Kanjivaram','Banarasi','Chanderi','Tant','Patola','Sambalpuri','Ikkat','Jamdani','Phulkari','Gadwal','Paithani','Maheshwari','Bhagalpuri','Pochampally','Kasavu','Narayanpet','Handloom','Powerloom'])
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadingVideo, setUploadingVideo] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const load = async () => {
      const { data: p } = await supabase.from('products').select('*').eq('id', params.id).single()
      const { data: v } = await supabase.from('product_variants').select('*').eq('product_id', params.id)
      const { data: imgs } = await supabase.from('product_images').select('*').eq('product_id', params.id).order('order_index')
      setForm(p)
      if (IS_JEWELLERY) setJewel(jewelleryFromRow(p))
      setVariants(v || [])
      setImages(imgs || [])
      setVideoUrl(p?.video_url || '')
    }
    load()
  }, [params.id])

  // Separate useEffect for fabrics — runs independently so product load errors don't block it
  useEffect(() => {
    if (IS_JEWELLERY) {
      supabase.from('site_config').select('value').eq('key', SHOP_PROFILE.materialConfigKey).maybeSingle()
        .then(({ data }) => setMetals(materialList(data?.value)))
      return
    }
    const loadFabrics = async () => {
      try {
        const { data, error } = await supabase
          .from('site_config')
          .select('value')
          .eq('key', 'fabric_types')
          .maybeSingle()
        if (!error && data?.value) {
          const parsed = JSON.parse(data.value)
          if (Array.isArray(parsed) && parsed.length > 0) setFabrics(parsed)
        }
      } catch {}
      // Load existing weave types for autocomplete
      try {
        const { data: weavesData } = await supabase.from('products').select('weave_type').not('weave_type', 'is', null)
        if (weavesData) {
          const base = ['Kanjivaram','Banarasi','Chanderi','Tant','Patola','Sambalpuri','Ikkat','Jamdani','Phulkari','Gadwal','Paithani','Maheshwari','Bhagalpuri','Pochampally','Kasavu','Narayanpet','Handloom','Powerloom']
          const unique = [...new Set([...base, ...weavesData.map((r: any) => r.weave_type).filter(Boolean)])]
          setWeaveTypes(unique as string[])
        }
      } catch {}
    }
    loadFabrics()
  }, [])

  const uploadVideo = async (file: File) => {
    if (file.size > 50 * 1024 * 1024) { toast.error('Video must be under 50MB'); return }
    setUploadingVideo(true)
    try {
      const { data: cfg } = await supabase.from('site_config').select('value').eq('key', 'cloudinary_cloud_name').maybeSingle()
      if (!cfg?.value) { toast.error('Set Cloudinary Cloud Name in Config first'); setUploadingVideo(false); return }
      const fd = new FormData()
      fd.append('file', file)
      fd.append('upload_preset', 'skss_products')
      fd.append('folder', 'skss/videos')
      fd.append('resource_type', 'video')
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.value}/video/upload`, { method: 'POST', body: fd })
      const data = await res.json()
      if (data.secure_url) { setVideoUrl(data.secure_url); toast.success('Video uploaded!') }
      else toast.error('Video upload failed')
    } catch { toast.error('Upload error') }
    setUploadingVideo(false)
  }

  const ALLOWED_IMAGE_TYPES = ['image/jpeg','image/jpg','image/png','image/webp']
  const uploadImage = async (file: File) => {
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) { toast.error('Unsupported format. Use JPEG, PNG, or WebP.'); return }
    if (file.size > 5 * 1024 * 1024) { toast.error('File too large. Maximum size is 5MB.'); return }
    setUploading(true)
    try {
      const { data: cfg } = await supabase.from('site_config').select('value').eq('key', 'cloudinary_cloud_name').maybeSingle()
      if (!cfg?.value) { toast.error('Set Cloudinary Cloud Name in Config first'); setUploading(false); return }
      const fd = new FormData()
      fd.append('file', file)
      fd.append('upload_preset', 'skss_products')
      fd.append('folder', 'skss/products')
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.value}/image/upload`, { method: 'POST', body: fd })
      const data = await res.json()
      if (data.secure_url) {
        const isPrimary = images.length === 0
        const { data: imgArr } = await adminWrite('product_images', 'insert', {
          product_id: params.id, url: data.secure_url, public_id: data.public_id,
          is_primary: isPrimary, order_index: images.length, alt_text: form?.name || '',
        })
        if (imgArr?.[0]) setImages(prev => [...prev, imgArr[0]])
        toast.success('Image uploaded!')
      } else toast.error('Upload failed')
    } catch { toast.error('Upload error') }
    setUploading(false)
  }

  const setPrimary = async (imgId: string) => {
    // Fix — run both updates in parallel and check for errors
    const [r1, r2] = await Promise.all([
      adminWrite('product_images', 'update', { is_primary: false }, { product_id: params.id }),
      adminWrite('product_images', 'update', { is_primary: true }, { id: imgId }),
    ])
    if (r1.error || r2.error) {
      toast.error('Failed to update primary image')
      return
    }
    setImages(prev => prev.map(i => ({ ...i, is_primary: i.id === imgId })))
    toast.success('Primary image updated')
  }

  const deleteImage = async (imgId: string) => {
    await adminWrite('product_images', 'delete', undefined, { id: imgId })
    const remaining = images.filter(i => i.id !== imgId)
    setImages(remaining)
    if (remaining.length > 0) {
      const wasPrimary = images.find(i => i.id === imgId)?.is_primary
      if (wasPrimary) {
        await adminWrite('product_images', 'update', { is_primary: true }, { id: remaining[0].id })
        setImages(remaining.map((i, idx) => ({ ...i, is_primary: idx === 0 })))
      }
    }
    toast.success('Image deleted')
  }

  const save = async () => {
    if (!form) return
    const origPrice = Number(form.original_price)
    if (origPrice <= 0) { toast.error('Original price must be greater than ₹0'); return }
    const salePrice = form.sale_price ? Number(form.sale_price) : null
    if (salePrice !== null && salePrice >= origPrice) { toast.error('Sale price must be less than original price'); return }
    if (IS_JEWELLERY) { const msg = checkJewellery(jewel); if (msg) { toast.error(msg); return } }
    const hasNegStock = variants.some((v: any) => Number(v.stock) < 0)
    if (hasNegStock) { toast.error('Stock cannot be negative'); return }
    setSaving(true)

    // Fix — also update slug when name changes so storefront shows correct name
    const newSlug = slugify(form.name)

    // Check slug uniqueness (exclude the current product)
    if (newSlug !== form.slug) {
      const { data: slugExists } = await supabase.from('products')
        .select('id').eq('slug', newSlug).neq('id', params.id).maybeSingle()
      if (slugExists) {
        toast.error(`Slug "${newSlug}" is already used by another product.`)
        setSaving(false)
        return
      }
    }

    const { ok: saveOk, error: saveErr } = await adminWrite('products', 'update', {
      name: form.name,
      slug: newSlug,
      description: form.description,
      fabric: form.fabric,
      weave_type: form.weave_type,
      origin_region: form.origin_region,
      original_price: Number(form.original_price),
      sale_price: form.sale_price ? Number(form.sale_price) : null,
      gst_rate: form.gst_rate,
      is_active: form.is_active,
      is_featured: form.is_featured,
      is_bestseller: form.is_bestseller,
      blouse_included: form.blouse_included,
      show_in_catalogue: form.show_in_catalogue ?? true,
      care_instructions: form.care_instructions,
      video_url: videoUrl || null,
      updated_at: new Date().toISOString(),
      ...(IS_JEWELLERY ? jewelleryToRow(jewel) : {}),
    }, { id: params.id })

    if (!saveOk) {
      toast.error('Save failed: ' + saveErr)
      setSaving(false)
      return
    }

    // Update slug in form state so further saves use new slug
    setForm((p: any) => ({ ...p, slug: newSlug }))

    for (const v of variants) {
      if (v.id) {
        await adminWrite('product_variants', 'update',
          { colour: v.colour, colour_hex: v.colour_hex, stock: Number(v.stock), image_url: v.image_url || null },
          { id: v.id }
        )
      } else if (!v.id) {
        await adminWrite('product_variants', 'insert',
          { product_id: params.id, colour: v.colour, colour_hex: v.colour_hex, stock: Number(v.stock), image_url: v.image_url || null }
        )
      }
    }

    toast.success('Product updated! Name and slug updated.')
    setSaving(false)
  }

  if (!form) return (
    <AdminLayout>
      <div className="text-center py-20 text-sm text-gray-400">Loading...</div>
    </AdminLayout>
  )

  return (
    <AdminLayout>
      <div className="max-w-3xl">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Edit Product</h1>
            {form.slug && (
              <p className="text-xs text-gray-400 mt-0.5">
                Slug: <span className="font-mono">{form.slug}</span>
                {slugify(form.name) !== form.slug && (
                  <span className="ml-2 text-orange-500">→ will update to: {slugify(form.name)}</span>
                )}
              </p>
            )}
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={() => router.back()} className="btn btn-secondary">Cancel</button>
            <button type="button" onClick={save} disabled={saving} className="btn btn-primary">
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>

        {/* Basic Info */}
        <div className="card p-5 space-y-4 mb-5">
          <h2 className="font-semibold text-gray-900">Basic Information</h2>
          <div className="grid grid-cols-2 gap-4">
            <F label="Product Name">
              <input className="input" value={form.name || ''} onChange={e => setForm((p: any) => ({ ...p, name: e.target.value }))} placeholder="Product name" />
            </F>
            {IS_JEWELLERY ? (
              <JewelleryFields value={jewel} onChange={setJewel} metals={metals} idPrefix="edit" />
            ) : (<>
            <F label="Fabric">
              <select className="input" value={form.fabric || ''} onChange={e => setForm((p: any) => ({ ...p, fabric: e.target.value }))}>
                <option value="">Select fabric...</option>
                {fabrics.map(f => <option key={f} value={f}>{f}</option>)}
              </select>
            </F>
            <F label="Weave Type">
              <input className="input" list="weave-list-edit" value={form.weave_type || ''}
                onChange={e => setForm((p: any) => ({ ...p, weave_type: e.target.value }))}
                placeholder="Type or select..." />
              <datalist id="weave-list-edit">
                {weaveTypes.map(w => <option key={w} value={w} />)}
              </datalist>
            </F>
            <F label="Origin / Region">
              <input className="input" value={form.origin_region || ''} onChange={e => setForm((p: any) => ({ ...p, origin_region: e.target.value }))} />
            </F>
            </>)}
            <F label="Original Price (₹)">
              <input className="input" type="number" value={form.original_price || ''} onChange={e => setForm((p: any) => ({ ...p, original_price: e.target.value }))} />
            </F>
            <F label="Sale Price (₹)">
              <input className="input" type="number" value={form.sale_price || ''} onChange={e => setForm((p: any) => ({ ...p, sale_price: e.target.value }))} placeholder="Leave empty for no sale" />
            </F>
            <F label="GST Rate (%)">
              <select className="input" value={String(form.gst_rate ?? SHOP_PROFILE.defaultGstRate)} onChange={e => setForm((p: any) => ({ ...p, gst_rate: Number(e.target.value) }))}>
                {[...new Set([...SHOP_PROFILE.gstRates, Number(form.gst_rate ?? SHOP_PROFILE.defaultGstRate)])].sort((a, b) => a - b).map(r => <option key={r} value={String(r)}>{r}%</option>)}
              </select>
            </F>
            <div className="col-span-2">
              <F label="Description">
                <textarea className="input" style={{ height: 100, resize: 'none' }} value={form.description || ''} onChange={e => setForm((p: any) => ({ ...p, description: e.target.value }))} />
              </F>
            </div>
            <F label="Care Instructions">
              <input className="input" value={form.care_instructions || ''} onChange={e => setForm((p: any) => ({ ...p, care_instructions: e.target.value }))} />
            </F>
            <div className="flex flex-wrap gap-4 col-span-2 pt-2">
              {[['is_active','Published'],['is_featured','Featured'],['is_bestseller','Bestseller'],...(IS_JEWELLERY ? [] : [['blouse_included','Blouse Included']]),['show_in_catalogue',`Swipe Catalogue ${SHOP_PROFILE.itemEmoji}`]].map(([k, l]) => (
                <label key={k} className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={!!form[k]} onChange={e => setForm((p: any) => ({ ...p, [k]: e.target.checked }))} className="w-4 h-4" style={{ accentColor: 'var(--crimson)' }} />
                  {l}
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Image Management */}
        <div className="card p-5 mb-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-900">Product Images</h2>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
              className="btn btn-secondary text-xs flex items-center gap-1">
              <Upload size={12} /> {uploading ? 'Uploading...' : 'Add Image'}
            </button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden"
            onChange={e => e.target.files?.[0] && uploadImage(e.target.files[0])} />
          {images.length === 0 ? (
            <button type="button" onClick={() => fileRef.current?.click()}
              className="w-full h-28 border-2 border-dashed border-gray-200 rounded-lg flex flex-col items-center justify-center gap-2 hover:border-red-300 transition-colors">
              <Upload size={20} className="text-gray-400" />
              <p className="text-xs text-gray-400">Click to upload product images</p>
            </button>
          ) : (
            <div className="grid grid-cols-4 gap-3">
              {images.map(img => (
                <div key={img.id} className="relative group">
                  <div className="relative aspect-square border-2 rounded-lg overflow-hidden"
                    style={{ borderColor: img.is_primary ? 'var(--crimson)' : '#E5E7EB' }}>
                    <Image src={img.url} alt={img.alt_text || 'Product'} fill className="object-cover" />
                    {img.is_primary && (
                      <div className="absolute top-0 left-0 right-0 text-center py-0.5 text-white font-medium"
                        style={{ background: 'var(--crimson)', fontSize: 9 }}>
                        ★ Primary
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2">
                      {!img.is_primary && (
                        <button type="button" onClick={() => setPrimary(img.id)}
                          className="flex items-center gap-1 bg-white text-gray-800 rounded px-2 py-1 text-xs font-medium">
                          <Star size={10} /> Set Primary
                        </button>
                      )}
                      <button type="button" onClick={() => deleteImage(img.id)}
                        className="flex items-center gap-1 bg-red-500 text-white rounded px-2 py-1 text-xs font-medium">
                        <X size={10} /> Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
                className="aspect-square border-2 border-dashed border-gray-200 rounded-lg flex flex-col items-center justify-center gap-1 hover:border-red-300 transition-colors">
                <Plus size={18} className="text-gray-400" />
                <span className="text-xs text-gray-400">Add</span>
              </button>
            </div>
          )}
          <p className="text-xs text-gray-400 mt-3">Hover over an image to set as primary or delete. Primary image shows first in the storefront.</p>
        </div>

        {/* Video */}
        <div className="card p-5 mb-5">
          <h2 className="font-semibold text-gray-900 mb-1">Product Video <span className="text-xs font-normal text-gray-400 ml-1">(Optional)</span></h2>
          <p className="text-xs text-gray-400 mb-4">Short saree drape video (15-60 sec). MP4 format, max 50MB.</p>
          <input ref={videoRef} type="file" accept="video/mp4,video/*" className="hidden"
            onChange={e => e.target.files?.[0] && uploadVideo(e.target.files[0])} />
          {videoUrl ? (
            <div className="space-y-3">
              <video src={videoUrl} controls className="w-full rounded-lg" style={{ maxHeight: 200 }} preload="metadata" />
              <div className="flex gap-2">
                <button type="button" onClick={() => videoRef.current?.click()} disabled={uploadingVideo}
                  className="btn btn-secondary text-xs flex items-center gap-1">
                  <Upload size={12} /> {uploadingVideo ? 'Uploading...' : 'Replace Video'}
                </button>
                <button type="button" onClick={() => setVideoUrl('')}
                  className="btn text-xs flex items-center gap-1 text-red-500 hover:bg-red-50 border border-red-200">
                  <X size={12} /> Remove Video
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => videoRef.current?.click()} disabled={uploadingVideo}
              className="w-full h-24 border-2 border-dashed border-gray-200 rounded-lg flex flex-col items-center justify-center gap-2 hover:border-red-300 transition-colors">
              {uploadingVideo
                ? <div className="w-6 h-6 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
                : <><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#9CA3AF" strokeWidth="2"><polygon points="5 3 19 12 5 21 5 3"/></svg><p className="text-xs text-gray-400">Click to upload product video (MP4)</p></>
              }
            </button>
          )}
        </div>

        {/* Variants */}
        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-900">{SIZES ? 'Sizes & Stock' : 'Variants & Stock'}</h2>
            <button type="button"
              onClick={() => setVariants(prev => [...prev, { colour: '', colour_hex: '#8B1A2B', stock: 0, image_url: '' }])}
              className="btn btn-secondary text-xs">
              <Plus size={12} /> Add
            </button>
          </div>
          <p className="text-xs text-gray-400 mb-3">{SIZES
            ? 'One row per size, with its stock. A piece with no sizes has a single row called "Single Piece".'
            : 'Upload a photo for each colour — customers see these thumbnails to pick their colour.'}</p>
          {SIZES && <datalist id="size-list-edit">{SHOP_PROFILE.optionSuggestions.map(s => <option key={s} value={s} />)}</datalist>}
          <div className="space-y-3">
            {variants.map((v, i) => (
              <div key={i} className="border rounded-lg p-3" style={{ borderColor: '#E5E7EB' }}>
                <div className="flex gap-3 items-end flex-wrap">
                  {/* Variant image (colours only) */}
                  {!SIZES && (
                  <div className="flex-shrink-0">
                    <label className="text-xs text-gray-500 mb-1 block">Photo</label>
                    {v.image_url ? (
                      <div className="relative w-14 h-16 border rounded overflow-hidden" style={{ borderColor: 'var(--crimson)' }}>
                        <img src={v.image_url} alt={v.colour} className="w-full h-full object-cover" />
                        <button type="button"
                          onClick={() => setVariants(prev => prev.map((x, j) => j === i ? { ...x, image_url: '' } : x))}
                          className="absolute top-0 right-0 bg-black/60 rounded-bl p-0.5">
                          <X size={10} className="text-white" />
                        </button>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center w-14 h-16 border-2 border-dashed rounded cursor-pointer hover:border-red-300 transition-colors"
                        style={{ borderColor: '#E5E7EB' }}>
                        <Upload size={12} className="text-gray-400 mb-0.5" />
                        <span className="text-xs text-gray-400" style={{ fontSize: 9 }}>Upload</span>
                        <input type="file" className="hidden" accept="image/*"
                          onChange={async e => {
                            const file = e.target.files?.[0]
                            if (!file) return
                            const { data: cfg } = await supabase.from('site_config').select('value').eq('key', 'cloudinary_cloud_name').maybeSingle()
                            if (!cfg?.value) return
                            const fd = new FormData()
                            fd.append('file', file); fd.append('upload_preset', 'skss_products'); fd.append('folder', 'skss/variants')
                            const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.value}/image/upload`, { method: 'POST', body: fd })
                            const data = await res.json()
                            if (data.secure_url) setVariants(prev => prev.map((x, j) => j === i ? { ...x, image_url: data.secure_url } : x))
                          }} />
                      </label>
                    )}
                  </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <label className="text-xs text-gray-500 mb-1 block">{SIZES ? 'Size' : 'Colour Name'}</label>
                    <input className="input" placeholder={SIZES ? 'e.g. 2.6 or 12' : 'e.g. Royal Red'} list={SIZES ? 'size-list-edit' : undefined} value={v.colour}
                      onChange={e => setVariants(prev => prev.map((x, j) => j === i ? { ...x, colour: e.target.value } : x))} />
                  </div>
                  {!SIZES && (
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">Swatch</label>
                    <input type="color" value={v.colour_hex}
                      onChange={e => setVariants(prev => prev.map((x, j) => j === i ? { ...x, colour_hex: e.target.value } : x))}
                      className="w-10 h-10 border rounded cursor-pointer" style={{ padding: 2 }} />
                  </div>
                  )}
                  <div className="w-28">
                    <label className="text-xs text-gray-500 mb-1 block">Stock</label>
                    <input type="number" min="0" className="input" value={v.stock}
                      onChange={e => setVariants(prev => prev.map((x, j) => j === i ? { ...x, stock: Math.max(0, Number(e.target.value)) } : x))} />
                  </div>
                  <button type="button" onClick={() => setVariants(prev => prev.filter((_, j) => j !== i))}
                    className="p-2 text-red-400 hover:text-red-600">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AdminLayout>
  )
}
