'use client'
import { useEffect, useState, useRef } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { Plus, Edit, Trash2, Upload, X, GripVertical } from 'lucide-react'
import toast from 'react-hot-toast'
import { adminWrite } from '@/lib/admin-write'
import Image from 'next/image'
import { useConfirm } from '@/components/ui/ConfirmModal'
import { useShopText } from '@/lib/use-shop-text'

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

interface CatForm {
  name: string; slug: string; description: string; isActive: boolean; imageUrl: string
}
const BLANK: CatForm = { name: '', slug: '', description: '', isActive: true, imageUrl: '' }

// Defined OUTSIDE component to prevent focus loss on every keystroke
interface FormProps {
  form: CatForm; editId: string | null; uploading: boolean
  fileRef: React.RefObject<HTMLInputElement>
  setForm: (fn: (p: CatForm) => CatForm) => void
  onSave: () => void; onReset: () => void; onUpload: (f: File) => void
  saving: boolean
}
const CategoryForm = ({ form, editId, uploading, fileRef, setForm, onSave, onReset, onUpload, saving }: FormProps) => {
  const shopText = useShopText()
  return (
  <div className="card p-5 mb-5 border-2" style={{ borderColor: 'var(--crimson)' }}>
    <h3 className="font-semibold text-gray-900 mb-4">{editId ? 'Edit Category' : 'New Category'}</h3>
    <div className="form-grid-2">
      <div>
        <label className="text-xs text-gray-600 mb-1 block font-medium">Name *</label>
        <input className="input" value={form.name} autoFocus
          onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
          placeholder={shopText.examples.categoryName} />
      </div>
      <div>
        <label className="text-xs text-gray-600 mb-1 block font-medium">Slug</label>
        <input className="input font-mono" value={form.slug || slugify(form.name)}
          onChange={e => setForm(p => ({ ...p, slug: e.target.value }))}
          placeholder="auto-generated" />
        <p className="text-xs text-gray-400 mt-1">URL: /shop/{form.slug || slugify(form.name) || '...'}</p>
      </div>
      <div className="col-span-2">
        <label className="text-xs text-gray-600 mb-1 block font-medium">Description</label>
        <input className="input" value={form.description}
          onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
          placeholder="Short description (optional)" />
      </div>
      <div className="col-span-2">
        <label className="text-xs text-gray-600 mb-2 block font-medium">Category Image (3:4 portrait recommended)</label>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
          onChange={e => e.target.files?.[0] && onUpload(e.target.files[0])} />
        {form.imageUrl ? (
          <div className="flex items-start gap-4">
            <div className="relative w-24 h-32 rounded overflow-hidden border border-gray-200 flex-shrink-0">
              <Image src={form.imageUrl} alt="Category" fill className="object-cover" />
            </div>
            <div className="flex flex-col gap-2 mt-1">
              <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
                className="btn btn-secondary text-xs flex items-center gap-1">
                <Upload size={12} /> {uploading ? 'Uploading...' : 'Change Image'}
              </button>
              <button type="button" onClick={() => setForm(p => ({ ...p, imageUrl: '' }))} disabled={saving || uploading}
                className="btn text-xs flex items-center gap-1 text-red-500 hover:bg-red-50 border border-red-200">
                <X size={12} /> Remove
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
            className="w-full h-24 border-2 border-dashed border-gray-200 rounded-lg flex flex-col items-center justify-center gap-2 hover:border-gray-400 transition-colors">
            {uploading
              ? <div className="w-6 h-6 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
              : <><Upload size={20} className="text-gray-400" /><p className="text-xs text-gray-400">Click to upload</p><p className="text-xs text-gray-300">JPEG, PNG, WebP · Max 5MB</p></>}
          </button>
        )}
      </div>
      <label className="flex items-center gap-2 cursor-pointer text-sm col-span-2">
        <input type="checkbox" checked={form.isActive}
          onChange={e => setForm(p => ({ ...p, isActive: e.target.checked }))}
          className="w-4 h-4" style={{ accentColor: 'var(--crimson)' }} />
        Active (visible in storefront navigation)
      </label>
    </div>
    <div className="flex gap-3 mt-4">
      <button type="button" onClick={onSave} disabled={saving || !form.name.trim()}
        className="btn btn-primary flex items-center gap-2">
        {saving && <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />}
        {saving ? 'Saving...' : editId ? 'Update Category' : 'Create Category'}
      </button>
      <button type="button" onClick={onReset} className="btn btn-secondary">Cancel</button>
    </div>
  </div>
)
}

export default function CategoriesPage() {
  const [categories, setCategories] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [editId, setEditId] = useState<string | null>(null)
  const [showNew, setShowNew] = useState(false)
  const [form, setForm] = useState<CatForm>({ ...BLANK })
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const { confirm, ConfirmModal } = useConfirm()

  useEffect(() => {
    supabase.from('categories').select('*').order('display_order')
      .then(({ data, error }) => {
        if (error) toast.error('Failed to load categories: ' + error.message)
        setCategories(data || [])
        setLoading(false)
      })
  }, [])

  const uploadImage = async (file: File) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
    if (!allowed.includes(file.type)) { toast.error('Use JPEG, PNG or WebP only'); return }
    if (file.size > 5 * 1024 * 1024) { toast.error('Image must be under 5MB'); return }
    setUploading(true)
    try {
      const { data: cfg } = await supabase.from('site_config').select('value').eq('key', 'cloudinary_cloud_name').maybeSingle()
      if (!cfg?.value) { toast.error('Set Cloudinary Cloud Name in Config first'); setUploading(false); return }
      const fd = new FormData()
      fd.append('file', file)
      fd.append('upload_preset', 'skss_products')   // use skss_products not skss_banners
      fd.append('folder', 'skss/categories')
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.value}/image/upload`, { method: 'POST', body: fd })
      const data = await res.json()
      if (data.secure_url) { setForm(p => ({ ...p, imageUrl: data.secure_url })); toast.success('Image uploaded!') }
      else toast.error(data.error?.message || 'Upload failed')
    } catch { toast.error('Upload error') }
    setUploading(false)
  }

  const save = async () => {
    if (!form.name.trim()) { toast.error('Category name is required'); return }
    const slug = (form.slug || slugify(form.name)).trim()
    if (!slug) { toast.error('Could not generate a valid slug'); return }

    // Check slug uniqueness (skip current category when editing)
    const { data: existing } = await supabase.from('categories')
      .select('id').eq('slug', slug).maybeSingle()
    if (existing && existing.id !== editId) {
      toast.error(`Slug "${slug}" is already used by another category`); return
    }

    setSaving(true)
    try {
      if (editId) {
        const { ok, data, error } = await adminWrite('categories', 'update', { name: form.name.trim(), slug, description: form.description, is_active: form.isActive, image_url: form.imageUrl || null }, { id: editId })
        if (!ok) throw new Error(error)
        setCategories(prev => prev.map(cat => cat.id === editId ? (data?.[0] || { ...cat, ...{ name: form.name.trim(), slug, description: form.description, is_active: form.isActive, image_url: form.imageUrl || null } }) : cat))
        toast.success('Category updated')
      } else {
        const maxOrder = categories.length > 0 ? Math.max(...categories.map(c => c.display_order || 0)) : 0
        const { ok, data, error } = await adminWrite('categories', 'insert', { name: form.name.trim(), slug, description: form.description, is_active: form.isActive, image_url: form.imageUrl || null, display_order: maxOrder + 1 })
        if (!ok) throw new Error(error)
        setCategories(prev => [...prev, data?.[0] || { name: form.name.trim(), slug, description: form.description, is_active: form.isActive, image_url: form.imageUrl || null, display_order: maxOrder + 1 }])
        toast.success('Category created!')
      }
      reset()
    } catch (e: any) { toast.error('Save failed: ' + e.message) }
    setSaving(false)
  }

  const reset = () => { setEditId(null); setShowNew(false); setForm({ ...BLANK }) }

  const startEdit = (c: any) => {
    setEditId(c.id)
    setShowNew(false)
    setForm({ name: c.name, slug: c.slug, description: c.description || '', isActive: c.is_active, imageUrl: c.image_url || '' })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const del = async (id: string, name: string) => {
    const ok = await confirm({
      title: 'Delete Category',
      message: `Delete "${name}"? Products in this category will become uncategorised.`,
      confirmLabel: 'Delete', danger: true,
    })
    if (!ok) return
    setDeleting(id)
    const { ok: delOk, error: delErr } = await adminWrite('categories', 'delete', undefined, { id })
    if (!delOk) { toast.error('Delete failed: ' + delErr); setDeleting(null); return }
    setCategories(prev => prev.filter(c => c.id !== id))
    setDeleting(null)
    toast.success('Category deleted')
  }

  return (
    <AdminLayout>
      <div className="max-w-3xl">
        <div className="page-header">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Categories</h1>
            <p className="text-sm text-gray-500">Manage categories — appear in storefront navigation</p>
          </div>
          <button type="button"
            onClick={() => { setShowNew(true); setEditId(null); setForm({ ...BLANK }) }}
            className="btn btn-primary flex items-center gap-2">
            <Plus size={15} /> New Category
          </button>
        </div>

        {(showNew || editId) && (
          <CategoryForm form={form} editId={editId} uploading={uploading} saving={saving}
            fileRef={fileRef} setForm={setForm} onSave={save} onReset={reset} onUpload={uploadImage} />
        )}

        <div className="card divide-y divide-gray-100">
          {loading ? (
            [1,2,3].map(i => (
              <div key={i} className="flex items-center gap-4 px-5 py-4 animate-pulse">
                <div className="skeleton w-10 h-14 rounded flex-shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-4 w-32 rounded" />
                  <div className="skeleton h-3 w-24 rounded" />
                </div>
              </div>
            ))
          ) : categories.length === 0 ? (
            <p className="text-center py-8 text-sm text-gray-400">No categories yet</p>
          ) : categories.map(c => (
            <div key={c.id} className="flex items-center gap-4 px-5 py-4 hover:bg-gray-50">
              <GripVertical size={14} className="text-gray-300 flex-shrink-0" />
              {c.image_url ? (
                <div className="w-10 h-14 relative rounded overflow-hidden flex-shrink-0 border border-gray-100">
                  <Image src={c.image_url} alt={c.name} fill className="object-cover" />
                </div>
              ) : (
                <div className="w-10 h-14 rounded flex-shrink-0 border border-dashed border-gray-200 flex items-center justify-center text-gray-300 text-xs">
                  No img
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-medium text-gray-900">{c.name}</p>
                  {!c.is_active && <span className="badge bg-gray-100 text-gray-500">Hidden</span>}
                </div>
                <p className="text-xs text-gray-400 truncate">
                  /shop/{c.slug}{c.description ? ` · ${c.description}` : ''}
                </p>
              </div>
              <div className="flex gap-1 flex-shrink-0">
                <button type="button" onClick={() => startEdit(c)}
                  className="p-1.5 hover:bg-gray-100 rounded" title="Edit">
                  <Edit size={14} style={{ color: 'var(--crimson)' }} />
                </button>
                <button type="button" onClick={() => del(c.id, c.name)}
                  disabled={deleting === c.id}
                  className="p-1.5 hover:bg-red-50 rounded disabled:opacity-40" title="Delete">
                  <Trash2 size={14} className="text-red-400" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      {ConfirmModal}
    </AdminLayout>
  )
}
