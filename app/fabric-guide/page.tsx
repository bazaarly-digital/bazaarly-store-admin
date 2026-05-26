'use client'
import { useEffect, useState } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { adminWrite } from '@/lib/admin-write'
import { Plus, Trash2, Edit2, Check, X, ChevronDown, ChevronUp } from 'lucide-react'
import toast from 'react-hot-toast'
import { useConfirm } from '@/components/ui/ConfirmModal'

interface FabricGuide {
  id: string; name: string; slug: string; tagline: string
  description: string; care_instructions: string
  occasions: string[]; price_range: string
  display_order: number; is_active: boolean
}

const BLANK: Omit<FabricGuide, 'id'> = {
  name: '', slug: '', tagline: '', description: '',
  care_instructions: '', occasions: [], price_range: '',
  display_order: 0, is_active: true,
}

function toSlug(s: string) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') }

export default function FabricGuidePage() {
  const [fabrics, setFabrics] = useState<FabricGuide[]>([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Omit<FabricGuide, 'id'>>(BLANK)
  const [saving, setSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [occasionInput, setOccasionInput] = useState('')
  const { confirm, ConfirmModal } = useConfirm()

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    const { data } = await supabase.from('fabric_guides').select('*').order('display_order')
    setFabrics(data || [])
    setLoading(false)
  }

  async function save() {
    if (!form.name.trim()) { toast.error('Fabric name required'); return }
    setSaving(true)
    const payload = { ...form, name: form.name.trim(), slug: form.slug || toSlug(form.name), display_order: editingId ? fabrics.find(f => f.id === editingId)?.display_order || 0 : fabrics.length }
    const res = editingId
      ? await adminWrite('fabric_guides', 'update', payload, { id: editingId })
      : await adminWrite('fabric_guides', 'insert', payload)
    if (res.ok) { toast.success(editingId ? 'Updated' : 'Fabric added'); resetForm(); load() }
    else toast.error(res.error || 'Save failed')
    setSaving(false)
  }

  async function del(id: string, name: string) {
    if (!await confirm({ title: 'Delete fabric', message: `Delete "${name}" from the fabric guide? This cannot be undone.`, confirmLabel: 'Delete', danger: true })) return
    const res = await adminWrite('fabric_guides', 'delete', {}, { id })
    if (res.ok) { toast.success('Deleted'); load() } else toast.error(res.error || 'Failed')
  }

  function startEdit(f: FabricGuide) {
    setForm({ name: f.name, slug: f.slug, tagline: f.tagline || '', description: f.description || '', care_instructions: f.care_instructions || '', occasions: f.occasions || [], price_range: f.price_range || '', display_order: f.display_order, is_active: f.is_active })
    setEditingId(f.id); setShowForm(true); window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function resetForm() { setForm(BLANK); setEditingId(null); setShowForm(false); setOccasionInput('') }

  function addOccasion() {
    const o = occasionInput.trim()
    if (!o || form.occasions.includes(o)) return
    setForm(f => ({ ...f, occasions: [...f.occasions, o] })); setOccasionInput('')
  }

  return (
    <AdminLayout>
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Fabric Guide</h1>
            <p className="text-sm text-gray-500 mt-1">Manage fabric descriptions shown on the storefront fabric guide page and product page tooltips</p>
          </div>
          {!showForm && (
            <button type="button" onClick={() => setShowForm(true)} className="btn-primary flex items-center gap-2">
              <Plus size={16} /> Add Fabric
            </button>
          )}
        </div>

        {showForm && (
          <div className="card p-6 mb-6 space-y-4">
            <h2 className="font-semibold text-gray-900">{editingId ? 'Edit Fabric' : 'New Fabric'}</h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Name *</label>
                <input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value, slug: toSlug(e.target.value) }))} placeholder="e.g. Kanjivaram Silk" />
              </div>
              <div>
                <label className="label">Slug</label>
                <input className="input font-mono text-sm" value={form.slug} onChange={e => setForm(f => ({ ...f, slug: e.target.value }))} placeholder="auto-generated" />
              </div>
            </div>
            <div>
              <label className="label">Tagline</label>
              <input className="input" value={form.tagline} onChange={e => setForm(f => ({ ...f, tagline: e.target.value }))} placeholder="e.g. The Crown of South Indian Silk" />
            </div>
            <div>
              <label className="label">Description</label>
              <textarea className="input" rows={4} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Detailed description of this fabric..." />
            </div>
            <div>
              <label className="label">Care Instructions</label>
              <textarea className="input" rows={2} value={form.care_instructions} onChange={e => setForm(f => ({ ...f, care_instructions: e.target.value }))} placeholder="e.g. Dry clean only. Store in muslin cloth." />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Price Range</label>
                <input className="input" value={form.price_range} onChange={e => setForm(f => ({ ...f, price_range: e.target.value }))} placeholder="e.g. ₹8,000 – ₹1,00,000+" />
              </div>
              <div>
                <label className="label">Suitable Occasions</label>
                <div className="flex gap-2">
                  <input className="input flex-1" value={occasionInput} onChange={e => setOccasionInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addOccasion())} placeholder="Add occasion, press Enter" />
                  <button type="button" onClick={addOccasion} className="btn-outline px-3"><Plus size={14} /></button>
                </div>
                {form.occasions.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {form.occasions.map(o => (
                      <span key={o} className="inline-flex items-center gap-1 text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">
                        {o}
                        <button type="button" onClick={() => setForm(f => ({ ...f, occasions: f.occasions.filter(x => x !== o) }))}><X size={10} /></button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input type="checkbox" id="fg-active" checked={form.is_active} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))} />
              <label htmlFor="fg-active" className="text-sm text-gray-700">Show on fabric guide</label>
            </div>
            <div className="flex gap-3">
              <button type="button" onClick={save} disabled={saving} className="btn-primary flex items-center gap-2">
                <Check size={15} /> {saving ? 'Saving...' : editingId ? 'Update' : 'Add Fabric'}
              </button>
              <button type="button" onClick={resetForm} className="btn-outline">Cancel</button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-crimson border-t-transparent rounded-full animate-spin" /></div>
        ) : (
          <div className="space-y-2">
            {fabrics.map(f => (
              <div key={f.id} className="card overflow-hidden">
                <div className="p-4 flex items-center gap-4 cursor-pointer" onClick={() => setExpandedId(expandedId === f.id ? null : f.id)}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-gray-900">{f.name}</p>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${f.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{f.is_active ? 'Active' : 'Hidden'}</span>
                    </div>
                    {f.tagline && <p className="text-xs text-gray-500 mt-0.5">{f.tagline}</p>}
                    {f.occasions?.length > 0 && <div className="flex gap-1 mt-1">{f.occasions.map(o => <span key={o} className="text-xs bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded">{o}</span>)}</div>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={e => { e.stopPropagation(); startEdit(f) }} className="p-1.5 text-gray-400 hover:text-blue-600"><Edit2 size={15} /></button>
                    <button type="button" onClick={e => { e.stopPropagation(); del(f.id, f.name) }} className="p-1.5 text-gray-400 hover:text-red-500"><Trash2 size={15} /></button>
                    {expandedId === f.id ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
                  </div>
                </div>
                {expandedId === f.id && (
                  <div className="px-4 pb-4 pt-0 border-t border-gray-100 text-sm text-gray-600 space-y-2">
                    {f.description && <p>{f.description}</p>}
                    {f.care_instructions && <p className="text-xs text-gray-400 italic">Care: {f.care_instructions}</p>}
                    {f.price_range && <p className="text-xs font-medium text-gray-700">Price range: {f.price_range}</p>}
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
