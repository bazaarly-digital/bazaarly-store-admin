'use client'
import { useState, useEffect } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import toast from 'react-hot-toast'
import { Eye, EyeOff } from 'lucide-react'

export default function AdminLoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading] = useState(false)
  const [brandName, setBrandName] = useState('Sai Krishna Silks & Sarees')
  const [brandSubtitle, setBrandSubtitle] = useState('SILKS & SAREES')
  const [logoUrl, setLogoUrl] = useState('')

  useEffect(() => {
    supabase.from('site_config').select('key, value').in('key', ['brand_name', 'brand_subtitle', 'logo_url'])
      .then(({ data }) => {
        if (!data) return
        const cfg: Record<string, string> = {}
        data.forEach((r: any) => { if (r.value) cfg[r.key] = r.value })
        if (cfg.brand_name) setBrandName(cfg.brand_name)
        if (cfg.brand_subtitle) setBrandSubtitle(cfg.brand_subtitle)
        if (cfg.logo_url) setLogoUrl(cfg.logo_url)
      })
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      // Supabase returns a generic error but middleware may have blocked with 429 before this
      // Check if the error message indicates rate limiting
      if (error.message?.includes('rate') || error.status === 429) {
        toast.error('Too many login attempts. Please wait 15 minutes before trying again.')
      } else {
        toast.error(error.message)
      }
      setLoading(false); return
    }

    const { data: profile } = await supabase.from('profiles')
      .select('role, is_blocked')
      .eq('id', data.user.id)
      .maybeSingle()

    if (!profile || !['staff', 'admin', 'manager', 'superadmin'].includes(profile.role)) {
      await supabase.auth.signOut()
      toast.error('Access denied. Admin accounts only.')
      setLoading(false); return
    }

    if (profile.is_blocked) {
      await supabase.auth.signOut()
      toast.error('Your account has been suspended. Contact the superadmin.')
      setLoading(false); return
    }

    window.location.href = '/dashboard'
  }

  const initials = brandName.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase()

  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #1A1A1A 0%, #2C1810 100%)' }}>
      <div className="w-full max-w-sm p-8 bg-white rounded-xl shadow-2xl">
        <div className="text-center mb-8">
          {logoUrl ? (
            <Image src={logoUrl} alt={brandName} width={60} height={60} className="mx-auto mb-3 object-contain" />
          ) : (
            <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-3 text-white font-bold text-lg"
              style={{ background: 'var(--crimson)' }}>{initials}</div>
          )}
          <h1 className="text-2xl font-bold" style={{ color: '#1A1A1A' }}>{brandName}</h1>
          <p className="text-xs text-gray-500 mt-1">{brandSubtitle} — Admin Panel</p>
        </div>
        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="text-xs text-gray-600 mb-1 block">Email</label>
            <input
              type="email" className="input" value={email}
              onChange={e => setEmail(e.target.value)}
              required autoFocus autoComplete="email"
            />
          </div>
          <div>
            <label className="text-xs text-gray-600 mb-1 block">Password</label>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'} className="input pr-10"
                value={password} onChange={e => setPassword(e.target.value)}
                required autoComplete="current-password"
              />
              <button type="button" onClick={() => setShowPass(s => !s)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>
          <button type="submit" disabled={loading} className="btn btn-primary w-full justify-center">
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  )
}
