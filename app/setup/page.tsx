'use client'
import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import { adminWrite } from '@/lib/admin-write'
import toast from 'react-hot-toast'
import { SHOP_TYPE, SHOP_TYPES, SHOP_PRESETS, SHOP_PROFILE } from '@/lib/shop-text'
import {
  STEPS, Cfg, LAUNCH_KEY, PROGRESS_KEY, readProgress, isComingSoon, validateStep, passwordProblem,
  cleanForSave, suggestShortName, normaliseIndianMobile, POLICY_PAGES, PolicyKey, policyTemplate,
  policyTitle, htmlText, stepsBeforeGoLive, hasLiveKeys, liveKeyProblems, isBazaarlyHelper, pickupPincodeOf,
} from '@/lib/setup'
import {
  Check, CheckCircle, Circle, Loader2, Eye, EyeOff, ChevronLeft, ChevronRight, Upload,
  AlertTriangle, Copy, ExternalLink, Store, Lock, Info, Rocket,
} from 'lucide-react'

const ADMIN_ROLES = ['superadmin', 'admin', 'manager']
const DEFAULT_COLORS: Cfg = {
  color_primary: SHOP_PROFILE.palette.primary, color_accent: SHOP_PROFILE.palette.accent,
  color_background: SHOP_PROFILE.palette.background, color_page_bg: SHOP_PROFILE.palette.pageBg,
}
// Sensible starting values for empty fields (the owner can change all of them)
const STARTING_VALUES: Cfg = {
  ...DEFAULT_COLORS,
  contact_hours: 'Mon–Sat: 10:00 AM – 7:00 PM',
  estimated_delivery_days: '5-7',
  return_window_days: '7',
  default_gst_rate: String(SHOP_PROFILE.defaultGstRate),
}
const preset: any = SHOP_PRESETS[SHOP_TYPE]

// ── Small building blocks (outside the page so inputs keep focus) ──
function Field({ label, hint, error, required, children }: {
  label: string; hint?: React.ReactNode; error?: string; required?: boolean; children: React.ReactNode
}) {
  return (
    <div>
      <label className="text-sm font-medium text-gray-800 mb-1 block">
        {label}{required && <span className="text-red-600 ml-0.5">*</span>}
      </label>
      {children}
      {error ? <p className="text-xs text-red-600 mt-1" role="alert">{error}</p>
        : hint ? <p className="text-xs text-gray-500 mt-1">{hint}</p> : null}
    </div>
  )
}

function Text({ k, d, set, err, placeholder, type = 'text', inputMode }: {
  k: string; d: Cfg; set: (k: string, v: string) => void; err: Record<string, string>
  placeholder?: string; type?: string; inputMode?: 'numeric' | 'decimal' | 'email' | 'tel' | 'url'
}) {
  return (
    <input className="input w-full" type={type} inputMode={inputMode} aria-label={k} name={k}
      value={d[k] || ''} placeholder={placeholder} onChange={e => set(k, e.target.value)}
      style={{ borderColor: err[k] ? '#DC2626' : undefined }} />
  )
}

function Secret({ k, d, set, err, placeholder }: {
  k: string; d: Cfg; set: (k: string, v: string) => void; err: Record<string, string>; placeholder?: string
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input className="input w-full pr-10" type={show ? 'text' : 'password'} aria-label={k} name={k}
        value={d[k] || ''} placeholder={placeholder} autoComplete="new-password"
        onChange={e => set(k, e.target.value)} style={{ borderColor: err[k] ? '#DC2626' : undefined }} />
      <button type="button" tabIndex={-1} onClick={() => setShow(s => !s)} aria-label={show ? 'Hide' : 'Show'}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
        {show ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  )
}

function Note({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'warn' | 'ok' }) {
  const s = tone === 'warn' ? { bg: '#FFFBEB', bd: '#FDE68A', fg: '#92400E' }
    : tone === 'ok' ? { bg: '#F0FDF4', bd: '#BBF7D0', fg: '#166534' }
    : { bg: '#F8FAFC', bd: '#E2E8F0', fg: '#334155' }
  return (
    <div className="rounded-lg p-3 text-xs flex gap-2 items-start" style={{ background: s.bg, border: `1px solid ${s.bd}`, color: s.fg }}>
      {tone === 'warn' ? <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" /> : tone === 'ok' ? <CheckCircle size={14} className="flex-shrink-0 mt-0.5" /> : <Info size={14} className="flex-shrink-0 mt-0.5" />}
      <div>{children}</div>
    </div>
  )
}

function CopyText({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-2 bg-gray-100 rounded px-2 py-1 font-mono text-xs break-all">
      {text}
      <button type="button" aria-label="Copy" className="text-gray-500 hover:text-gray-800"
        onClick={() => { navigator.clipboard.writeText(text); toast.success('Copied') }}><Copy size={12} /></button>
    </span>
  )
}

type TestState = 'idle' | 'testing' | 'ok' | 'fail'

// ── The page ───────────────────────────────────────────────────────
function SetupInner() {
  const router = useRouter()
  const params = useSearchParams()
  const [loading, setLoading] = useState(true)
  const [allowed, setAllowed] = useState(false)
  const [role, setRole] = useState('')
  const [myId, setMyId] = useState('')
  const [saved, setSaved] = useState<Cfg>({})     // what is in the database
  const [d, setD] = useState<Cfg>({})             // what is on screen
  const [stepIdx, setStepIdx] = useState(0)
  const [err, setErr] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [pw, setPw] = useState({ a: '', b: '' })
  const [rzTest, setRzTest] = useState<{ state: TestState; keys: string; msg?: string }>({ state: 'idle', keys: '' })
  const [srTest, setSrTest] = useState<{ state: TestState; keys: string; msg?: string }>({ state: 'idle', keys: '' })
  const [uploading, setUploading] = useState(false)
  const [team, setTeam] = useState<{ id: string; email: string; full_name: string; role: string }[]>([])
  const [policyOpen, setPolicyOpen] = useState<PolicyKey | null>(null)
  // Go live screen
  const [live, setLive] = useState({ keyId: '', secret: '', webhook: '' })
  const [liveTest, setLiveTest] = useState<{ state: TestState; keys: string; msg?: string }>({ state: 'idle', keys: '' })
  const [changeLiveKeys, setChangeLiveKeys] = useState(false)
  const [removeIds, setRemoveIds] = useState<string[]>([])

  const step = STEPS[stepIdx]
  const progress = readProgress(saved)
  const set = (k: string, v: string) => { setD(p => ({ ...p, [k]: v })); setErr(e => { const n = { ...e }; delete n[k]; return n }) }

  // ── Load everything once ──
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.replace('/login?redirect=/setup'); return }
      setMyId(user.id)
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
      const r = profile?.role || ''
      setRole(r)
      if (!ADMIN_ROLES.includes(r)) { setLoading(false); return }
      setAllowed(true)
      const [{ data: rows, error }, { data: staff }] = await Promise.all([
        supabase.from('site_config').select('key,value'),
        supabase.from('profiles').select('id, email, full_name, role').in('role', ['staff', 'manager', 'admin', 'superadmin']).order('created_at'),
      ])
      if (error) { toast.error('Could not load settings: ' + error.message); setLoading(false); return }
      const c: Cfg = {}
      rows?.forEach((x: any) => { c[x.key] = x.value ?? '' })
      setSaved(c)
      const draft: Cfg = { ...c }
      for (const [k, v] of Object.entries(STARTING_VALUES)) if (!draft[k]) draft[k] = v
      setD(draft)
      setTeam((staff as any[]) || [])
      setRemoveIds(((staff as any[]) || []).filter(m => m.id !== user.id && isBazaarlyHelper(m.email)).map(m => m.id))
      const p = readProgress(c)
      const wanted = STEPS.findIndex(s => s.id === params.get('step'))
      const firstOpen = STEPS.findIndex(s => s.id !== 'review' && !p.done.includes(s.id))
      setStepIdx(wanted >= 0 ? wanted : firstOpen >= 0 ? firstOpen : STEPS.length - 1)
      setLoading(false)
    })()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const goto = (i: number) => {
    setErr({}); setStepIdx(i)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // ── Save one step: settings + "done" mark, in one request ──
  const writeRows = async (values: Cfg, doneId?: string, extraProgress?: Partial<{ finished: boolean }>) => {
    const p = readProgress(saved)
    const done = doneId && !p.done.includes(doneId) ? [...p.done, doneId] : p.done
    const nextProgress = JSON.stringify({ done, finished: extraProgress?.finished ?? p.finished })
    const now = new Date().toISOString()
    const rows = [...Object.entries(values), [PROGRESS_KEY, nextProgress]]
      .map(([key, value]) => ({ key, value, updated_at: now }))
    const res = await adminWrite('site_config', 'upsert', rows, { conflict: 'key' })
    if (!res.ok) { toast.error('Could not save: ' + (res.error || 'please try again')); return false }
    setSaved(s => ({ ...s, ...values, [PROGRESS_KEY]: nextProgress }))
    return true
  }

  const next = () => goto(Math.min(stepIdx + 1, STEPS.length - 1))

  const saveAndContinue = async () => {
    if (saving) return
    setSaving(true)
    try {
      if (step.id === 'password') {
        const problem = passwordProblem(pw.a, pw.b)
        if (problem) { setErr({ password: problem }); return }
        const { error } = await supabase.auth.updateUser({ password: pw.a })
        if (error) { setErr({ password: error.message }); return }
        if (await writeRows({}, 'password')) { setPw({ a: '', b: '' }); toast.success('Password changed'); next() }
        return
      }
      const problems = validateStep(step.id, d)
      if (step.id === 'payments' && !problems.setup_razorpay_key_id && !problems.setup_razorpay_key_secret) {
        const keys = `${d.setup_razorpay_key_id.trim()}|${d.setup_razorpay_key_secret.trim()}`
        const unchanged = keys === `${(saved.setup_razorpay_key_id || '').trim()}|${(saved.setup_razorpay_key_secret || '').trim()}` && progress.done.includes('payments')
        if (!unchanged && !(rzTest.state === 'ok' && rzTest.keys === keys))
          problems.razorpay_test = 'Press "Test connection" to check these keys before continuing'
      }
      if (step.id === 'shiprocket' && d.shiprocket_email?.trim() && d.setup_shiprocket_password?.trim() && !problems.shiprocket_email) {
        const keys = `${d.shiprocket_email.trim()}|${d.setup_shiprocket_password.trim()}`
        const unchanged = keys === `${(saved.shiprocket_email || '').trim()}|${(saved.setup_shiprocket_password || '').trim()}`
        if (!unchanged && !(srTest.state === 'ok' && srTest.keys === keys))
          problems.shiprocket_test = 'Press "Test connection" to check these details, or clear both boxes to skip'
      }
      if (Object.keys(problems).length) {
        setErr(problems)
        toast.error('Please fix the highlighted boxes')
        const first = Object.keys(problems)[0]
        document.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
        return
      }
      const values = cleanForSave(step.id, d)
      if (step.id === 'policies') {
        for (const pg of POLICY_PAGES)
          if (htmlText(values[pg.key]) && !(saved[pg.titleKey] || '').trim()) values[pg.titleKey] = policyTitle(pg.key)
      }
      if (await writeRows(values, step.id)) {
        setD(p => ({ ...p, ...values }))
        toast.success('Saved')
        next()
      }
    } finally { setSaving(false) }
  }

  const skipShiprocket = async () => {
    setSaving(true)
    try { if (await writeRows({}, 'shiprocket')) next() } finally { setSaving(false) }
  }

  // ── Connection tests (same checks as the Config page) ──
  const testRazorpay = async () => {
    const keyId = (d.setup_razorpay_key_id || '').trim(), keySecret = (d.setup_razorpay_key_secret || '').trim()
    const v = validateStep('payments', d)
    if (v.setup_razorpay_key_id || v.setup_razorpay_key_secret) { setErr(e => ({ ...e, ...v })); return }
    setRzTest({ state: 'testing', keys: '' })
    try {
      const res = await fetch('/api/test-razorpay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keyId, keySecret }) })
      const data = await res.json()
      setRzTest({ state: data.ok ? 'ok' : 'fail', keys: `${keyId}|${keySecret}`, msg: data.ok ? undefined : (data.error || 'Razorpay did not accept these keys') })
      setErr(e => { const n = { ...e }; delete n.razorpay_test; return n })
    } catch { setRzTest({ state: 'fail', keys: '', msg: 'Could not reach Razorpay. Check the internet connection and try again.' }) }
  }
  const testShiprocket = async () => {
    const email = (d.shiprocket_email || '').trim(), password = (d.setup_shiprocket_password || '').trim()
    if (!email || !password) { setErr(e => ({ ...e, shiprocket_email: email ? '' : 'Required', setup_shiprocket_password: password ? '' : 'Required' })); return }
    setSrTest({ state: 'testing', keys: '' })
    try {
      const res = await fetch('/api/test-shiprocket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
      const data = await res.json()
      setSrTest({ state: data.ok ? 'ok' : 'fail', keys: `${email}|${password}`, msg: data.ok ? undefined : (data.error || 'Shiprocket did not accept these details') })
      setErr(e => { const n = { ...e }; delete n.shiprocket_test; return n })
    } catch { setSrTest({ state: 'fail', keys: '', msg: 'Could not reach Shiprocket. Try again.' }) }
  }

  // ── Logo upload (same Cloudinary folder as the Config page) ──
  const uploadLogo = async (file: File) => {
    const cloud = saved.cloudinary_cloud_name
    if (!cloud) { toast.error('Photo uploads are not set up yet — please ask Bazaarly'); return }
    if (file.size > 5 * 1024 * 1024) { toast.error('Please choose an image smaller than 5 MB'); return }
    setUploading(true)
    const fd = new FormData()
    fd.append('file', file); fd.append('upload_preset', 'skss_products'); fd.append('folder', 'skss/brand')
    try {
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: 'POST', body: fd })
      const data = await res.json()
      if (!data.secure_url) toast.error(data.error?.message || 'Upload failed')
      else { set('logo_url', data.secure_url); toast.success('Logo uploaded — press Save & continue to keep it') }
    } catch { toast.error('Upload failed') }
    setUploading(false)
  }

  // ── Go live / finish ──
  const notFinished = stepsBeforeGoLive(saved)
  const liveKeysSaved = hasLiveKeys(saved)
  const needLiveBoxes = !liveKeysSaved || changeLiveKeys
  const liveKeysStr = `${live.keyId.trim()}|${live.secret.trim()}`
  const liveKeysOk = !needLiveBoxes || (liveTest.state === 'ok' && liveTest.keys === liveKeysStr)

  const testLiveKeys = async () => {
    const problems = liveKeyProblems(live.keyId, live.secret)
    if (Object.keys(problems).length) { setErr(e => ({ ...e, ...problems })); return }
    setLiveTest({ state: 'testing', keys: '' })
    try {
      const res = await fetch('/api/test-razorpay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keyId: live.keyId.trim(), keySecret: live.secret.trim() }) })
      const data = await res.json()
      setLiveTest({ state: data.ok ? 'ok' : 'fail', keys: liveKeysStr, msg: data.ok ? undefined : (data.error || 'Razorpay did not accept these keys') })
    } catch { setLiveTest({ state: 'fail', keys: '', msg: 'Could not reach Razorpay. Check the internet connection and try again.' }) }
  }

  const goLive = async () => {
    if (saving || notFinished.length) return
    if (needLiveBoxes) {
      const problems = liveKeyProblems(live.keyId, live.secret)
      if (Object.keys(problems).length) { setErr(problems); return }
      if (!liveKeysOk) { setErr({ live_test: 'Press "Test live keys" first' }); return }
    }
    const names = team.filter(m => removeIds.includes(m.id)).map(m => m.full_name || m.email)
    if (!window.confirm('Open your store to customers now? Real payments will start.' + (names.length ? `\n\nAdmin access will be removed for: ${names.join(', ')}` : ''))) return
    setSaving(true)
    try {
      const values: Cfg = { [LAUNCH_KEY]: 'live', store_opened_at: new Date().toISOString() }
      if (needLiveBoxes) {
        values.setup_razorpay_key_id = live.keyId.trim()
        values.setup_razorpay_key_secret = live.secret.trim()
        if (live.webhook.trim()) values.setup_razorpay_webhook_secret = live.webhook.trim()
      }
      if (!(await writeRows(values, 'review', { finished: true }))) return
      // The store is open; now take away the ticked helpers' access
      const failed: string[] = []
      if (role === 'superadmin') {
        for (const id of removeIds) if (!(await removeAccess(id, '', true))) failed.push(team.find(m => m.id === id)?.email || id)
      }
      if (failed.length) toast.error(`Store is open, but access could not be removed for: ${failed.join(', ')}. Remove it in Staff.`, { duration: 8000 })
      toast.success('Your store is open! Customers can see it within a minute. Now add your products.', { duration: 6000 })
      router.push('/dashboard')
    } finally { setSaving(false) }
  }

  const finishLater = async () => {
    setSaving(true)
    try {
      if (await writeRows({}, undefined, { finished: true })) {
        toast.success('Setup saved. Go live from the dashboard when you are ready.')
        router.push('/dashboard')
      }
    } finally { setSaving(false) }
  }

  const removeAccess = async (id: string, label: string, silent = false): Promise<boolean> => {
    if (!silent && !window.confirm(`Remove admin access for ${label}? They will no longer be able to log in to this admin panel.`)) return
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch('/api/update-role', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify({ targetId: id, newRole: 'customer' }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) { if (!silent) toast.error(data.error || 'Could not remove access'); return false }
    setTeam(tm => tm.filter(x => x.id !== id))
    setRemoveIds(r => r.filter(x => x !== id))
    if (!silent) toast.success('Access removed')
    return true
  }

  const siteUrl = (saved.setup_site_url || '').replace(/\/$/, '')
  const shopTypeLabel = SHOP_TYPES.find(x => x.value === SHOP_TYPE)?.label || SHOP_TYPE

  if (loading) return <AdminLayout><div className="flex items-center gap-2 text-gray-500 p-8"><Loader2 className="animate-spin" size={18} /> Loading setup…</div></AdminLayout>
  if (!allowed) return (
    <AdminLayout>
      <div className="card p-8 max-w-lg">
        <Lock className="text-gray-400 mb-3" />
        <h1 className="text-lg font-semibold mb-1">Setup is for the shop owner</h1>
        <p className="text-sm text-gray-600">Your account ({role || 'no role'}) cannot change shop settings. Please ask the owner.</p>
      </div>
    </AdminLayout>
  )

  // ── Each step's boxes ──
  const body = (() => {
    switch (step.id) {
      case 'password':
        return (
          <div className="space-y-4">
            {progress.done.includes('password') && <Note tone="ok">You have already set your own password. You can change it again here, or press <strong>Next</strong>.</Note>}
            <Field label="New password" required error={err.password} hint="At least 8 characters, with letters and numbers.">
              <input className="input w-full" type="password" name="password" autoComplete="new-password" value={pw.a}
                onChange={e => { setPw(p => ({ ...p, a: e.target.value })); setErr({}) }} />
            </Field>
            <Field label="Type it again" required>
              <input className="input w-full" type="password" name="password2" autoComplete="new-password" value={pw.b}
                onChange={e => { setPw(p => ({ ...p, b: e.target.value })); setErr({}) }} />
            </Field>
            <Note>If Bazaarly staff are helping you, let them look away while you type.</Note>
          </div>
        )
      case 'business':
        return (
          <div className="space-y-4">
            <div className="rounded-lg p-3 text-sm bg-gray-50 border border-gray-200">
              <span className="text-gray-500">Business type: </span><strong>{shopTypeLabel}</strong>
              <p className="text-xs text-gray-400 mt-0.5">Set by Bazaarly. It decides which product details you can fill in. To change it, please contact Bazaarly.</p>
            </div>
            <Field label="Shop name" required error={err.brand_name} hint="Exactly as customers should see it, e.g. Sri Lakshmi Jewellers">
              <input className="input w-full" name="brand_name" value={d.brand_name || ''}
                onChange={e => set('brand_name', e.target.value)}
                onBlur={() => { if (!(d.brand_short_name || '').trim() && d.brand_name) set('brand_short_name', suggestShortName(d.brand_name)) }}
                style={{ borderColor: err.brand_name ? '#DC2626' : undefined }} />
            </Field>
            <Field label="Short name" required error={err.brand_short_name}
              hint={<>2–6 capital letters. Every order number starts with it, e.g. <strong>{(d.brand_short_name || 'ABC').toUpperCase()}-1001</strong>. Avoid changing it after the first order.</>}>
              <input className="input w-full uppercase" name="brand_short_name" maxLength={6} value={d.brand_short_name || ''}
                onChange={e => set('brand_short_name', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                style={{ borderColor: err.brand_short_name ? '#DC2626' : undefined }} />
            </Field>
            <div className="form-grid-2">
              <Field label="Small line under the name" error={err.brand_subtitle} hint={SHOP_TYPE === 'jewellery' ? 'e.g. GOLD & DIAMONDS (optional)' : 'e.g. SILKS & SAREES (optional)'}>
                <Text k="brand_subtitle" d={d} set={set} err={err} />
              </Field>
              <Field label="Tagline" error={err.brand_tagline} hint={`Optional. If empty: “${preset.tagline}”`}>
                <Text k="brand_tagline" d={d} set={set} err={err} placeholder={preset.tagline} />
              </Field>
            </div>
            <Field label="GSTIN" error={err.gstin} hint="Printed on customer invoices. Leave empty if you are not GST-registered.">
              <input className="input w-full uppercase" name="gstin" maxLength={15} value={d.gstin || ''}
                onChange={e => set('gstin', e.target.value.toUpperCase().replace(/\s/g, ''))}
                style={{ borderColor: err.gstin ? '#DC2626' : undefined }} placeholder="29ABCDE1234F1Z5" />
            </Field>
            <Field label="Shop address" required error={err.business_address} hint="Full address with city and PIN code. Shown on invoices and the contact page.">
              <textarea className="input w-full" rows={3} name="business_address" value={d.business_address || ''}
                onChange={e => set('business_address', e.target.value)} style={{ borderColor: err.business_address ? '#DC2626' : undefined }} />
            </Field>
          </div>
        )
      case 'contact':
        return (
          <div className="space-y-4">
            <div className="form-grid-2">
              <Field label="WhatsApp number" required error={err.whatsapp_number} hint="Customers message you here. 10-digit mobile number.">
                <input className="input w-full" name="whatsapp_number" inputMode="tel" value={d.whatsapp_number || ''}
                  placeholder="98765 43210" onChange={e => set('whatsapp_number', e.target.value)}
                  onBlur={() => { const n = normaliseIndianMobile(d.whatsapp_number || ''); if (n) set('whatsapp_number', n) }}
                  style={{ borderColor: err.whatsapp_number ? '#DC2626' : undefined }} />
              </Field>
              <Field label="Customer support email" required error={err.support_email} hint="Shown on the website for customers.">
                <Text k="support_email" d={d} set={set} err={err} type="email" inputMode="email" />
              </Field>
            </div>
            <Field label="Email for new order alerts" required error={err.setup_admin_email}
              hint="We email you here every time a customer places an order, cancels or asks for a return. Use an email you check often.">
              <Text k="setup_admin_email" d={d} set={set} err={err} type="email" inputMode="email" />
            </Field>
            <div className="form-grid-2">
              <Field label="Opening hours" required error={err.contact_hours} hint="Shown on the contact page.">
                <Text k="contact_hours" d={d} set={set} err={err} />
              </Field>
              <Field label="Business email" error={err.business_email} hint="Optional, if different from support email.">
                <Text k="business_email" d={d} set={set} err={err} type="email" inputMode="email" />
              </Field>
            </div>
            <Field label="Google Maps link to your shop" error={err.contact_map_url}
              hint="Optional. Open your shop in Google Maps → Share → Copy link, and paste it here.">
              <Text k="contact_map_url" d={d} set={set} err={err} inputMode="url" placeholder="https://maps.app.goo.gl/..." />
            </Field>
            <div className="form-grid-3">
              {(['instagram_url', 'facebook_url', 'youtube_url'] as const).map(k => (
                <Field key={k} label={k === 'instagram_url' ? 'Instagram' : k === 'facebook_url' ? 'Facebook' : 'YouTube'} error={err[k]} hint="Optional">
                  <Text k={k} d={d} set={set} err={err} inputMode="url" placeholder="https://" />
                </Field>
              ))}
            </div>
          </div>
        )
      case 'look':
        return (
          <div className="space-y-5">
            <Field label="Logo" error={err.logo_url} hint="Square image works best (PNG or JPG). Also used as the browser tab icon.">
              <div className="flex items-center gap-4">
                {d.logo_url
                  ? <img src={d.logo_url} alt="Logo" className="w-20 h-20 object-contain border rounded-lg p-1 bg-white" /> // eslint-disable-line @next/next/no-img-element
                  : <div className="w-20 h-20 border-2 border-dashed rounded-lg flex items-center justify-center text-gray-300"><Store /></div>}
                <label className="btn btn-secondary cursor-pointer">
                  {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {d.logo_url ? 'Change logo' : 'Upload logo'}
                  <input type="file" className="hidden" accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={e => e.target.files?.[0] && uploadLogo(e.target.files[0])} />
                </label>
                {d.logo_url && <button type="button" className="text-xs text-gray-500 underline" onClick={() => set('logo_url', '')}>Remove</button>}
              </div>
              {!saved.cloudinary_cloud_name && <p className="text-xs text-amber-700 mt-2">Photo uploads are not set up yet. You can skip the logo now; Bazaarly will help you add it.</p>}
            </Field>
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-medium text-gray-800">Colours</p>
                <button type="button" className="text-xs text-gray-500 underline" onClick={() => setD(p => ({ ...p, ...DEFAULT_COLORS }))}>Use suggested colours</button>
              </div>
              <div className="form-grid-2">
                {[['color_primary', 'Main colour', 'Buttons and headings'], ['color_accent', 'Accent colour', 'Small highlights'],
                  ['color_background', 'Card background', 'Behind product photos'], ['color_page_bg', 'Page background', 'The whole page']].map(([k, label, hint]) => (
                  <div key={k} className="flex items-center gap-3 border rounded-lg p-2" style={{ borderColor: err[k] ? '#DC2626' : '#E5E7EB' }}>
                    <input type="color" aria-label={label} value={/^#[0-9a-f]{6}$/i.test(d[k] || '') ? d[k] : '#000000'}
                      onChange={e => set(k, e.target.value)} className="w-10 h-10 rounded cursor-pointer border" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{label}</p>
                      <p className="text-xs text-gray-500">{err[k] || hint}</p>
                    </div>
                    <input className="input font-mono text-xs" style={{ width: 92, height: 32 }} name={k} value={d[k] || ''} onChange={e => set(k, e.target.value)} />
                  </div>
                ))}
              </div>
              <div className="mt-3 rounded-lg p-4 border" style={{ background: d.color_page_bg, borderColor: '#E5E7EB' }}>
                <p className="text-xs text-gray-500 mb-2">Preview</p>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-lg" style={{ color: d.color_primary, fontFamily: 'serif' }}>{d.brand_name || 'Your shop'}</span>
                  <span className="px-4 py-2 text-xs text-white rounded" style={{ background: d.color_primary }}>Add to cart</span>
                  <span className="px-3 py-1 text-xs rounded" style={{ background: d.color_background, color: d.color_primary, border: `1px solid ${d.color_accent}` }}>New arrival</span>
                </div>
              </div>
            </div>
          </div>
        )
      case 'homepage':
        return (
          <div className="space-y-4">
            <div className="form-grid-2">
              <Field label="Heading (plain part)" error={err.text_hero_heading} hint={`If empty: “${preset.heroHeading}”`}>
                <Text k="text_hero_heading" d={d} set={set} err={err} placeholder={preset.heroHeading} />
              </Field>
              <Field label="Heading (highlighted part)" error={err.text_hero_heading_italic} hint={`If empty: “${preset.heroHeadingItalic}”`}>
                <Text k="text_hero_heading_italic" d={d} set={set} err={err} placeholder={preset.heroHeadingItalic} />
              </Field>
            </div>
            <div className="rounded-lg p-5 text-center" style={{ background: '#1F1F1F' }}>
              <p className="text-2xl text-white font-light" style={{ fontFamily: 'serif' }}>
                {d.text_hero_heading || preset.heroHeading}{' '}
                <em style={{ color: d.color_accent || '#C9A84C' }}>{d.text_hero_heading_italic || preset.heroHeadingItalic}</em>
              </p>
              <p className="text-xs text-gray-400 mt-2">Preview. Your banner photo goes behind it (you can add one after setup).</p>
            </div>
            <Field label="Short line about your shop" error={err.text_store_blurb} hint="Shown in the footer and on Google. Optional — leave empty to use the suggestion.">
              <textarea className="input w-full" rows={2} name="text_store_blurb" value={d.text_store_blurb || ''}
                placeholder={preset.storeBlurb} onChange={e => set('text_store_blurb', e.target.value)} />
            </Field>
          </div>
        )
      case 'shipping':
        return (
          <div className="space-y-4">
            <div className="form-grid-2">
              <Field label="Delivery charge per order (₹)" required error={err.default_shipping_charge} hint="Enter 0 if delivery is always free.">
                <Text k="default_shipping_charge" d={d} set={set} err={err} inputMode="decimal" placeholder="99" />
              </Field>
              <Field label="Free delivery on orders above (₹)" error={err.free_shipping_above} hint="Optional. Leave empty for no free-delivery offer.">
                <Text k="free_shipping_above" d={d} set={set} err={err} inputMode="decimal" placeholder="1999" />
              </Field>
              <Field label="Delivery time (days)" required error={err.estimated_delivery_days} hint="e.g. 5-7. Shown to customers.">
                <Text k="estimated_delivery_days" d={d} set={set} err={err} />
              </Field>
              <Field label="Return window (days)" required error={err.return_window_days} hint="How many days after delivery a customer can ask for a return.">
                <Text k="return_window_days" d={d} set={set} err={err} inputMode="numeric" />
              </Field>
            </div>
          </div>
        )
      case 'payments': {
        const live = (d.setup_razorpay_key_id || '').startsWith('rzp_live_')
        return (
          <div className="space-y-4">
            <Note>
              In your Razorpay dashboard go to <strong>Account &amp; Settings → API Keys</strong>, generate a key, and copy the <strong>Key ID</strong> and <strong>Key Secret</strong> here.
              {' '}Start with <strong>Test mode</strong> keys (rzp_test_…) while you set up. You will paste your <strong>live</strong> keys (rzp_live_…) on the last step, Go live.
              {' '}<a className="underline inline-flex items-center gap-0.5" href="https://dashboard.razorpay.com/app/keys" target="_blank" rel="noopener noreferrer">Open Razorpay <ExternalLink size={11} /></a>
            </Note>
            <Field label="Razorpay Key ID" required error={err.setup_razorpay_key_id}>
              <Text k="setup_razorpay_key_id" d={d} set={set} err={err} placeholder="rzp_test_..." />
            </Field>
            <Field label="Razorpay Key Secret" required error={err.setup_razorpay_key_secret} hint="Kept private. Never share it with anyone.">
              <Secret k="setup_razorpay_key_secret" d={d} set={set} err={err} />
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn btn-secondary" onClick={testRazorpay} disabled={rzTest.state === 'testing'}>
                {rzTest.state === 'testing' ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />} Test connection
              </button>
              {rzTest.state === 'ok' && <span className="text-sm text-green-700 flex items-center gap-1"><Check size={14} /> Razorpay accepted these keys {live ? '(live — real payments)' : '(test mode)'}</span>}
              {rzTest.state === 'fail' && <span className="text-sm text-red-600">{rzTest.msg}</span>}
            </div>
            {err.razorpay_test && <p className="text-xs text-red-600" role="alert">{err.razorpay_test}</p>}
            <div className="border-t pt-4 space-y-3">
              <p className="text-sm font-medium">Payment safety net (recommended)</p>
              <p className="text-xs text-gray-600">
                If a customer closes the page right after paying, this lets Razorpay tell your store so the order is still saved.
                In Razorpay go to <strong>Account &amp; Settings → Webhooks → Add new webhook</strong> and enter:
              </p>
              <ul className="text-xs text-gray-700 space-y-1.5 ml-1">
                <li>Webhook URL: {siteUrl ? <CopyText text={`${siteUrl}/api/payment-webhook`} /> : <em className="text-amber-700">your store address/api/payment-webhook (ask Bazaarly)</em>}</li>
                <li>Events: <strong>payment.captured</strong> and <strong>order.paid</strong></li>
                <li>Secret: make up a long password, type it in Razorpay and in the box below</li>
              </ul>
              <Field label="Webhook secret" error={err.setup_razorpay_webhook_secret} hint="The same secret you typed in Razorpay.">
                <Secret k="setup_razorpay_webhook_secret" d={d} set={set} err={err} />
              </Field>
            </div>
            <div className="border-t pt-4 form-grid-2">
              <Field label="GST rate on your products (%)" required error={err.default_gst_rate}
                hint={`Prices you enter include GST. Used when a product has no rate of its own. Usual for ${SHOP_TYPE === 'jewellery' ? 'jewellery: 3' : 'sarees: 5'}.`}>
                <Text k="default_gst_rate" d={d} set={set} err={err} inputMode="decimal" />
              </Field>
              <Field label="Online orders up to (₹)" error={err.enquiry_above_amount}
                hint="Optional. Above this amount, customers enquire on WhatsApp or book a store visit instead of paying online. Empty = no limit.">
                <Text k="enquiry_above_amount" d={d} set={set} err={err} inputMode="decimal" />
              </Field>
            </div>
          </div>
        )
      }
      case 'shiprocket':
        return (
          <div className="space-y-4">
            <Note>
              In Shiprocket go to <strong>Settings → API → Configure</strong> and create an API user. Use that email and password here (not your normal Shiprocket login).
            </Note>
            <Field label="Shiprocket API email" error={err.shiprocket_email}>
              <Text k="shiprocket_email" d={d} set={set} err={err} type="email" inputMode="email" />
            </Field>
            <Field label="Shiprocket API password" error={err.setup_shiprocket_password}>
              <Secret k="setup_shiprocket_password" d={d} set={set} err={err} />
            </Field>
            <Field label="Pickup PIN code" error={err.shiprocket_pickup_pincode}
              hint={pickupPincodeOf({ ...d, shiprocket_pickup_pincode: '' }) ? `Where Shiprocket collects your parcels. Leave empty to use ${pickupPincodeOf({ ...d, shiprocket_pickup_pincode: '' })} from your shop address.` : 'Where Shiprocket collects your parcels, e.g. 560004.'}>
              <Text k="shiprocket_pickup_pincode" d={d} set={set} err={err} inputMode="numeric" />
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn btn-secondary" onClick={testShiprocket} disabled={srTest.state === 'testing'}>
                {srTest.state === 'testing' ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />} Test connection
              </button>
              {srTest.state === 'ok' && <span className="text-sm text-green-700 flex items-center gap-1"><Check size={14} /> Connected</span>}
              {srTest.state === 'fail' && <span className="text-sm text-red-600">{srTest.msg}</span>}
            </div>
            {err.shiprocket_test && <p className="text-xs text-red-600" role="alert">{err.shiprocket_test}</p>}
          </div>
        )
      case 'pages': {
        const opts = [
          { k: 'page_lookbook_enabled', label: 'Lookbook', desc: 'A gallery of styled photos. Suits any shop.' },
          { k: 'page_fabric_guide_enabled', label: 'Fabric Guide', desc: 'Explains your fabrics. For saree and textile shops.' },
          { k: 'page_weavers_enabled', label: 'Our Weavers', desc: 'Stories of the weavers you work with. For handloom shops.' },
        ]
        return (
          <div className="space-y-3">
            {opts.map(o => (
              <label key={o.k} className="flex items-start gap-3 border rounded-lg p-3 cursor-pointer hover:bg-gray-50">
                <input type="checkbox" className="mt-1" name={o.k} checked={d[o.k] === 'true'}
                  onChange={e => set(o.k, e.target.checked ? 'true' : '')} />
                <span><span className="text-sm font-medium block">{o.label}</span><span className="text-xs text-gray-500">{o.desc}</span></span>
              </label>
            ))}
            <p className="text-xs text-gray-500">You add the photos and text for these pages later from the admin menu.</p>
          </div>
        )
      }
      case 'policies':
        return (
          <div className="space-y-3">
            <Note tone="warn">These are standard texts filled in with your details. Please read each one; they are not legal advice. You can edit them any time in <strong>Pages</strong>.</Note>
            {POLICY_PAGES.map(pg => {
              const has = htmlText(d[pg.key] || '').length >= 40
              const open = policyOpen === pg.key
              return (
                <div key={pg.key} className="border rounded-lg" style={{ borderColor: err[pg.key] ? '#DC2626' : '#E5E7EB' }}>
                  <div className="flex flex-wrap items-center gap-3 p-3">
                    {has ? <CheckCircle size={16} className="text-green-600" /> : <Circle size={16} className="text-gray-300" />}
                    <div className="flex-1 min-w-[160px]">
                      <p className="text-sm font-medium">{pg.title}{pg.required && <span className="text-red-600 ml-0.5">*</span>}</p>
                      <p className="text-xs text-gray-500">{err[pg.key] || (has ? 'Written' : pg.required ? 'Needed before opening' : 'Optional')}</p>
                    </div>
                    {has && <button type="button" className="text-xs underline text-gray-600" onClick={() => setPolicyOpen(open ? null : pg.key)}>{open ? 'Hide' : 'Read'}</button>}
                    <button type="button" className="btn btn-secondary btn-sm" name={pg.key}
                      onClick={() => {
                        if (has && !window.confirm(`Replace the current ${pg.title} with the ready-made text?`)) return
                        set(pg.key, policyTemplate(pg.key, d, SHOP_TYPE)); setPolicyOpen(pg.key)
                      }}>
                      {has ? 'Replace with ready-made text' : 'Use ready-made text'}
                    </button>
                  </div>
                  {open && has && (
                    <div className="border-t p-4 text-sm text-gray-700 max-h-80 overflow-y-auto setup-policy-preview"
                      dangerouslySetInnerHTML={{ __html: d[pg.key] }} />
                  )}
                </div>
              )
            })}
            <p className="text-xs text-gray-500">Change the wording later in <strong>Pages</strong> (admin menu). The ready-made text uses your shop name, address, contact details, delivery days and return days from the earlier steps.</p>
          </div>
        )
      case 'review': {
        const isLive = !isComingSoon(saved)
        const others = team.filter(m => m.id !== myId)
        const ready = notFinished.length === 0
        const tick = (id: string, on: boolean) => setRemoveIds(r => on ? Array.from(new Set([...r, id])) : r.filter(x => x !== id))
        if (isLive) return (
          <Note tone="ok">Your store is open to customers. Add products from <strong>Products → Add product</strong>. You can still use the earlier steps to change your settings.</Note>
        )
        return (
          <div className="space-y-6">
            {/* 1. Every earlier step finished */}
            <section>
              <p className="text-sm font-semibold mb-2">1. Every step finished</p>
              {ready
                ? <Note tone="ok">All {STEPS.length - 1} steps are finished. After you go live, the only thing left is adding your products.</Note>
                : (
                  <div className="divide-y border rounded-lg">
                    {notFinished.map(s => (
                      <div key={s.id} className="flex items-center gap-3 p-3">
                        <AlertTriangle size={16} className="text-amber-500" />
                        <span className="flex-1 text-sm">{s.title}{s.required ? '' : ' (optional — save or skip it)'}</span>
                        <button type="button" className="text-xs underline text-gray-600" onClick={() => goto(STEPS.findIndex(x => x.id === s.id))}>Do it</button>
                      </div>
                    ))}
                  </div>
                )}
            </section>

            {/* 2. Live payments */}
            <section className={ready ? '' : 'opacity-50 pointer-events-none'}>
              <p className="text-sm font-semibold mb-2">2. Live payments</p>
              {!needLiveBoxes ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm text-green-700 flex items-center gap-1"><Check size={14} /> Live Razorpay keys are in place ({(saved.setup_razorpay_key_id || '').slice(0, 13)}…)</span>
                  <button type="button" className="text-xs underline text-gray-600" onClick={() => setChangeLiveKeys(true)}>Change</button>
                </div>
              ) : (
                <div className="space-y-3">
                  <Note>
                    In Razorpay, switch the dashboard from <strong>Test mode</strong> to <strong>Live mode</strong>, go to <strong>Account &amp; Settings → API Keys</strong>, generate a live key and paste it here. Razorpay must have approved your account for live payments.
                    {' '}<a className="underline inline-flex items-center gap-0.5" href="https://dashboard.razorpay.com/app/keys" target="_blank" rel="noopener noreferrer">Open Razorpay <ExternalLink size={11} /></a>
                  </Note>
                  <Field label="Live Key ID" required error={err.live_key_id}>
                    <input className="input w-full" name="live_key_id" value={live.keyId} placeholder="rzp_live_..." autoComplete="off"
                      onChange={e => { setLive(l => ({ ...l, keyId: e.target.value })); setErr(x => { const n = { ...x }; delete n.live_key_id; delete n.live_test; return n }) }} />
                  </Field>
                  <Field label="Live Key Secret" required error={err.live_key_secret} hint="Kept private. Never share it with anyone.">
                    <input className="input w-full" type="password" name="live_key_secret" value={live.secret} autoComplete="new-password"
                      onChange={e => { setLive(l => ({ ...l, secret: e.target.value })); setErr(x => { const n = { ...x }; delete n.live_key_secret; delete n.live_test; return n }) }} />
                  </Field>
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" className="btn btn-secondary" onClick={testLiveKeys} disabled={liveTest.state === 'testing'}>
                      {liveTest.state === 'testing' ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />} Test live keys
                    </button>
                    {liveTest.state === 'ok' && liveTest.keys === liveKeysStr && <span className="text-sm text-green-700 flex items-center gap-1"><Check size={14} /> Razorpay accepted these live keys</span>}
                    {liveTest.state === 'fail' && <span className="text-sm text-red-600">{liveTest.msg}</span>}
                  </div>
                  {err.live_test && <p className="text-xs text-red-600" role="alert">{err.live_test}</p>}
                  <Field label="Live webhook secret (recommended)" hint="Webhooks are separate in Live mode. In Razorpay Live mode add the webhook again (same address and events as in the Payments step) and type its secret here.">
                    <input className="input w-full" type="password" name="live_webhook" value={live.webhook} autoComplete="new-password"
                      onChange={e => setLive(l => ({ ...l, webhook: e.target.value }))} />
                  </Field>
                  {siteUrl && <p className="text-xs text-gray-600">Webhook address: <CopyText text={`${siteUrl}/api/payment-webhook`} /></p>}
                  {liveKeysSaved && <button type="button" className="text-xs underline text-gray-600" onClick={() => { setChangeLiveKeys(false); setLive({ keyId: '', secret: '', webhook: '' }) }}>Keep the saved live keys</button>}
                </div>
              )}
            </section>

            {/* 3. Helper access */}
            <section className={ready ? '' : 'opacity-50 pointer-events-none'}>
              <p className="text-sm font-semibold mb-2">3. Who keeps access to this admin panel</p>
              <div className="divide-y border rounded-lg">
                <div className="p-3 text-sm flex items-center gap-2"><Check size={14} className="text-green-600" /> You</div>
                {others.map(m => (
                  <label key={m.id} className="p-3 text-sm flex flex-wrap items-center gap-2 cursor-pointer">
                    <input type="checkbox" name={`remove_${m.id}`} disabled={role !== 'superadmin'} checked={removeIds.includes(m.id)} onChange={e => tick(m.id, e.target.checked)} />
                    <span className="flex-1 min-w-[160px]">Remove access for {m.full_name || m.email} <span className="text-xs text-gray-500">({m.email} · {m.role})</span></span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {others.length === 0 ? 'Only you can log in.' : role === 'superadmin'
                  ? 'Ticked accounts lose access when you go live. Bazaarly helper accounts are ticked for you.'
                  : 'Only the owner can remove access. The owner can do it later in Staff.'}
              </p>
            </section>

            <div className="flex flex-wrap gap-3 pt-3 border-t">
              <button type="button" className="btn btn-primary" disabled={!ready || !liveKeysOk || saving} onClick={goLive}>
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Rocket size={14} />} Go live — open my store
              </button>
              {!progress.finished && (
                <button type="button" className="btn btn-secondary" disabled={saving} onClick={finishLater}>Finish setup, go live later</button>
              )}
            </div>
            {!ready && <p className="text-xs text-gray-500">To go live, finish: {notFinished.map(s => s.title).join(', ')}.</p>}
            {ready && !liveKeysOk && <p className="text-xs text-gray-500">To go live, paste your live Razorpay keys and press “Test live keys”.</p>}
          </div>
        )
      }
    }
  })()

  const isLast = step.id === 'review'
  return (
    <AdminLayout>
      <div className="max-w-3xl">
        <div className="mb-5">
          <h1 className="text-2xl font-bold text-gray-900">Set up your store</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {isComingSoon(saved) ? 'Customers see a “Coming soon” page until you open your store.' : 'Your store is open.'}
            {' '}Your answers are saved at every step — you can stop and continue later.
          </p>
        </div>

        {/* Progress */}
        <nav aria-label="Setup steps" className="flex gap-1 overflow-x-auto pb-2 mb-5">
          {STEPS.map((s, i) => {
            const done = progress.done.includes(s.id)
            const active = i === stepIdx
            return (
              <button key={s.id} type="button" onClick={() => goto(i)} aria-current={active ? 'step' : undefined}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs whitespace-nowrap border flex-shrink-0"
                style={{
                  background: active ? 'var(--crimson)' : done ? '#F0FDF4' : 'white',
                  color: active ? 'white' : done ? '#166534' : '#4B5563',
                  borderColor: active ? 'var(--crimson)' : done ? '#BBF7D0' : '#E5E7EB',
                }}>
                {done && !active ? <Check size={12} /> : <span className="font-semibold">{i + 1}</span>} {s.short}
              </button>
            )
          })}
        </nav>

        <div className="card p-5 sm:p-6">
          <p className="text-xs text-gray-400 mb-1">Step {stepIdx + 1} of {STEPS.length}{step.required || step.id === 'review' ? '' : ' · optional'}</p>
          <h2 className="text-lg font-semibold text-gray-900">{step.title}</h2>
          <p className="text-sm text-gray-600 mb-5">{step.intro}</p>
          {body}
          {!isLast && (
            <div className="flex flex-wrap items-center gap-3 mt-6 pt-4 border-t">
              <button type="button" className="btn btn-secondary" disabled={stepIdx === 0 || saving} onClick={() => goto(stepIdx - 1)}>
                <ChevronLeft size={14} /> Back
              </button>
              <div className="flex-1" />
              {step.id === 'password' && progress.done.includes('password') && !pw.a && (
                <button type="button" className="btn btn-secondary" onClick={next}>Next <ChevronRight size={14} /></button>
              )}
              {step.id === 'shiprocket' && (
                <button type="button" className="btn btn-secondary" disabled={saving} onClick={skipShiprocket}>Skip — I ship myself</button>
              )}
              {!(step.id === 'password' && progress.done.includes('password') && !pw.a) && (
                <button type="button" className="btn btn-primary" disabled={saving} onClick={saveAndContinue}>
                  {saving ? <Loader2 size={14} className="animate-spin" /> : null} Save &amp; continue <ChevronRight size={14} />
                </button>
              )}
            </div>
          )}
          {isLast && (
            <div className="mt-6 pt-4 border-t">
              <button type="button" className="btn btn-secondary" onClick={() => goto(stepIdx - 1)}><ChevronLeft size={14} /> Back</button>
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  )
}

export default function SetupPage() {
  return <Suspense fallback={null}><SetupInner /></Suspense>
}
