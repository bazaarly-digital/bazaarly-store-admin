'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import toast from 'react-hot-toast'
import { Save, Plus, Trash2, ChevronDown, ChevronUp, ExternalLink, RefreshCw } from 'lucide-react'

// ─── Page definitions ─────────────────────────────────────────────────────────

const PAGES = [
  { key: 'about',    label: 'About Us',               type: 'rich',    contentKey: 'about_content',    titleKey: 'about_title'    },
  { key: 'shipping', label: 'Shipping Policy',         type: 'rich',    contentKey: 'shipping_content', titleKey: 'shipping_title' },
  { key: 'policy',   label: 'Return & Refund Policy',  type: 'rich',    contentKey: 'policy_content',   titleKey: 'policy_title'   },
  { key: 'privacy',  label: 'Privacy Policy',          type: 'rich',    contentKey: 'privacy_content',  titleKey: 'privacy_title'  },
  { key: 'terms',    label: 'Terms of Service',        type: 'rich',    contentKey: 'terms_content',    titleKey: 'terms_title'    },
  { key: 'faq',      label: 'FAQ',                     type: 'faq',     contentKey: 'faq_items',        titleKey: null             },
  { key: 'contact',  label: 'Contact Us',              type: 'contact', contentKey: null,               titleKey: null             },
] as const

type PageKey = typeof PAGES[number]['key']

// ─── RichEditor ───────────────────────────────────────────────────────────────
// Uses a contentEditable div. To avoid the cursor-jumps-to-end problem from
// mixing dangerouslySetInnerHTML with onInput, we initialise the content via
// a ref and never re-set innerHTML after mount. Parent reads changes via onInput.

const TOOLBAR = [
  { cmd: 'bold',               val: undefined, label: 'B',      style: { fontWeight: 700 } },
  { cmd: 'italic',             val: undefined, label: 'I',      style: { fontStyle: 'italic' } },
  { cmd: 'underline',          val: undefined, label: 'U',      style: { textDecoration: 'underline' } },
  { cmd: 'insertUnorderedList',val: undefined, label: '• List', style: {} },
  { cmd: 'insertOrderedList',  val: undefined, label: '1. List',style: {} },
  { cmd: 'formatBlock',        val: 'h2',      label: 'H2',     style: { fontWeight: 700 } },
  { cmd: 'formatBlock',        val: 'h3',      label: 'H3',     style: { fontWeight: 600 } },
  { cmd: 'formatBlock',        val: 'p',       label: 'P',      style: {} },
]

// Defined outside component — no recreation on parent re-renders
function RichEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const editorRef = useRef<HTMLDivElement>(null)
  const initialised = useRef(false)

  // Set innerHTML only once on mount (or when value changes externally after a page switch)
  useEffect(() => {
    if (!editorRef.current) return
    if (!initialised.current || editorRef.current.innerHTML === '') {
      editorRef.current.innerHTML = value
      initialised.current = true
    }
  }, [value])

  const exec = (cmd: string, val?: string) => {
    if (typeof document === 'undefined') return
    try {
      editorRef.current?.focus()
      document.execCommand(cmd, false, val)
    } catch (e) { console.warn('execCommand not supported:', cmd) }
  }

  return (
    <div className="border rounded-lg overflow-hidden" style={{ borderColor: '#E5E7EB' }}>
      <div className="flex flex-wrap gap-1 p-2 border-b"
        style={{ borderColor: '#E5E7EB', background: '#F9FAFB' }}>
        {TOOLBAR.map(t => (
          <button key={t.cmd + t.label} type="button"
            onMouseDown={e => { e.preventDefault(); exec(t.cmd, t.val) }}
            className="px-2 py-1 text-xs border rounded hover:bg-gray-200 transition-colors"
            style={{ borderColor: '#E5E7EB', ...t.style }}>
            {t.label}
          </button>
        ))}
      </div>
      <div
        ref={editorRef}
        contentEditable suppressContentEditableWarning
        className="min-h-64 p-4 text-sm outline-none"
        style={{ color: '#374151', lineHeight: 1.8 }}
        onInput={e => onChange((e.currentTarget as HTMLDivElement).innerHTML)}
      />
    </div>
  )
}

// ─── FaqEditor ────────────────────────────────────────────────────────────────
// Takes initialValue (parsed from config on mount) — avoids stale closure bug
// where useEffect([], []) would read value before async config loaded.

interface FaqItem { q: string; a: string }

function FaqEditor({ initialValue, onChange }: {
  initialValue: string
  onChange: (v: string) => void
}) {
  const [items, setItems] = useState<FaqItem[]>([])
  const inited = useRef(false)

  useEffect(() => {
    if (inited.current) return
    try {
      const parsed = JSON.parse(initialValue || '[]')
      setItems(Array.isArray(parsed) ? parsed : [])
      inited.current = true
    } catch { setItems([]) }
  }, [initialValue])

  const update = (newItems: FaqItem[]) => {
    setItems(newItems)
    onChange(JSON.stringify(newItems))
  }

  const set = (i: number, field: 'q' | 'a', val: string) => {
    const next = [...items]
    next[i] = { ...next[i], [field]: val }
    update(next)
  }

  const move = (i: number, dir: 'up' | 'down') => {
    const j = dir === 'up' ? i - 1 : i + 1
    if (j < 0 || j >= items.length) return
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]]
    update(next)
  }

  return (
    <div className="space-y-4">
      {items.length === 0 && (
        <p className="text-sm text-gray-400 py-4 text-center">
          No FAQ items yet — click Add Question to get started
        </p>
      )}
      {items.map((item, i) => (
        <div key={i} className="border rounded-lg p-4" style={{ borderColor: '#E5E7EB', background: '#FAFAFA' }}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-gray-500">Q&A #{i + 1}</span>
            <div className="flex gap-1">
              <button type="button" onClick={() => move(i, 'up')} disabled={i === 0}
                className="p-1 text-gray-400 hover:text-gray-600 disabled:opacity-30" title="Move up">
                <ChevronUp size={14} />
              </button>
              <button type="button" onClick={() => move(i, 'down')} disabled={i === items.length - 1}
                className="p-1 text-gray-400 hover:text-gray-600 disabled:opacity-30" title="Move down">
                <ChevronDown size={14} />
              </button>
              <button type="button" onClick={() => update(items.filter((_, idx) => idx !== i))}
                className="p-1 text-red-400 hover:text-red-600" title="Delete">
                <Trash2 size={14} />
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <input className="input text-sm" placeholder="Question *"
              value={item.q} onChange={e => set(i, 'q', e.target.value)} />
            <textarea className="input text-sm resize-none" rows={3}
              placeholder="Answer *"
              value={item.a} onChange={e => set(i, 'a', e.target.value)} />
          </div>
        </div>
      ))}
      <button type="button" onClick={() => update([...items, { q: '', a: '' }])}
        className="flex items-center gap-2 text-sm font-medium px-4 py-2 border rounded-lg hover:bg-gray-50 transition-colors"
        style={{ borderColor: '#E5E7EB', color: '#374151' }}>
        <Plus size={15} /> Add Question
      </button>
    </div>
  )
}

// ─── ContactEditor ────────────────────────────────────────────────────────────

const CONTACT_FIELDS = [
  { key: 'whatsapp_number',  label: 'WhatsApp Number',              placeholder: '+919876543210'          },
  { key: 'support_email',    label: 'Support Email',                placeholder: 'support@yourdomain.com' },
  { key: 'business_address', label: 'Business Address',             placeholder: 'Full address'           },
  { key: 'contact_hours',    label: 'Business Hours',               placeholder: 'Mon–Sat: 10:00 AM – 7:00 PM' },
  { key: 'contact_map_url',  label: 'Google Maps Embed URL',        placeholder: 'https://maps.google.com/...' },
]

function ContactEditor({ config, saving, onSave }: {
  config: Record<string, string>
  saving: boolean
  onSave: (form: Record<string, string>) => void
}) {
  const [form, setForm] = useState<Record<string, string>>({})

  // Sync form when config loads
  useEffect(() => {
    setForm({
      whatsapp_number:  config.whatsapp_number  || '',
      support_email:    config.support_email    || '',
      business_address: config.business_address || '',
      contact_hours:    config.contact_hours    || 'Mon–Sat: 10:00 AM – 7:00 PM',
      contact_map_url:  config.contact_map_url  || '',
    })
  }, [config])

  return (
    <div className="space-y-4">
      {CONTACT_FIELDS.map(field => (
        <div key={field.key}>
          <label className="text-xs font-medium text-gray-600 mb-1 block">{field.label}</label>
          <input className="input" placeholder={field.placeholder}
            value={form[field.key] || ''}
            onChange={e => setForm(prev => ({ ...prev, [field.key]: e.target.value }))} />
        </div>
      ))}
      <button type="button" onClick={() => onSave(form)} disabled={saving}
        className="flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white rounded-lg"
        style={{ background: '#8B1A2B', opacity: saving ? 0.6 : 1 }}>
        {saving
          ? <><div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" /> Saving...</>
          : <><Save size={15} /> Save Contact Info</>}
      </button>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function PagesPage() {
  const [activeTab, setActiveTab] = useState<PageKey>('about')
  const [config, setConfig]       = useState<Record<string, string>>({})
  const [loading, setLoading]     = useState(true)
  const [saving, setSaving]       = useState(false)

  const loadConfig = useCallback(async () => {
    setLoading(true)
    try {
      // Only fetch page-related keys — not all site_config
      const pageKeys = [
        'about_content','about_title',
        'shipping_content','shipping_title',
        'policy_content','policy_title',
        'privacy_content','privacy_title',
        'terms_content','terms_title',
        'faq_items',
        'whatsapp_number','support_email','business_address',
        'contact_hours','contact_map_url',
      ]
      const { data, error } = await supabase
        .from('site_config')
        .select('key, value')
        .in('key', pageKeys)
      if (error) throw new Error(error.message)
      const cfg: Record<string, string> = {}
      data?.forEach((r: any) => { cfg[r.key] = r.value })
      setConfig(cfg)
    } catch (e: any) {
      toast.error('Failed to load page content: ' + e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadConfig() }, [loadConfig])

  // Save one key to site_config
  const saveKey = async (key: string, value: string): Promise<boolean> => {
    const { error } = await supabase.from('site_config')
      .upsert({ key, value }, { onConflict: 'key' })
    if (error) { toast.error(`Save failed for "${key}": ` + error.message); return false }
    return true
  }

  // Save a rich page (title + content) — both in parallel
  const saveRichPage = async (page: typeof PAGES[number]) => {
    if (!page.contentKey) return
    setSaving(true)
    try {
      const saves: Promise<boolean>[] = [
        saveKey(page.contentKey, config[page.contentKey] || ''),
      ]
      if (page.titleKey) saves.push(saveKey(page.titleKey, config[page.titleKey] || ''))
      const results = await Promise.all(saves)
      if (results.every(Boolean)) {
        toast.success(`${page.label} saved!`)
      }
    } catch (e: any) { toast.error('Save failed: ' + e.message) }
    setSaving(false)
  }

  const saveFaq = async (page: typeof PAGES[number]) => {
    if (!page.contentKey) return
    const items = (() => {
      try { return JSON.parse(config[page.contentKey] || '[]') } catch { return [] }
    })()
    // Validate — every item must have a question
    const invalid = items.filter((item: any) => !item.q?.trim())
    if (invalid.length > 0) { toast.error('Every FAQ item needs a question'); return }

    setSaving(true)
    const ok = await saveKey(page.contentKey, config[page.contentKey] || '[]')
    if (ok) toast.success('FAQ saved!')
    setSaving(false)
  }

  const saveContact = async (form: Record<string, string>) => {
    // Validate email if provided
    if (form.support_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.support_email)) {
      toast.error('Support email is not valid'); return
    }
    setSaving(true)
    try {
      // All contact fields saved in parallel
      const results = await Promise.all(
        Object.entries(form).map(([key, value]) => saveKey(key, value))
      )
      if (results.every(Boolean)) {
        setConfig(prev => ({ ...prev, ...form }))
        toast.success('Contact info saved!')
      }
    } catch (e: any) { toast.error('Save failed: ' + e.message) }
    setSaving(false)
  }

  const activePage = PAGES.find(p => p.key === activeTab)!
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || ''

  return (
    <AdminLayout>
      <div className="max-w-5xl">
        <div className="page-header">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Page Content</h1>
            <p className="text-sm text-gray-500 mt-0.5">Edit content for all storefront pages</p>
          </div>
          <button type="button" onClick={loadConfig} disabled={loading}
            className="btn btn-secondary flex items-center gap-2">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-0 mb-6 border-b" style={{ borderColor: '#E5E7EB' }}>
          {PAGES.map(page => (
            <button type="button" key={page.key}
              onClick={() => setActiveTab(page.key)}
              className="px-4 py-2.5 text-sm font-medium border-b-2 transition-all whitespace-nowrap -mb-px"
              style={{
                borderBottomColor: activeTab === page.key ? 'var(--crimson)' : 'transparent',
                color: activeTab === page.key ? 'var(--crimson)' : '#6B7280',
              }}>
              {page.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-4">
            <div className="skeleton h-8 w-48 rounded" />
            <div className="skeleton h-64 rounded-xl" />
            <div className="skeleton h-10 w-32 rounded" />
          </div>
        ) : (
          <div>
            {/* Storefront link */}
            {siteUrl && (
              <div className="mb-5">
                <a href={`${siteUrl}/${activePage.key}`} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-blue-500 hover:underline">
                  View /{activePage.key} on storefront <ExternalLink size={11} />
                </a>
              </div>
            )}

            {/* Contact page */}
            {activePage.type === 'contact' && (
              <ContactEditor config={config} saving={saving} onSave={saveContact} />
            )}

            {/* FAQ page */}
            {activePage.type === 'faq' && activePage.contentKey && (
              <div>
                <p className="text-xs text-gray-500 mb-4">
                  Add questions and answers. Use the arrows to reorder.
                </p>
                <FaqEditor
                  initialValue={config[activePage.contentKey] || '[]'}
                  onChange={val => setConfig(prev => ({ ...prev, [activePage.contentKey!]: val }))}
                />
                <button type="button"
                  onClick={() => saveFaq(activePage)}
                  disabled={saving}
                  className="mt-5 flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white rounded-lg"
                  style={{ background: 'var(--crimson)', opacity: saving ? 0.6 : 1 }}>
                  {saving
                    ? <><div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" /> Saving...</>
                    : <><Save size={15} /> Save FAQ</>}
                </button>
              </div>
            )}

            {/* Rich text pages */}
            {activePage.type === 'rich' && activePage.contentKey && (
              <div>
                {activePage.titleKey && (
                  <div className="mb-4">
                    <label className="text-xs font-medium text-gray-600 mb-1 block">Page Title</label>
                    <input className="input" placeholder={activePage.label}
                      value={config[activePage.titleKey] || ''}
                      onChange={e => setConfig(prev => ({ ...prev, [activePage.titleKey!]: e.target.value }))} />
                  </div>
                )}
                <label className="text-xs font-medium text-gray-600 mb-2 block">Page Content</label>
                <p className="text-xs text-gray-400 mb-2">
                  Select text, then click a toolbar button to format. Use H2/H3 for section headings.
                </p>
                <RichEditor
                  key={activeTab}    // re-mount editor when switching tabs so innerHTML is reset
                  value={config[activePage.contentKey] || ''}
                  onChange={val => setConfig(prev => ({ ...prev, [activePage.contentKey!]: val }))}
                />
                <button type="button"
                  onClick={() => saveRichPage(activePage)}
                  disabled={saving}
                  className="mt-5 flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white rounded-lg"
                  style={{ background: 'var(--crimson)', opacity: saving ? 0.6 : 1 }}>
                  {saving
                    ? <><div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" /> Saving...</>
                    : <><Save size={15} /> Save {activePage.label}</>}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </AdminLayout>
  )
}
