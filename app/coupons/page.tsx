'use client'
import { useEffect, useState, useCallback } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { Plus, Trash2, Tag, Lock, Edit, RefreshCw, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useConfirm } from '@/components/ui/ConfirmModal'

const EMPTY_FORM = {
  code: '', type: 'percentage', value: '',
  minOrderValue: '', maxUsageCount: '100',
  perUserLimit: '1', expiryDate: '', isActive: true,
}

function isExpired(dateStr: string | null): boolean {
  if (!dateStr) return false
  return new Date(dateStr) < new Date()
}

export default function CouponsPage() {
  const [coupons, setCoupons]   = useState<any[]>([])
  const [loading, setLoading]   = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId]     = useState<string | null>(null)
  const [canManage, setCanManage] = useState(false)
  const [saving, setSaving]     = useState(false)
  const [form, setForm]         = useState({ ...EMPTY_FORM })
  const { confirm, ConfirmModal } = useConfirm()

  // Load coupons and permission check
  const loadCoupons = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('coupons')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) toast.error('Failed to load coupons: ' + error.message)
    setCoupons(data || [])
    setLoading(false)
  }, [])

  useEffect(() => {
    loadCoupons()
    // Permission check — respects role AND site_config coupons_manage permission
    const checkPerm = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
      const role = profile?.role || ''
      if (role === 'superadmin') { setCanManage(true); return }
      if (!['admin', 'manager'].includes(role)) return
      // Check site_config for coupons_manage permission
      const { data: permConfig } = await supabase.from('site_config')
        .select('value').eq('key', 'role_permissions').maybeSingle()
      if (permConfig?.value) {
        try {
          const all = JSON.parse(permConfig.value)
          const key = role === 'manager' ? 'admin' : role
          setCanManage(all[key]?.coupons_manage !== false)
        } catch { setCanManage(true) }
      } else { setCanManage(true) }
    }
    checkPerm()
  }, [loadCoupons])

  const startEdit = (c: any) => {
    setEditId(c.id)
    setForm({
      code: c.code, type: c.type, value: String(c.value ?? ''),
      minOrderValue: String(c.min_order_value || ''),
      maxUsageCount: String(c.max_usage_count ?? 100),
      perUserLimit: String(c.per_user_limit ?? 1),
      expiryDate: c.expiry_date ? c.expiry_date.split('T')[0] : '',
      isActive: c.is_active,
    })
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const resetForm = () => { setShowForm(false); setEditId(null); setForm({ ...EMPTY_FORM }) }

  const save = async () => {
    if (!canManage) { toast.error('You do not have permission to manage coupons'); return }
    if (!form.code.trim()) { toast.error('Coupon code is required'); return }
    if (form.code.trim().length < 3) { toast.error('Code must be at least 3 characters'); return }

    const numValue = Number(form.value)
    const isFreeShipping = form.type === 'free_shipping'

    // Value required for percentage and flat, not for free_shipping
    if (!isFreeShipping) {
      if (!form.value || isNaN(numValue) || numValue <= 0) {
        toast.error('Discount value must be greater than 0'); return
      }
      if (form.type === 'percentage' && numValue > 100) {
        toast.error('Percentage discount cannot exceed 100%'); return
      }
    }

    const maxUsage = Number(form.maxUsageCount)
    if (isNaN(maxUsage) || maxUsage < 1) { toast.error('Max uses must be at least 1'); return }

    const perUser = Number(form.perUserLimit)
    if (isNaN(perUser) || perUser < 1) { toast.error('Per user limit must be at least 1'); return }

    if (perUser > maxUsage) {
      toast.error('Per user limit cannot exceed max total uses'); return
    }

    if (form.expiryDate) {
      const expiry = new Date(form.expiryDate)
      if (expiry < new Date() && !editId) {
        // Warn for new coupons — allow editing existing expired coupons
        toast.error('Expiry date is in the past — the coupon will be immediately expired'); return
      }
    }

    // Check for duplicate code (skip current coupon when editing)
    if (!editId) {
      const { data: existing } = await supabase
        .from('coupons').select('id').eq('code', form.code.trim().toUpperCase()).maybeSingle()
      if (existing) { toast.error(`Coupon code "${form.code.toUpperCase()}" already exists`); return }
    }

    setSaving(true)
    const payload = {
      code: form.code.trim().toUpperCase(),
      type: form.type,
      value: isFreeShipping ? 0 : numValue,
      min_order_value: Number(form.minOrderValue) || 0,
      max_usage_count: maxUsage,
      per_user_limit: perUser,
      expiry_date: form.expiryDate || null,
      is_active: form.isActive,
    }

    try {
      if (editId) {
        const { data, error } = await supabase.from('coupons')
          .update(payload).eq('id', editId).select().single()
        if (error) throw new Error(error.message)
        setCoupons(prev => prev.map(c => c.id === editId ? data : c))
        toast.success('Coupon updated!')
      } else {
        const { data, error } = await supabase.from('coupons')
          .insert(payload).select().single()
        if (error) throw new Error(error.message)
        setCoupons(prev => [data, ...prev])
        toast.success('Coupon created!')
      }
      resetForm()
    } catch (e: any) { toast.error('Save failed: ' + e.message) }
    setSaving(false)
  }

  const toggle = async (id: string, active: boolean) => {
    if (!canManage) { toast.error('You do not have permission to manage coupons'); return }
    const { error } = await supabase.from('coupons').update({ is_active: !active }).eq('id', id)
    if (error) { toast.error('Update failed: ' + error.message); return }
    setCoupons(prev => prev.map(c => c.id === id ? { ...c, is_active: !active } : c))
    toast.success(active ? 'Coupon deactivated' : 'Coupon activated')
  }

  const del = async (id: string, code: string) => {
    if (!canManage) { toast.error('You do not have permission to delete coupons'); return }
    const ok = await confirm({
      title: `Delete "${code}"?`,
      message: 'This cannot be undone. Usage history on existing orders will be preserved.',
      confirmLabel: 'Delete Coupon',
      danger: true,
    })
    if (!ok) return
    const { error } = await supabase.from('coupons').delete().eq('id', id)
    if (error) { toast.error('Delete failed: ' + error.message); return }
    setCoupons(prev => prev.filter(c => c.id !== id))
    toast.success('Coupon deleted')
  }

  const activeCoupons   = coupons.filter(c => c.is_active && !isExpired(c.expiry_date))
  const inactiveCoupons = coupons.filter(c => !c.is_active || isExpired(c.expiry_date))

  return (
    <AdminLayout>
      <div className="max-w-4xl">
        <div className="page-header">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Coupons</h1>
            {!canManage && (
              <div className="flex items-center gap-1.5 mt-1">
                <Lock size={12} className="text-amber-500" />
                <p className="text-xs text-amber-600">View only — admins can create and edit coupons</p>
              </div>
            )}
          </div>
          <div className="page-header-actions">
            <button type="button" onClick={loadCoupons} disabled={loading}
              className="btn btn-secondary flex items-center gap-2">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            {canManage && (
              <button type="button" onClick={() => { resetForm(); setShowForm(true) }}
                className="btn btn-primary flex items-center gap-2">
                <Plus size={15} /> New Coupon
              </button>
            )}
          </div>
        </div>

        {/* Form */}
        {showForm && canManage && (
          <div className="card p-5 mb-5 border-2" style={{ borderColor: 'var(--crimson)' }}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-900">{editId ? 'Edit Coupon' : 'New Coupon'}</h3>
              <button type="button" onClick={resetForm}
                className="p-1.5 hover:bg-gray-100 rounded text-gray-400">
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="text-xs text-gray-600 mb-1 block font-medium">
                  Coupon Code *
                </label>
                <input className="input font-mono" value={form.code}
                  onChange={e => setForm(p => ({ ...p, code: e.target.value.toUpperCase().replace(/\s/g,'') }))}
                  placeholder="SILK20" disabled={!!editId} maxLength={20} />
                {editId && <p className="text-xs text-gray-400 mt-0.5">Code cannot be changed after creation</p>}
              </div>
              <div>
                <label className="text-xs text-gray-600 mb-1 block font-medium">Type</label>
                <select className="input" value={form.type}
                  onChange={e => setForm(p => ({ ...p, type: e.target.value, value: '' }))}>
                  <option value="percentage">Percentage (%)</option>
                  <option value="flat">Flat Amount (₹)</option>
                  <option value="free_shipping">Free Shipping</option>
                </select>
              </div>
              {form.type !== 'free_shipping' && (
                <div>
                  <label className="text-xs text-gray-600 mb-1 block font-medium">
                    Value *
                    {form.type === 'percentage' && <span className="text-gray-400 ml-1">(1–100)</span>}
                  </label>
                  <input className="input" type="number" min="1"
                    max={form.type === 'percentage' ? 100 : undefined}
                    value={form.value}
                    onChange={e => setForm(p => ({ ...p, value: e.target.value }))}
                    placeholder={form.type === 'percentage' ? '20' : '500'} />
                </div>
              )}
              <div>
                <label className="text-xs text-gray-600 mb-1 block font-medium">
                  Min Order (₹)
                </label>
                <input type="number" min="0" className="input" value={form.minOrderValue}
                  onChange={e => setForm(p => ({ ...p, minOrderValue: e.target.value }))}
                  placeholder="0 = no minimum" />
              </div>
              <div>
                <label className="text-xs text-gray-600 mb-1 block font-medium">
                  Max Total Uses
                </label>
                <input type="number" min="1" className="input" value={form.maxUsageCount}
                  onChange={e => setForm(p => ({ ...p, maxUsageCount: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs text-gray-600 mb-1 block font-medium">
                  Uses Per Customer
                </label>
                <input type="number" min="1" className="input" value={form.perUserLimit}
                  onChange={e => setForm(p => ({ ...p, perUserLimit: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs text-gray-600 mb-1 block font-medium">
                  Expiry Date
                </label>
                <input type="date" className="input" value={form.expiryDate}
                  min={new Date().toISOString().split('T')[0]}
                  onChange={e => setForm(p => ({ ...p, expiryDate: e.target.value }))} />
              </div>
              <div className="flex items-end pb-0.5">
                <label className="flex items-center gap-2 cursor-pointer text-sm">
                  <input type="checkbox" checked={form.isActive}
                    onChange={e => setForm(p => ({ ...p, isActive: e.target.checked }))}
                    className="w-4 h-4" style={{ accentColor: 'var(--crimson)' }} />
                  Active immediately
                </label>
              </div>
            </div>
            <div className="flex gap-3 mt-4">
              <button type="button" onClick={save} disabled={saving}
                className="btn btn-primary flex items-center gap-2">
                {saving && <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                {saving ? 'Saving...' : editId ? 'Update Coupon' : 'Create Coupon'}
              </button>
              <button type="button" onClick={resetForm} className="btn btn-secondary">Cancel</button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="card divide-y divide-gray-100">
            {[1,2,3].map(i => (
              <div key={i} className="flex items-center gap-4 px-5 py-4 animate-pulse">
                <div className="skeleton w-9 h-9 rounded flex-shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-4 w-24 rounded" />
                  <div className="skeleton h-3 w-48 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : coupons.length === 0 ? (
          <div className="card p-12 text-center text-sm text-gray-400">
            No coupons yet{canManage ? ' — click New Coupon to create one' : ''}
          </div>
        ) : (
          <>
            {/* Active coupons */}
            {activeCoupons.length > 0 && (
              <div className="card divide-y divide-gray-100 mb-4">
                <div className="px-5 py-3 bg-green-50/50">
                  <p className="text-xs font-semibold text-green-700">
                    Active ({activeCoupons.length})
                  </p>
                </div>
                {activeCoupons.map(c => (
                  <CouponRow key={c.id} c={c} canManage={canManage}
                    onEdit={() => startEdit(c)}
                    onToggle={() => toggle(c.id, c.is_active)}
                    onDelete={() => del(c.id, c.code)} />
                ))}
              </div>
            )}
            {/* Inactive / expired coupons */}
            {inactiveCoupons.length > 0 && (
              <div className="card divide-y divide-gray-100">
                <div className="px-5 py-3 bg-gray-50/80">
                  <p className="text-xs font-semibold text-gray-500">
                    Inactive / Expired ({inactiveCoupons.length})
                  </p>
                </div>
                {inactiveCoupons.map(c => (
                  <CouponRow key={c.id} c={c} canManage={canManage}
                    onEdit={() => startEdit(c)}
                    onToggle={() => toggle(c.id, c.is_active)}
                    onDelete={() => del(c.id, c.code)} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
      {ConfirmModal}
    </AdminLayout>
  )
}

// Defined outside to prevent re-creation on parent renders
function CouponRow({ c, canManage, onEdit, onToggle, onDelete }: {
  c: any; canManage: boolean
  onEdit: () => void; onToggle: () => Promise<void> | void; onDelete: () => Promise<void> | void
  key?: any
}) {
  const expired = isExpired(c.expiry_date)
  const usageCount = c.usage_count ?? 0
  const maxCount   = c.max_usage_count ?? 0
  const usedUp     = maxCount > 0 && usageCount >= maxCount

  const valueLabel = c.type === 'percentage'
    ? `${c.value}% off`
    : c.type === 'free_shipping'
    ? 'Free Shipping'
    : `₹${Number(c.value).toLocaleString('en-IN')} off`

  return (
    <div className="flex items-start sm:items-center gap-4 px-4 sm:px-5 py-4 hover:bg-gray-50 flex-col sm:flex-row">
      <div className="w-9 h-9 rounded flex items-center justify-center flex-shrink-0"
        style={{ background: 'var(--cream)' }}>
        <Tag size={16} style={{ color: 'var(--crimson)' }} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2 mb-0.5">
          <span className="font-mono font-bold text-gray-900">{c.code}</span>
          {!c.is_active && <span className="badge bg-gray-100 text-gray-500">Inactive</span>}
          {expired     && <span className="badge bg-red-100 text-red-600">Expired</span>}
          {usedUp      && <span className="badge bg-orange-100 text-orange-600">Used up</span>}
        </div>
        <p className="text-xs text-gray-500">
          {valueLabel}
          {c.min_order_value > 0 && ` · Min order ₹${Number(c.min_order_value).toLocaleString('en-IN')}`}
          {' · '}{usageCount}/{maxCount > 0 ? maxCount : '∞'} used
          {c.expiry_date && ` · Expires ${new Date(c.expiry_date).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })}`}
        </p>
      </div>
      {canManage && (
        <div className="flex gap-2 flex-shrink-0">
          <button type="button" onClick={onEdit}
            className="p-1.5 hover:bg-gray-100 rounded" title="Edit">
            <Edit size={14} style={{ color: 'var(--crimson)' }} />
          </button>
          <button type="button" onClick={onToggle} className="btn btn-secondary text-xs">
            {c.is_active ? 'Deactivate' : 'Activate'}
          </button>
          <button type="button" onClick={onDelete}
            className="p-1.5 hover:bg-red-50 rounded" title="Delete">
            <Trash2 size={14} className="text-red-400" />
          </button>
        </div>
      )}
    </div>
  )
}
