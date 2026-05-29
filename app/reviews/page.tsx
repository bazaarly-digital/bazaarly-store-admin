'use client'
import { useEffect, useState, useCallback } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { Star, Check, X, RefreshCw } from 'lucide-react'
import toast from 'react-hot-toast'
import { adminWrite } from '@/lib/admin-write'
import { useConfirm } from '@/components/ui/ConfirmModal'

// Defined outside component — no re-creation on parent renders
const StarRating = ({ rating }: { rating: number }) => (
  <div className="flex gap-0.5">
    {Array.from({ length: 5 }).map((_, i) => (
      <Star key={i} size={14}
        fill={i < rating ? '#C9A84C' : 'none'}
        stroke={i < rating ? '#C9A84C' : '#D1D5DB'} />
    ))}
  </div>
)

type TabType = 'pending' | 'approved'

export default function ReviewsPage() {
  const [reviews, setReviews]   = useState<any[]>([])
  const [loading, setLoading]   = useState(true)
  const [approving, setApproving] = useState<string | null>(null)
  const [deleting, setDeleting]   = useState<string | null>(null)
  const [tab, setTab]           = useState<TabType>('pending')
  const [counts, setCounts]     = useState<Record<TabType, number>>({ pending: 0, approved: 0 })
  const { confirm, ConfirmModal } = useConfirm()

  const loadCounts = async () => {
    const [p, a] = await Promise.all([
      supabase.from('reviews').select('*', { count: 'exact', head: true }).eq('is_approved', false),
      supabase.from('reviews').select('*', { count: 'exact', head: true }).eq('is_approved', true),
    ])
    setCounts({ pending: p.count || 0, approved: a.count || 0 })
  }

  // useCallback ensures load is stable — safe to call inside useEffect
  const load = useCallback(async (t: TabType) => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('reviews')
        .select('id, rating, comment, created_at, is_approved, is_verified_purchase, profiles(full_name, email), products(name, slug)')
        .eq('is_approved', t === 'approved')
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) throw new Error(error.message)
      setReviews(data || [])
    } catch (e: any) {
      toast.error('Failed to load reviews: ' + e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadCounts()
    load(tab)
  }, [tab, load])

  const syncProductRating = async (productId: string) => {
    // Recalculate average_rating and review_count from approved reviews
    const { data } = await supabase
      .from('reviews')
      .select('rating')
      .eq('product_id', productId)
      .eq('is_approved', true)
    if (!data) return
    const count = data.length
    const avg = count > 0 ? Math.round((data.reduce((s: number, r: any) => s + r.rating, 0) / count) * 10) / 10 : 0
    await adminWrite('products', 'update', { average_rating: avg, review_count: count }, { id: productId })
  }

  const approve = async (id: string) => {
    const review = reviews.find(r => r.id === id)
    setApproving(id)
    const { ok: approveOk, error: approveErr } = await adminWrite('reviews', 'update', { is_approved: true }, { id })
    if (!approveOk) { toast.error('Failed to approve: ' + approveErr); setApproving(null); return }
    setReviews(prev => prev.filter(r => r.id !== id))
    setCounts(prev => ({ ...prev, pending: Math.max(0, prev.pending - 1), approved: prev.approved + 1 }))
    // Sync product rating
    if (review?.products?.slug) {
      const { data: prod } = await supabase.from('products').select('id').eq('slug', review.products.slug).maybeSingle()
      if (prod?.id) syncProductRating(prod.id).catch(() => {})
    }
    toast.success('Review approved — now visible on storefront')
    setApproving(null)
  }

  const del = async (id: string, productName: string) => {
    const review = reviews.find(r => r.id === id)
    const ok = await confirm({
      title: 'Delete Review',
      message: `Permanently delete this review for "${productName}"? This cannot be undone.`,
      confirmLabel: 'Delete Review',
      danger: true,
    })
    if (!ok) return
    setDeleting(id)
    const { ok: delOk, error: delErr } = await adminWrite('reviews', 'delete', undefined, { id })
    if (!delOk) { toast.error('Failed to delete: ' + delErr); setDeleting(null); return }
    setReviews(prev => prev.filter(r => r.id !== id))
    setCounts(prev => ({
      ...prev,
      pending:  tab === 'pending'  ? Math.max(0, prev.pending  - 1) : prev.pending,
      approved: tab === 'approved' ? Math.max(0, prev.approved - 1) : prev.approved,
    }))
    // Sync product rating if an approved review was deleted
    if (tab === 'approved' && review?.products?.slug) {
      const { data: prod } = await supabase.from('products').select('id').eq('slug', review.products.slug).maybeSingle()
      if (prod?.id) syncProductRating(prod.id).catch(() => {})
    }
    toast.success('Review deleted')
    setDeleting(null)
  }

  return (
    <AdminLayout>
      <div className="max-w-4xl">
        <div className="page-header">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Reviews</h1>
            <p className="text-sm text-gray-500 mt-0.5">Moderate customer reviews before they go live</p>
          </div>
          <button type="button" onClick={() => { loadCounts(); load(tab) }}
            disabled={loading} className="btn btn-secondary flex items-center gap-2">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        {/* Tabs with counts */}
        <div className="flex gap-0 mb-6 border-b border-gray-200">
          {([
            { key: 'pending',  label: 'Pending Approval' },
            { key: 'approved', label: 'Approved'         },
          ] as { key: TabType; label: string }[]).map(({ key, label }) => (
            <button key={key} type="button" onClick={() => setTab(key)}
              className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px"
              style={{
                borderBottomColor: tab === key ? 'var(--crimson)' : 'transparent',
                color: tab === key ? 'var(--crimson)' : '#6B7280',
              }}>
              {label}
              {counts[key] > 0 && (
                <span className="text-xs px-1.5 py-0.5 rounded-full font-semibold"
                  style={{
                    background: tab === key ? '#FEF2F2' : '#F3F4F6',
                    color: tab === key ? 'var(--crimson)' : '#6B7280',
                  }}>
                  {counts[key]}
                </span>
              )}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1,2,3].map(i => <div key={i} className="skeleton h-32 rounded-xl" />)}
          </div>
        ) : reviews.length === 0 ? (
          <div className="card p-12 text-center text-sm text-gray-400">
            {tab === 'pending' ? 'No reviews pending — all caught up!' : 'No approved reviews yet'}
          </div>
        ) : (
          <div className="space-y-4">
            {reviews.map(r => (
              <div key={r.id} className="card p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide mb-1"
                      style={{ color: 'var(--crimson)' }}>
                      {r.products?.name || 'Unknown Product'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <p className="text-sm font-medium text-gray-900">
                        {r.profiles?.full_name || 'Anonymous'}
                      </p>
                      {r.profiles?.email && (
                        <p className="text-xs text-gray-400 hidden sm:block">{r.profiles?.email}</p>
                      )}
                      {(r as any).is_verified_purchase && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700 bg-green-50 px-2 py-0.5 rounded-full border border-green-200">
                          ✓ Verified Purchase
                        </span>
                      )}
                    </div>
                    <StarRating rating={r.rating} />
                    {r.comment && (
                      <p className="text-sm text-gray-700 mt-2 leading-relaxed">{r.comment}</p>
                    )}
                    <p className="text-xs text-gray-400 mt-2">
                      {new Date(r.created_at).toLocaleDateString('en-IN', {
                        day:'numeric', month:'short', year:'numeric',
                        hour:'2-digit', minute:'2-digit',
                      })}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2 flex-shrink-0">
                    {tab === 'pending' && (
                      <button type="button" onClick={() => approve(r.id)}
                        disabled={approving === r.id || deleting === r.id}
                        className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white rounded disabled:opacity-50"
                        style={{ background: '#16A34A' }}>
                        {approving === r.id ? <><span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" /> Approving...</> : <><Check size={13} /> Approve</>}
                      </button>
                    )}
                    <button type="button"
                      onClick={() => del(r.id, r.products?.name || 'Unknown')}
                      disabled={approving === r.id || deleting === r.id}
                      className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white rounded disabled:opacity-50"
                      style={{ background: '#DC2626' }}>
                      {deleting === r.id ? <><span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" /> Deleting...</> : <><X size={13} /> Delete</>}
                    </button>
                  </div>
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
