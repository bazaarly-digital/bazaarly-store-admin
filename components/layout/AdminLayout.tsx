'use client'
import React from 'react'
import { useEffect, useState } from 'react'
import Sidebar from './Sidebar'
import BazaarlyNotice from './BazaarlyNotice'
import { supabase } from '@/lib/supabase'
import { usePathname } from 'next/navigation'

interface EBState { hasError: boolean; message: string }
class ErrorBoundary extends React.Component<React.PropsWithChildren, EBState> {
  // Explicit declarations satisfy TypeScript when React types aren't globally available
  state: EBState = { hasError: false, message: '' }
  setState!: (state: EBState) => void
  props!: React.PropsWithChildren

  constructor(props: React.PropsWithChildren) {
    super(props)
  }
  static getDerivedStateFromError(error: Error): EBState {
    return { hasError: true, message: error.message }
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Admin panel error:', error, info)
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem', fontFamily: 'sans-serif' }}>
          <div style={{ textAlign: 'center', maxWidth: 400 }}>
            <div style={{ fontSize: 40, marginBottom: '1rem' }}>⚠️</div>
            <h2 style={{ marginBottom: '.5rem', color: '#1A1A1A' }}>Something went wrong</h2>
            <p style={{ color: '#6B7280', fontSize: 14, marginBottom: '1.5rem' }}>{this.state.message || 'An unexpected error occurred.'}</p>
            <button
              onClick={() => { this.setState({ hasError: false, message: '' }); window.location.reload() }}
              style={{ background: '#8B1A2B', color: 'white', border: 'none', borderRadius: 6, padding: '8px 20px', cursor: 'pointer', fontSize: 14 }}>
              Reload page
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function MobileTopBar({ unreadCount }: { unreadCount: number }) {
  const pathname = usePathname()
  const label = pathname === '/dashboard' ? 'Dashboard'
    : pathname.startsWith('/orders') ? 'Orders'
    : pathname.startsWith('/products') ? 'Products'
    : pathname.startsWith('/customers') ? 'Customers'
    : pathname.startsWith('/categories') ? 'Categories'
    : pathname.startsWith('/coupons') ? 'Coupons'
    : pathname.startsWith('/banners') ? 'Banners'
    : pathname.startsWith('/returns') ? 'Returns'
    : pathname.startsWith('/reviews') ? 'Reviews'
    : pathname.startsWith('/stock') ? 'Stock'
    : pathname.startsWith('/staff') ? 'Staff'
    : pathname.startsWith('/permissions') ? 'Permissions'
    : pathname.startsWith('/notifications') ? 'Notifications'
    : pathname.startsWith('/config') ? 'Config'
    : pathname.startsWith('/setup') ? 'Setup'
    : pathname.startsWith('/pages') ? 'Pages'
    : pathname.startsWith('/reset') ? 'Reset Data'
    : pathname.startsWith('/lookbook') ? 'Lookbook'
    : pathname.startsWith('/occasions') ? 'Occasions'
    : pathname.startsWith('/weavers') ? 'Weavers'
    : pathname.startsWith('/fabric-guide') ? 'Fabric Guide'
    : pathname.startsWith('/flash-sales') ? 'Flash Sales'
    : pathname.startsWith('/catalogue-app') ? 'Catalogue App'
    : pathname.startsWith('/catalogue-leads') ? 'Catalogue Enquiries'
    : 'Admin Panel'
  return (
    <div className="md:hidden h-14 flex items-center pl-14 pr-4 border-b sticky top-0 z-30 bg-white shadow-sm"
      style={{ borderColor: '#E5E7EB' }}>
      <div className="w-10 flex-shrink-0" />
      <p className="text-sm font-semibold text-gray-800 flex-1 text-center">{label}</p>
      {unreadCount > 0 && (
        <span className="w-6 h-6 rounded-full bg-red-500 text-white flex items-center justify-center text-xs font-bold flex-shrink-0">
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      )}
    </div>
  )
}

export default function AdminLayout({ children }: React.PropsWithChildren) {
  const [unreadCount, setUnreadCount] = useState(0)

  useEffect(() => {
    const load = async () => {
      const { count } = await supabase.from('admin_notifications')
        .select('*', { count: 'exact', head: true }).eq('is_read', false)
      setUnreadCount(count || 0)
    }
    load()
    const channel = supabase.channel('notifications')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'admin_notifications' }, () => load())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  return (
    <ErrorBoundary>
      <div className="flex min-h-screen">
        <Sidebar unreadCount={unreadCount} />
        <main className="flex-1 overflow-x-hidden min-w-0">
          <MobileTopBar unreadCount={unreadCount} />
          <div className="p-3 sm:p-4 md:p-6 lg:p-8"><BazaarlyNotice />{children}</div>
        </main>
      </div>
    </ErrorBoundary>
  )
}
