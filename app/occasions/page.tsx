'use client'
import { useEffect, useState } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { adminWrite } from '@/lib/admin-write'
import { Plus, Trash2, Edit2, Check, X, Upload, GripVertical } from 'lucide-react'
import toast from 'react-hot-toast'
import { useConfirm } from '@/components/ui/ConfirmModal'
import { SHOP_PROFILE } from '@/lib/shop-text'

interface Occasion {
  id: string
  name: string
  slug: string
  image_url: string
  display_order: number
  is_active: boolean
}

function toSlug(s: string) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') }

export default function OccasionsPage() {
  const [occasions, setOccasions] = useState<Occasion[]>([])
  const [loading, setLoading] = useState(true)
  const [cloudName, setCloudName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState({ name: '', slug: '', image_url: '', is_active: true })
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const { confirm, ConfirmModal } = useConfirm()

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    const [{ data: occ, error: occErr }, { data: cfg }] = await Promise.all([
      supabase.from('occasions').select('*').order('display_order'),
      supabase.from('site_config').select('value').eq('key', 'cloudinary_cloud_name').maybeSingle(),
    ])
    if (occErr) toast.error('Failed to load occasions: ' + occErr.message)
    setOccasions(occ || [])
    if ((cfg as any)?.value) setCloudName((cfg as any).value)
    setLoading(false)
  }

  async function uploadImage(file: File): Promise<string | null> {
    if (!cloudName) { toast.error('Cloudinary not configured'); return null }
    setUploading(true)
    const fd = new FormData()
    fd.append('file', file)
    fd.append('upload_preset', 'skss_banners')
    try {
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: 'POST', body: fd })
      const data = await res.json()
      return data.secure_url || null
    } catch { toast.error('Upload failed'); return null }
    finally { setUploading(false) }
  }

  async function save() {
    if (!form.name.trim()) { toast.error('Name required'); return }
    setSaving(true)
    const payload = {
      name: form.name.trim(),
      slug: form.slug || toSlug(form.name),
      image_url: form.image_url,
      is_active: form.is_active,
      display_order: editingId ? occasions.find(o => o.id === editingId)?.display_order ?? 0 : occasions.length,
    }
    if (editingId) {
      const res = await adminWrite('occasions', 'update', payload, { id: editingId })
      if (res.ok) {
        // Update local state directly — same pattern as banners page.
        // Avoids re-fetching via the anon client which is subject to RLS policies
        // and may not return the updated row in time.
        const updated = (res.data?.[0] ?? { ...payload, id: editingId }) as Occasion
        setOccasions(prev => prev.map(o => o.id === editingId ? updated : o))
        toast.success('Occasion updated')
        resetForm()
      } else {
        toast.error(res.error || 'Failed to update')
      }
    } else {
      const res = await adminWrite('occasions', 'insert', payload)
      if (res.ok) {
        const inserted = res.data?.[0] as Occasion | undefined
        if (inserted) {
          setOccasions(prev => [...prev, inserted])
        } else {
          // data not returned — fall back to a full reload
          await load()
        }
        toast.success('Occasion added')
        resetForm()
      } else {
        const errMsg = res.error || 'Failed to save'
        if (errMsg.includes('slug_key')) {
          toast.error(`Slug "${payload.slug}" already exists — this occasion may have been saved already. Scroll down to check, or change the Slug field to something unique.`, { duration: 6000 })
        } else {
          toast.error(errMsg)
        }
      }
    }
    setSaving(false)
  }

  async function del(id: string, name: string) {
    const ok = await confirm({ title: 'Delete occasion', message: `Delete "${name}"? This cannot be undone.`, confirmLabel: 'Delete', danger: true })
    if (!ok) return
    const res = await adminWrite('occasions', 'delete', {}, { id })
    if (res.ok) {
      // Remove from local state directly
      setOccasions(prev => prev.filter(o => o.id !== id))
      toast.success('Deleted')
    } else {
      toast.error(res.error || 'Failed to delete')
    }
  }

  function resetForm() { setForm({ name: '', slug: '', image_url: '', is_active: true }); setEditingId(null); setShowForm(false) }
  function startEdit(o: Occasion) { setForm({ name: o.name, slug: o.slug, image_url: o.image_url || '', is_active: o.is_active }); setEditingId(o.id); setShowForm(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }

  return (
    <AdminLayout>
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Occasions</h1>
            <p className="text-sm text-gray-500 mt-1">Manage occasion image cards shown on the storefront homepage</p>
          </div>
          {!showForm && (
            <button type="button" onClick={() => setShowForm(true)} className="btn-primary flex items-center gap-2">
              <Plus size={16} /> Add Occasion
            </button>
          )}
        </div>

        {showForm && (
          <div className="card p-6 mb-6">
            <h2 className="font-semibold text-gray-900 mb-4">{editingId ? 'Edit Occasion' : 'New Occasion'}</h2>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label">Name *</label>
                  <input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value, slug: toSlug(e.target.value) }))} placeholder="e.g. Wedding" />
                </div>
                <div>
                  <label className="label">Slug</label>
                  <input className="input font-mono text-sm" value={form.slug} onChange={e => setForm(f => ({ ...f, slug: e.target.value }))} placeholder="auto-generated" />
                </div>
              </div>

              <div>
                <label className="label">Image</label>
                {form.image_url && (
                  <div className="relative w-32 h-40 mb-2 rounded overflow-hidden border">
                    <img src={form.image_url} alt="preview" className="w-full h-full object-cover" />
                    <button type="button" onClick={() => setForm(f => ({ ...f, image_url: '' }))}
                      className="absolute top-1 right-1 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center">
                      <X size={12} />
                    </button>
                  </div>
                )}
                <label className="flex items-center gap-2 cursor-pointer btn-outline w-fit">
                  <Upload size={15} />
                  {uploading ? 'Uploading...' : 'Upload Image'}
                  <input type="file" className="hidden" accept="image/*" disabled={uploading}
                    onChange={async e => {
                      const file = e.target.files?.[0]; if (!file) return
                      const url = await uploadImage(file)
                      if (url) setForm(f => ({ ...f, image_url: url }))
                    }} />
                </label>
                <p className="text-xs text-gray-400 mt-1">Recommended: portrait ratio (2:3), min 600×900px</p>
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg border border-gray-200 bg-gray-50">
                <div>
                  <p className="text-sm font-medium text-gray-700">Show on storefront</p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {form.is_active ? 'Visible to customers in the catalogue' : 'Hidden — customers will not see this occasion'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setForm(f => ({ ...f, is_active: !f.is_active }))}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${form.is_active ? 'bg-green-500' : 'bg-gray-300'}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${form.is_active ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>
              {!form.is_active && (
                <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  ⚠️ This occasion is set to Hidden and won&apos;t appear in the catalogue until you turn it on.
                </p>
              )}

              <div className="flex gap-3">
                <button type="button" onClick={save} disabled={saving || uploading} className="btn-primary flex items-center gap-2">
                  <Check size={15} /> {saving ? 'Saving...' : editingId ? 'Update' : 'Add Occasion'}
                </button>
                <button type="button" onClick={resetForm} className="btn-outline">Cancel</button>
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-crimson border-t-transparent rounded-full animate-spin" /></div>
        ) : occasions.length === 0 ? (
          <div className="card p-12 text-center text-gray-400">
            <p className="text-lg mb-2">No occasions yet</p>
            <p className="text-sm">Add your first occasion to show image cards on the homepage</p>
          </div>
        ) : (
          <div className="space-y-2">
            {occasions.map(o => (
              <div key={o.id} className="card p-4 flex items-center gap-4">
                <GripVertical size={16} className="text-gray-300 flex-shrink-0" />
                {o.image_url
                  ? <img src={o.image_url} alt={o.name} className="w-12 h-16 object-cover rounded flex-shrink-0" />
                  : <div className="w-12 h-16 bg-gray-100 rounded flex items-center justify-center text-xl flex-shrink-0">{SHOP_PROFILE.itemEmoji}</div>
                }
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900">{o.name}</p>
                  <p className="text-xs text-gray-400 font-mono">/shop?occasion={o.slug}</p>
                </div>
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${o.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                  {o.is_active ? 'Active' : 'Hidden'}
                </span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => startEdit(o)} className="p-1.5 text-gray-400 hover:text-blue-600 transition-colors"><Edit2 size={15} /></button>
                  <button type="button" onClick={() => del(o.id, o.name)} className="p-1.5 text-gray-400 hover:text-red-500 transition-colors"><Trash2 size={15} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {ConfirmModal}
    </AdminLayout>
  )
}
