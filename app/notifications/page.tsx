'use client'
import { useEffect, useState, useRef } from 'react'
import { useConfirm } from '@/components/ui/ConfirmModal'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { Bell, Package, ShoppingBag, RotateCcw, Star, Users, RefreshCw, CheckCheck } from 'lucide-react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { adminWrite } from '@/lib/admin-write'

const ICONS: Record<string, any> = {
  new_order: ShoppingBag, low_stock: Package,
  return_request: RotateCcw, new_review: Star, new_customer: Users,
}
const COLORS: Record<string, string> = {
  new_order: '#8B1A2B', low_stock: '#D97706',
  return_request: '#7C3AED', new_review: '#C9A84C', new_customer: '#3B82F6',
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<any[]>([])
  const [loading, setLoading]             = useState(true)
  const [marking, setMarking]             = useState(false)
  const [clearing, setClearing]           = useState(false)
  const markTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { confirm, ConfirmModal }         = useConfirm()

  const load = async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('admin_notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)
    if (error) toast.error('Failed to load notifications: ' + error.message)
    setNotifications(data || [])
    setLoading(false)

    // Mark all unread as read after 3 seconds — only if the page is still mounted
    // Use a ref so we can cancel if the component unmounts before the timer fires
    if (markTimerRef.current) clearTimeout(markTimerRef.current)
    markTimerRef.current = setTimeout(async () => {
      const unreadIds = (data || []).filter((n: any) => !n.is_read).map((n: any) => n.id)
      if (unreadIds.length === 0) return
      // FIX: single batch update instead of N individual calls
      await supabase.from('admin_notifications').update({ is_read: true }).eq('is_read', false)
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
    }, 3000)
  }

  useEffect(() => {
    load()
    // Real-time subscription — new notifications appear without page reload
    const channel = supabase.channel('admin-notifications')
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'admin_notifications',
      }, payload => {
        setNotifications(prev => [payload.new as any, ...prev])
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
      if (markTimerRef.current) clearTimeout(markTimerRef.current)
    }
  }, [])

  const markRead = async (id: string) => {
    const { ok } = await adminWrite('admin_notifications', 'update', { is_read: true }, { id })
    if (!ok) { toast.error('Failed to mark as read'); return }
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n))
  }

  const markAllRead = async () => {
    setMarking(true)
    const unread = notifications.filter(n => !n.is_read)
    if (unread.length === 0) { setMarking(false); return }
    // FIX: replaced N individual adminWrite calls with a single batch update.
    // Old approach fired one API request per notification — with 50 unread notifications
    // that was 50 sequential round trips. Now we use a single UPDATE with .eq('is_read', false).
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setMarking(false); return }
    await supabase
      .from('admin_notifications')
      .update({ is_read: true })
      .eq('is_read', false)
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
    setMarking(false)
    toast.success('All marked as read')
  }

  const clearAll = async () => {
    setClearing(true)
    const ok = await confirm({
      title: 'Clear All Notifications?',
      message: 'All notifications will be permanently removed. This cannot be undone.',
      confirmLabel: 'Clear All',
      danger: true,
    })
    if (!ok) return
    // Delete without the fake UUID hack
    // Delete all notifications up to this point in time
    // Server route handles bulk delete
    const res = await fetch('/api/clear-notifications', { method: 'POST', headers: { 'Content-Type': 'application/json' } })
    if (!res.ok) { toast.error('Failed to clear notifications'); return }
    setNotifications([])
    toast.success('All notifications cleared')
  }

  const unreadCount = notifications.filter(n => !n.is_read).length

  return (
    <AdminLayout>
      <div className="max-w-3xl">
        <div className="page-header">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Notifications</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              {loading ? 'Loading...' : `${unreadCount > 0 ? `${unreadCount} unread · ` : ''}${notifications.length} total`}
            </p>
          </div>
          <div className="flex gap-2 page-header-actions">
            <button type="button" onClick={load} disabled={loading}
              className="btn btn-secondary flex items-center gap-2">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            {unreadCount > 0 && (
              <button type="button" onClick={markAllRead}
                disabled={marking || loading}
                className="btn btn-secondary flex items-center gap-2 disabled:opacity-50">
                <CheckCheck size={13} /> {marking ? 'Marking...' : 'Mark All Read'}
              </button>
            )}
            {notifications.length > 0 && (
              <button type="button" onClick={clearAll}
                disabled={clearing || loading}
                className="btn btn-secondary text-xs disabled:opacity-50">
                {clearing ? 'Clearing...' : 'Clear All'}
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="space-y-2">
            {[1,2,3,4].map(i => <div key={i} className="skeleton h-20 rounded-xl" />)}
          </div>
        ) : notifications.length === 0 ? (
          <div className="card p-16 text-center">
            <Bell size={40} className="mx-auto mb-3 text-gray-200" />
            <p className="text-gray-400 text-sm">No notifications yet</p>
          </div>
        ) : (
          <div className="space-y-2">
            {notifications.map(n => {
              const Icon  = ICONS[n.type] || Bell
              const color = COLORS[n.type] || '#6B7280'
              const href  = n.reference_type === 'order'   ? `/orders/${n.reference_id}`
                          : n.reference_type === 'product' ? `/products/${n.reference_id}`
                          : n.reference_type === 'stock'   ? '/stock'
                          : n.type === 'low_stock'          ? '/stock'
                          : null
              return (
                <div key={n.id}
                  className={`card p-4 flex items-start gap-4 transition-all cursor-default ${!n.is_read ? 'border-l-4' : ''}`}
                  style={{
                    borderLeftColor: !n.is_read ? color : undefined,
                    background: !n.is_read ? '#FAFAFA' : 'white',
                  }}
                  onClick={() => !n.is_read && markRead(n.id)}>
                  <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0"
                    style={{ background: color + '18' }}>
                    <Icon size={18} style={{ color }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <p className="font-semibold text-gray-900 text-sm">{n.title}</p>
                          {!n.is_read && (
                            <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
                          )}
                        </div>
                        <p className="text-sm text-gray-600">{n.message}</p>
                      </div>
                      <p className="text-xs text-gray-400 flex-shrink-0 whitespace-nowrap">
                        {new Date(n.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric', month: 'short',
                          hour: '2-digit', minute: '2-digit',
                        })}
                      </p>
                    </div>
                    {href && (
                      <Link href={href} className="text-xs font-medium mt-1.5 inline-block"
                        style={{ color }} onClick={e => e.stopPropagation()}>
                        View Details →
                      </Link>
                    )}
                  </div>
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
