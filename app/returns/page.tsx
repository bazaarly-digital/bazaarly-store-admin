'use client'
import { useEffect, useState } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import toast from 'react-hot-toast'
import { useConfirm } from '@/components/ui/ConfirmModal'
import { Package, CheckCircle, XCircle, Clock, RefreshCw } from 'lucide-react'
import Link from 'next/link'

type TabType = 'pending' | 'approved' | 'rejected'

const TAB_STATUS: Record<TabType, string> = {
  pending:  'return_requested',
  approved: 'return_approved',
  rejected: 'return_rejected',
}

const TAB_COLOR: Record<TabType, string> = {
  pending:  '#7C3AED',
  approved: '#059669',
  rejected: '#DC2626',
}

export default function ReturnsPage() {
  const [tab, setTab] = useState<TabType>('pending')
  const [returns, setReturns] = useState<any[]>([])
  const [counts, setCounts] = useState<Record<TabType, number>>({ pending: 0, approved: 0, rejected: 0 })
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState<string | null>(null)
  const { confirm, ConfirmModal } = useConfirm()

  const loadCounts = async () => {
    const [p, a, r] = await Promise.all([
      supabase.from('orders').select('*', { count: 'exact', head: true }).eq('status', 'return_requested'),
      supabase.from('orders').select('*', { count: 'exact', head: true }).eq('status', 'return_approved'),
      supabase.from('orders').select('*', { count: 'exact', head: true }).eq('status', 'return_rejected'),
    ])
    setCounts({ pending: p.count || 0, approved: a.count || 0, rejected: r.count || 0 })
  }

  const loadTab = async (t: TabType) => {
    setLoading(true)
    const { data, error } = await supabase
      .from('orders')
      .select('id, order_number, total_amount, status, return_reason, created_at, updated_at, profiles(full_name, email, phone), order_items(product_id, product_name, colour, quantity)')
      .eq('status', TAB_STATUS[t])
      .order('updated_at', { ascending: false })
      .limit(50)
    if (error) {
      toast.error('Failed to load returns: ' + error.message)
    } else {
      setReturns(data || [])
    }
    setLoading(false)
  }

  useEffect(() => {
    loadCounts()
    loadTab(tab)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleTabChange = (t: TabType) => {
    setTab(t)
    loadTab(t)
  }

  const update = async (id: string, newStatus: string, orderRef: string) => {
    // FIX (BUG-3): Three spinner-stuck bugs fixed:
    // A) setUpdating(id) was before confirm dialog — spinner showed while user was deciding.
    // B) User cancels → early return WITHOUT setUpdating(null) → spinner stuck forever.
    // C) API error → early return WITHOUT setUpdating(null) → spinner stuck forever.
    const isApprove = newStatus === 'return_approved'
    const ok = await confirm({
      title: isApprove ? 'Approve Return?' : 'Reject Return?',
      message: isApprove
        ? `Approve return for ${orderRef}? Stock will need to be manually restored after item is received.`
        : `Reject return for ${orderRef}? This decision will be shown to the customer.`,
      confirmLabel: isApprove ? 'Approve' : 'Reject',
      danger: !isApprove,
    })
    if (!ok) return  // User cancelled — setUpdating never called, nothing to clear

    setUpdating(id)  // Only start spinner AFTER user confirms
    try {
    const res = await fetch('/api/update-order-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: id, fields: { status: newStatus } }),
    })
    if (!res.ok) { const d = await res.json(); toast.error('Update failed: ' + (d.error || 'Unknown error')); return }

    // Restore stock automatically when return is approved
    if (isApprove) {
      try {
        const returnOrder = returns.find(r => r.id === id)
        const orderItems = returnOrder?.order_items || []
        if (orderItems.length > 0) {
          const { data: cfgData } = await supabase.from('site_config').select('value').eq('key', 'setup_internal_api_secret').maybeSingle()
          const secret = (cfgData as any)?.value || ''
          const { data: sfData } = await supabase.from('site_config').select('value').eq('key', 'setup_site_url').maybeSingle()
          const sfUrl = (sfData as any)?.value || ''
          if (sfUrl && secret) {
            const res = await fetch(`${sfUrl}/api/update-stock`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-internal-secret': secret },
              body: JSON.stringify({
                type: 'restore',
                items: orderItems.map((i: any) => ({ product_id: i.product_id, colour: i.colour, quantity: i.quantity })),
              }),
            })
            if (res.ok) toast.success('Return approved & stock restored ✓')
            else toast.success('Return approved (stock restore may need manual update)')
          } else {
            toast.success('Return approved (configure site URL in Config to auto-restore stock)')
          }
        } else {
          toast.success('Return approved')
        }
      } catch {
        toast.success('Return approved (stock restore failed — check manually)')
      }
    } else {
      toast.success('Return rejected')
    }

    // Send customer email notification for approve/reject
    try {
      const returnOrder = returns.find(r => r.id === id)
      const customerEmail = returnOrder?.profiles?.email
      if (customerEmail) {
        const { data: sfData } = await supabase.from('site_config').select('value').eq('key', 'setup_site_url').maybeSingle()
        const sfUrl = (sfData as any)?.value || ''
        if (sfUrl) {
          fetch(`${sfUrl}/api/send-email`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'order_status_update',
              customerEmail,
              newStatus,
              order: {
                id,
                order_number: returnOrder?.order_number || '',
                total_amount: returnOrder?.total_amount || 0,
              },
            }),
          }).catch(() => {})
        }
      }
    } catch {}

    // Remove from current tab list and refresh counts
    setReturns(prev => prev.filter(r => r.id !== id))
    loadCounts()
    } finally {
      setUpdating(null)  // Always clear spinner, even on error
    }
  }

  const refresh = () => {
    loadCounts()
    loadTab(tab)
  }

  return (
    <AdminLayout>
      <div className="max-w-4xl">
        <div className="page-header">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Returns</h1>
            <p className="text-sm text-gray-500 mt-0.5">Manage customer return requests</p>
          </div>
          <button type="button" onClick={refresh} disabled={loading}
            className="btn btn-secondary flex items-center gap-2">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mb-5 border-b" style={{ borderColor: '#E5E7EB' }}>
          {([
            { key: 'pending',  label: 'Pending',  icon: Clock },
            { key: 'approved', label: 'Approved', icon: CheckCircle },
            { key: 'rejected', label: 'Rejected', icon: XCircle },
          ] as { key: TabType; label: string; icon: any }[]).map(({ key, label, icon: Icon }) => (
            <button key={key} type="button"
              onClick={() => handleTabChange(key)}
              className="flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px"
              style={{
                borderBottomColor: tab === key ? TAB_COLOR[key] : 'transparent',
                color: tab === key ? TAB_COLOR[key] : '#6B7280',
              }}>
              <Icon size={14} />
              {label}
              {counts[key] > 0 && (
                <span className="text-xs px-1.5 py-0.5 rounded-full font-semibold"
                  style={{ background: tab === key ? TAB_COLOR[key] + '20' : '#F3F4F6', color: tab === key ? TAB_COLOR[key] : '#6B7280' }}>
                  {counts[key]}
                </span>
              )}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1,2,3].map(i => <div key={i} className="skeleton h-40 rounded-xl" />)}
          </div>
        ) : returns.length === 0 ? (
          <div className="card p-12 text-center">
            <Package size={32} className="mx-auto mb-3 text-gray-200" />
            <p className="text-sm text-gray-400">
              No {tab} return requests
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {returns.map(r => {
              const orderRef = r.order_number || `#${r.id.slice(0, 8).toUpperCase()}`
              const dateLabel = r.updated_at
                ? new Date(r.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                : r.created_at
                  ? new Date(r.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                  : '—'
              return (
                <div key={r.id} className="card p-5 border-l-4"
                  style={{ borderLeftColor: TAB_COLOR[tab] }}>
                  <div className="flex items-start justify-between mb-3 flex-wrap gap-2">
                    <div>
                      <Link href={`/orders/${r.id}`}
                        className="font-mono font-semibold hover:underline"
                        style={{ color: 'var(--crimson)' }}>
                        {orderRef}
                      </Link>
                      <p className="font-medium text-gray-900">{r.profiles?.full_name || '—'}</p>
                      <p className="text-xs text-gray-500">{r.profiles?.phone || r.profiles?.email || ''}</p>
                      <p className="text-sm font-semibold mt-1" style={{ color: 'var(--crimson)' }}>
                        ₹{Number(r.total_amount).toLocaleString('en-IN')}
                      </p>
                    </div>
                    <p className="text-xs text-gray-400 flex-shrink-0">{dateLabel}</p>
                  </div>

                  {r.order_items?.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-3">
                      {r.order_items.map((item: any, i: number) => (
                        <span key={i} className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">
                          {item.product_name} ({item.colour}) × {item.quantity}
                        </span>
                      ))}
                    </div>
                  )}

                  {r.return_reason && (
                    <div className="p-3 rounded text-sm mb-4" style={{ background: '#F5F3FF', color: '#4C1D95' }}>
                      <p className="font-medium mb-1">Return Reason:</p>
                      <p>{r.return_reason}</p>
                    </div>
                  )}

                  {tab === 'pending' && (
                    <div className="flex gap-3 flex-wrap">
                      <button type="button"
                        onClick={() => update(r.id, 'return_approved', orderRef)}
                        disabled={updating === r.id}
                        className="btn btn-primary flex items-center gap-2 disabled:opacity-50">
                        {updating === r.id ? <><span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" /> Approving...</> : <><CheckCircle size={14} /> Approve Return</>}
                      </button>
                      <button type="button"
                        onClick={() => update(r.id, 'return_rejected', orderRef)}
                        disabled={updating === r.id}
                        className="btn flex items-center gap-2 disabled:opacity-50"
                        style={{ background: '#DC2626', color: 'white' }}>
                        {updating === r.id ? 'Processing...' : <><XCircle size={14} /> Reject Return</>}
                      </button>
                    </div>
                  )}

                  {tab === 'approved' && (
                    <div className="flex items-center gap-2 text-sm" style={{ color: '#059669' }}>
                      <CheckCircle size={14} />
                      Approved — awaiting item receipt. Update to Refunded in the order page once processed.
                      <Link href={`/orders/${r.id}`} className="font-medium underline ml-1">Open Order</Link>
                    </div>
                  )}

                  {tab === 'rejected' && (
                    <div className="flex items-center gap-2 text-sm text-gray-500">
                      <XCircle size={14} className="text-red-400" />
                      Return rejected. Customer has been notified.
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
      {ConfirmModal}
    </AdminLayout>
  )
}
