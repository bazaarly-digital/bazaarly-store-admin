'use client'
import { useEffect, useState } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { adminWrite } from '@/lib/admin-write'
import { Plus, Trash2, Edit2, Check, X, Upload } from 'lucide-react'
import toast from 'react-hot-toast'
import { useConfirm } from '@/components/ui/ConfirmModal'

interface Weaver {
  id: string; name: string; region: string; craft: string
  story: string; image_url: string; years_crafting: number
  display_order: number; is_active: boolean
}
const BLANK = { name: '', region: '', craft: '', story: '', image_url: '', years_crafting: 0, display_order: 0, is_active: true }

export default function WeaversPage() {
  const [weavers, setWeavers] = useState<Weaver[]>([])
  const [loading, setLoading] = useState(true)
  const [cloudName, setCloudName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(BLANK)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const { confirm, ConfirmModal } = useConfirm()

  useEffect(() => { load() }, [])
  async function load() {
    setLoading(true)
    const [{ data: w }, { data: cfg }] = await Promise.all([
      supabase.from('weavers').select('*').order('display_order'),
      supabase.from('site_config').select('value').eq('key', 'cloudinary_cloud_name').maybeSingle(),
    ])
    setWeavers(w || [])
    if ((cfg as any)?.value) setCloudName((cfg as any).value)
    setLoading(false)
  }

  async function uploadImage(file: File): Promise<string | null> {
    if (!cloudName) { toast.error('Cloudinary not configured'); return null }
    setUploading(true)
    const fd = new FormData()
    fd.append('file', file); fd.append('upload_preset', 'skss_banners')
    try {
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: 'POST', body: fd })
      const data = await res.json()
      return data.secure_url || null
    } catch { toast.error('Upload failed'); return null }
    finally { setUploading(false) }
  }

  async function save() {
    if (!form.name.trim() || !form.region.trim()) { toast.error('Name and region required'); return }
    setSaving(true)
    const payload = { ...form, name: form.name.trim(), region: form.region.trim(), display_order: editingId ? weavers.find(w => w.id === editingId)?.display_order || 0 : weavers.length }
    const res = editingId
      ? await adminWrite('weavers', 'update', payload, { id: editingId })
      : await adminWrite('weavers', 'insert', payload)
    if (res.ok) { toast.success(editingId ? 'Updated' : 'Weaver added'); resetForm(); load() }
    else toast.error(res.error || 'Failed')
    setSaving(false)
  }

  async function del(id: string, name: string) {
    if (!await confirm({ title: 'Delete weaver', message: `Remove "${name}" from the weavers page?`, confirmLabel: 'Delete', danger: true })) return
    const res = await adminWrite('weavers', 'delete', {}, { id })
    if (res.ok) { toast.success('Deleted'); load() } else toast.error(res.error || 'Failed')
  }

  function startEdit(w: Weaver) {
    setForm({ name: w.name, region: w.region, craft: w.craft || '', story: w.story || '', image_url: w.image_url || '', years_crafting: w.years_crafting || 0, display_order: w.display_order, is_active: w.is_active })
    setEditingId(w.id); setShowForm(true); window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  function resetForm() { setForm(BLANK); setEditingId(null); setShowForm(false) }

  return (
    <AdminLayout>
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Weavers</h1>
            <p className="text-sm text-gray-500 mt-1">Tell the stories of the artisans behind your sarees</p>
          </div>
          {!showForm && <button type="button" onClick={() => setShowForm(true)} className="btn-primary flex items-center gap-2"><Plus size={16} /> Add Weaver</button>}
        </div>

        {showForm && (
          <div className="card p-6 mb-6 space-y-4">
            <h2 className="font-semibold text-gray-900">{editingId ? 'Edit Weaver' : 'Add Weaver'}</h2>
            <div className="grid md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="label">Name *</label><input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Rajan Kumar" /></div>
                  <div><label className="label">Region *</label><input className="input" value={form.region} onChange={e => setForm(f => ({ ...f, region: e.target.value }))} placeholder="Kanchipuram, TN" /></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="label">Craft / Specialty</label><input className="input" value={form.craft} onChange={e => setForm(f => ({ ...f, craft: e.target.value }))} placeholder="Kanjivaram weaving" /></div>
                  <div><label className="label">Years Crafting</label><input type="number" className="input" value={form.years_crafting || ''} onChange={e => setForm(f => ({ ...f, years_crafting: Number(e.target.value) }))} placeholder="25" /></div>
                </div>
                <div><label className="label">Story</label><textarea className="input" rows={5} value={form.story} onChange={e => setForm(f => ({ ...f, story: e.target.value }))} placeholder="Tell their story..." /></div>
                <div className="flex items-center gap-2">
                  <input type="checkbox" id="w-active" checked={form.is_active} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))} />
                  <label htmlFor="w-active" className="text-sm text-gray-700">Show on weavers page</label>
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={save} disabled={saving} className="btn-primary flex items-center gap-2"><Check size={15} /> {saving ? 'Saving...' : editingId ? 'Update' : 'Add'}</button>
                  <button type="button" onClick={resetForm} className="btn-outline">Cancel</button>
                </div>
              </div>
              <div>
                <label className="label">Photo</label>
                {form.image_url ? (
                  <div className="relative w-40 h-40 rounded-full overflow-hidden border-2 border-gray-200 mx-auto">
                    <img src={form.image_url} alt="preview" className="w-full h-full object-cover" />
                    <button type="button" onClick={() => setForm(f => ({ ...f, image_url: '' }))} className="absolute top-1 right-1 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center"><X size={11} /></button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center w-40 h-40 rounded-full border-2 border-dashed border-gray-200 cursor-pointer hover:border-gray-400 mx-auto transition-colors">
                    <Upload size={20} className="text-gray-300 mb-1" />
                    <span className="text-xs text-gray-400">{uploading ? 'Uploading...' : 'Upload photo'}</span>
                    <input type="file" className="hidden" accept="image/*" disabled={uploading} onChange={async e => { const f = e.target.files?.[0]; if (!f) return; const url = await uploadImage(f); if (url) setForm(fm => ({ ...fm, image_url: url })) }} />
                  </label>
                )}
                <p className="text-xs text-gray-400 text-center mt-2">Square photo recommended</p>
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-crimson border-t-transparent rounded-full animate-spin" /></div>
        ) : weavers.length === 0 ? (
          <div className="card p-12 text-center text-gray-400">
            <p className="text-4xl mb-3">🧵</p>
            <p className="text-lg font-medium mb-1">No weavers yet</p>
            <p className="text-sm">Add the artisans behind your sarees to build a personal connection with customers</p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {weavers.map(w => (
              <div key={w.id} className="card p-4 flex gap-4">
                {w.image_url
                  ? <img src={w.image_url} alt={w.name} className="w-16 h-16 rounded-full object-cover flex-shrink-0" />
                  : <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center text-2xl flex-shrink-0">🧵</div>
                }
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-semibold text-gray-900">{w.name}</p>
                      <p className="text-xs text-gray-500">{w.region}{w.craft ? ` · ${w.craft}` : ''}{w.years_crafting ? ` · ${w.years_crafting} years` : ''}</p>
                    </div>
                    <div className="flex gap-1 ml-2">
                      <button type="button" onClick={() => startEdit(w)} className="p-1 text-gray-400 hover:text-blue-600"><Edit2 size={14} /></button>
                      <button type="button" onClick={() => del(w.id, w.name)} className="p-1 text-gray-400 hover:text-red-500"><Trash2 size={14} /></button>
                    </div>
                  </div>
                  {w.story && <p className="text-xs text-gray-600 mt-1 line-clamp-2">{w.story}</p>}
                  <span className={`mt-2 inline-block text-xs px-2 py-0.5 rounded-full ${w.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{w.is_active ? 'Active' : 'Hidden'}</span>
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
