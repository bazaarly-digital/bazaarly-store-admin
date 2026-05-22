'use client'
import { useState, useEffect } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import toast from 'react-hot-toast'
import { AlertTriangle, RotateCcw, Lock, CheckCircle } from 'lucide-react'

const RESET_OPTIONS = [
  {
    key: 'variants_stock',
    label: 'Reset All Variant Stock → 0',
    desc: 'Sets stock to 0 for every colour variant across all products. Use before going live.',
    danger: true,
  },
  {
    key: 'carts',
    label: 'Clear All Customer Carts',
    desc: 'Empties all customer shopping carts. Customers will need to re-add items.',
    danger: true,
  },
  {
    key: 'test_orders',
    label: 'Delete All Test Orders',
    desc: 'Permanently deletes all orders and order items. Only use this for test data cleanup before launch.',
    danger: true,
  },
]

export default function ResetPage() {
  const [selected, setSelected]     = useState<string[]>([])
  const [confirming, setConfirming] = useState(false)
  const [loading, setLoading]       = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [done, setDone]             = useState<string[]>([])
  const [errors, setErrors]         = useState<string[]>([])
  const [isSuperAdmin, setIsSuper]  = useState(false)
  const [checking, setChecking]     = useState(true)

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) { setChecking(false); return }
      supabase.from('profiles').select('role').eq('id', user.id).single()
        .then(({ data }) => {
          setIsSuper(data?.role === 'superadmin')
          setChecking(false)
        })
    })
  }, [])

  const toggle = (key: string) =>
    setSelected(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key])

  const handleReset = async () => {
    if (confirmText !== 'RESET') { toast.error('Type RESET to confirm'); return }
    if (!isSuperAdmin) { toast.error('Access denied'); return }
    setLoading(true)
    const completed: string[] = []
    const failed:    string[] = []

    // Run each selected operation independently — one failing doesn't block others
    if (selected.includes('variants_stock')) {
      const { error } = await supabase.from('product_variants').update({ stock: 0 }).gte('stock', 0)
      if (error) failed.push('Variant stock reset: ' + error.message)
      else completed.push('All variant stock reset to 0')
    }

    if (selected.includes('carts')) {
      const { error } = await supabase.from('carts').delete().gte('quantity', 0)
      if (error) failed.push('Cart clear: ' + error.message)
      else completed.push('All customer carts cleared')
    }

    if (selected.includes('test_orders')) {
      // Delete order_items first (foreign key), then orders
      const { error: itemsErr } = await supabase.from('order_items').delete().gte('quantity', 0)
      if (itemsErr) { failed.push('Order items delete: ' + itemsErr.message) }
      else {
        const { error: ordersErr } = await supabase.from('orders')
          .delete().gte('created_at', '2000-01-01')
        if (ordersErr) failed.push('Orders delete: ' + ordersErr.message)
        else completed.push('All test orders deleted')
      }
    }

    setDone(completed)
    setErrors(failed)
    setSelected([])
    setConfirming(false)
    setConfirmText('')
    setLoading(false)

    if (completed.length > 0 && failed.length === 0) {
      toast.success(`${completed.length} operation${completed.length > 1 ? 's' : ''} completed`)
    } else if (failed.length > 0) {
      toast.error(`${failed.length} operation${failed.length > 1 ? 's' : ''} failed — see details below`)
    }
  }

  if (checking) return (
    <AdminLayout>
      <div className="max-w-2xl space-y-4 pt-4">
        <div className="skeleton h-8 w-36 rounded" />
        <div className="skeleton h-32 rounded-xl" />
      </div>
    </AdminLayout>
  )

  if (!isSuperAdmin) return (
    <AdminLayout>
      <div className="max-w-2xl">
        <div className="card p-12 text-center">
          <Lock size={48} className="mx-auto mb-4 text-gray-200" />
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Access Restricted</h2>
          <p className="text-sm text-gray-500">This page is only accessible to Superadmin accounts.</p>
        </div>
      </div>
    </AdminLayout>
  )

  return (
    <AdminLayout>
      <div className="max-w-2xl">
        <div className="flex items-center gap-3 mb-2">
          <RotateCcw size={22} style={{ color: 'var(--crimson)' }} />
          <h1 className="text-2xl font-bold text-gray-900">Reset Data</h1>
          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700">
            Superadmin Only
          </span>
        </div>
        <p className="text-sm text-gray-500 mb-6">
          Select operations to run. Useful for clearing test data before going live.
        </p>

        {/* Warning */}
        <div className="flex items-start gap-3 p-4 rounded-lg mb-6"
          style={{ background: '#FEF2F2', border: '1px solid #FCA5A5' }}>
          <AlertTriangle size={19} className="text-red-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-red-800">Cannot be undone</p>
            <p className="text-xs mt-1 text-red-700">
              These actions permanently modify your database. Never run on a live store
              with real customer orders unless you know exactly what you're doing.
            </p>
          </div>
        </div>

        {/* Results */}
        {done.length > 0 && (
          <div className="p-4 rounded-lg mb-4" style={{ background: '#F0FDF4', border: '1px solid #BBF7D0' }}>
            <p className="text-sm font-semibold mb-2 text-green-700 flex items-center gap-1.5">
              <CheckCircle size={14} /> Completed:
            </p>
            {done.map((d, i) => <p key={i} className="text-xs text-green-700">• {d}</p>)}
          </div>
        )}
        {errors.length > 0 && (
          <div className="p-4 rounded-lg mb-4" style={{ background: '#FEF2F2', border: '1px solid #FCA5A5' }}>
            <p className="text-sm font-semibold mb-2 text-red-700">Failed:</p>
            {errors.map((e, i) => <p key={i} className="text-xs text-red-700">• {e}</p>)}
          </div>
        )}

        {/* Options */}
        <div className="space-y-3 mb-6">
          {RESET_OPTIONS.map(opt => (
            <label key={opt.key}
              className="flex items-start gap-3 p-4 border rounded-lg cursor-pointer transition-all"
              style={{
                borderColor: selected.includes(opt.key) ? '#DC2626' : '#E5E7EB',
                background:  selected.includes(opt.key) ? '#FEF2F2' : 'white',
              }}>
              <input type="checkbox" checked={selected.includes(opt.key)}
                onChange={() => toggle(opt.key)}
                className="mt-0.5 flex-shrink-0" style={{ accentColor: '#DC2626' }} />
              <div>
                <p className="text-sm font-semibold text-red-800">{opt.label}</p>
                <p className="text-xs mt-0.5 text-gray-500">{opt.desc}</p>
              </div>
            </label>
          ))}
        </div>

        {selected.length > 0 && !confirming && (
          <button type="button" onClick={() => setConfirming(true)}
            className="w-full py-3 text-sm font-medium text-white rounded-lg"
            style={{ background: '#DC2626' }}>
            Proceed with Reset ({selected.length} selected)
          </button>
        )}

        {confirming && (
          <div className="p-5 border rounded-lg" style={{ borderColor: '#DC2626', background: '#FEF2F2' }}>
            <p className="text-sm font-semibold text-red-800 mb-1">Final Confirmation</p>
            <p className="text-xs text-red-700 mb-3">
              Type <strong>RESET</strong> to confirm — this cannot be undone:
            </p>
            <input type="text" value={confirmText}
              onChange={e => setConfirmText(e.target.value.toUpperCase())}
              placeholder="Type RESET here" className="input mb-3"
              style={{ borderColor: '#DC2626' }} />
            <div className="flex gap-3">
              <button type="button"
                onClick={() => { setConfirming(false); setConfirmText('') }}
                className="flex-1 py-2.5 text-sm font-medium rounded-lg border"
                style={{ borderColor: '#E5E7EB', color: '#374151', background: 'white' }}>
                Cancel
              </button>
              <button type="button" onClick={handleReset}
                disabled={loading || confirmText !== 'RESET'}
                className="flex-1 py-2.5 text-sm font-medium text-white rounded-lg"
                style={{
                  background: confirmText === 'RESET' && !loading ? '#DC2626' : '#FCA5A5',
                  cursor: confirmText === 'RESET' && !loading ? 'pointer' : 'not-allowed',
                }}>
                {loading ? 'Resetting...' : 'Confirm Reset'}
              </button>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  )
}
