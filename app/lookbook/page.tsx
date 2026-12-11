'use client'
import { useEffect, useState } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { adminWrite } from '@/lib/admin-write'
import { Plus, Trash2, Edit2, Check, X, Upload } from 'lucide-react'
import toast from 'react-hot-toast'
import { useConfirm } from '@/components/ui/ConfirmModal'
import { useShopText } from '@/lib/use-shop-text'

interface LookbookPhoto {
  id: string
  title: string
  description: string
  image_url: string
  display_order: number
  is_active: boolean
}

export default function LookbookPage() {
  const shopText = useShopText()
  const [photos, setPhotos] = useState<LookbookPhoto[]>([])
  const [loading, setLoading] = useState(true)
  const [cloudName, setCloudName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState({ title: '', description: '', image_url: '', is_active: true })
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const { confirm, ConfirmModal } = useConfirm()

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    const [{ data: p }, { data: cfg }] = await Promise.all([
      supabase.from('lookbook_photos').select('*').order('display_order'),
      supabase.from('site_config').select('value').eq('key', 'cloudinary_cloud_name').maybeSingle(),
    ])
    setPhotos(p || [])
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
    if (!form.image_url) { toast.error('Please upload an image'); return }
    setSaving(true)
    const payload = { title: form.title.trim(), description: form.description.trim(), image_url: form.image_url, is_active: form.is_active, display_order: editingId ? photos.find(p => p.id === editingId)?.display_order || 0 : photos.length }
    const res = editingId
      ? await adminWrite('lookbook_photos', 'update', payload, { id: editingId })
      : await adminWrite('lookbook_photos', 'insert', payload)
    if (res.ok) { toast.success(editingId ? 'Updated' : 'Photo added'); resetForm(); load() }
    else toast.error(res.error || 'Failed')
    setSaving(false)
  }

  async function del(id: string) {
    if (!await confirm({ title: 'Delete photo', message: 'Remove this photo from the lookbook?', confirmLabel: 'Delete', danger: true })) return
    const res = await adminWrite('lookbook_photos', 'delete', {}, { id })
    if (res.ok) { toast.success('Deleted'); load() } else toast.error(res.error || 'Failed')
  }

  function resetForm() { setForm({ title: '', description: '', image_url: '', is_active: true }); setEditingId(null); setShowForm(false) }

  return (
    <AdminLayout>
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Lookbook</h1>
            <p className="text-sm text-gray-500 mt-1">Upload styled photos for the /lookbook gallery page</p>
          </div>
          {!showForm && (
            <button type="button" onClick={() => setShowForm(true)} className="btn-primary flex items-center gap-2">
              <Plus size={16} /> Add Photo
            </button>
          )}
        </div>

        {showForm && (
          <div className="card p-6 mb-6">
            <h2 className="font-semibold text-gray-900 mb-4">{editingId ? 'Edit Photo' : 'Add Photo'}</h2>
            <div className="grid md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div>
                  <label className="label">Title (optional)</label>
                  <input className="input" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="e.g. Wedding Season 2025" />
                </div>
                <div>
                  <label className="label">Description (optional)</label>
                  <textarea className="input" rows={3} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Brief description shown on hover" />
                </div>
                <div className="flex items-center gap-2">
                  <input type="checkbox" id="lb-active" checked={form.is_active} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))} />
                  <label htmlFor="lb-active" className="text-sm text-gray-700">Visible on lookbook page</label>
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={save} disabled={saving || uploading} className="btn-primary flex items-center gap-2">
                    <Check size={15} /> {saving ? 'Saving...' : editingId ? 'Update' : 'Add'}
                  </button>
                  <button type="button" onClick={resetForm} className="btn-outline">Cancel</button>
                </div>
              </div>
              <div>
                <label className="label">Photo *</label>
                {form.image_url ? (
                  <div className="relative aspect-[2/3] w-full max-w-xs rounded overflow-hidden border">
                    <img src={form.image_url} alt="preview" className="w-full h-full object-cover" />
                    <button type="button" onClick={() => setForm(f => ({ ...f, image_url: '' }))}
                      className="absolute top-2 right-2 w-7 h-7 bg-red-500 text-white rounded-full flex items-center justify-center">
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center aspect-[2/3] w-full max-w-xs rounded border-2 border-dashed border-gray-200 cursor-pointer hover:border-gray-400 transition-colors">
                    <Upload size={24} className="text-gray-300 mb-2" />
                    <span className="text-sm text-gray-400">{uploading ? 'Uploading...' : 'Click to upload'}</span>
                    <span className="text-xs text-gray-300 mt-1">Portrait photos work best</span>
                    <input type="file" className="hidden" accept="image/*" disabled={uploading}
                      onChange={async e => { const f = e.target.files?.[0]; if (!f) return; const url = await uploadImage(f); if (url) setForm(fm => ({ ...fm, image_url: url })) }} />
                  </label>
                )}
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-crimson border-t-transparent rounded-full animate-spin" /></div>
        ) : photos.length === 0 ? (
          <div className="card p-12 text-center text-gray-400">
            <p className="text-2xl mb-3">📸</p>
            <p className="text-lg font-medium mb-1">No lookbook photos yet</p>
            <p className="text-sm">Add styled photos to showcase your {shopText.collection} beautifully</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {photos.map(p => (
              <div key={p.id} className="relative group rounded overflow-hidden border" style={{ aspectRatio: '2/3' }}>
                <img src={p.image_url} alt={p.title || 'Lookbook'} className="w-full h-full object-cover" />
                {!p.is_active && (
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    <span className="text-white text-xs font-medium bg-black/60 px-2 py-1 rounded">Hidden</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-all flex items-end">
                  <div className="p-2 translate-y-full group-hover:translate-y-0 transition-transform w-full flex gap-2">
                    <button type="button" onClick={() => { setForm({ title: p.title || '', description: p.description || '', image_url: p.image_url, is_active: p.is_active }); setEditingId(p.id); setShowForm(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
                      className="flex-1 bg-white text-gray-900 text-xs font-medium py-1.5 rounded flex items-center justify-center gap-1">
                      <Edit2 size={12} /> Edit
                    </button>
                    <button type="button" onClick={() => del(p.id)}
                      className="flex-1 bg-red-500 text-white text-xs font-medium py-1.5 rounded flex items-center justify-center gap-1">
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </div>
                {p.title && (
                  <div className="absolute bottom-0 left-0 right-0 p-2 translate-y-full group-hover:translate-y-0 transition-transform" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.7), transparent)' }}>
                    <p className="text-white text-xs font-medium">{p.title}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {ConfirmModal}
    </AdminLayout>
  )
}
