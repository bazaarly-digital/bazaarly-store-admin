'use client'
import { useEffect, useState, useRef, useCallback } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import {
  Plus, Trash2, Edit2, Eye, EyeOff, ChevronUp, ChevronDown,
  Video, X, Upload, Play, Image as ImageIcon, ArrowLeft,
  Check, GripVertical, Layers, Monitor, Smartphone
} from 'lucide-react'
import toast from 'react-hot-toast'

// ─── Types ────────────────────────────────────────────────────────────────────

type MediaType = 'image' | 'video'

interface Slide {
  id:                  string
  mediaType:           MediaType
  imageUrl:            string
  imageFocus:          string
  videoUrl:            string
  heading:             string
  headingItalic:       string
  subheading:          string
  badgeText:           string
  ctaLabel:            string
  ctaUrl:              string
  ctaSecondaryLabel:   string
  ctaSecondaryUrl:     string
  slideDuration:       number   // seconds — for image slides only; videos play to end
}

interface BannerRow {
  id:              string
  display_order:   number
  is_active:       boolean
  overlay_style:   string
  text_color:      string
  image_url:       string
  image_focus:     string
  video_url:       string | null
  video_urls:      string | null
  slides:          string | null
  heading:         string
  heading_italic:  string
  subheading:      string | null
  badge_text:      string | null
  cta_label:       string
  cta_url:         string
  cta_secondary_label: string | null
  cta_secondary_url:   string | null
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const uid = () => Math.random().toString(36).slice(2, 9)

const blankSlide = (): Slide => ({
  id: uid(), mediaType: 'image',
  imageUrl: '', imageFocus: 'center',
  videoUrl: '',
  heading: '', headingItalic: '', subheading: '',
  badgeText: '', ctaLabel: 'Shop Now', ctaUrl: '/shop',
  ctaSecondaryLabel: '', ctaSecondaryUrl: '',
  slideDuration: 5,
})

const OVERLAYS = [
  { value: 'dark',  label: 'Dark (default)' },
  { value: 'light', label: 'Light' },
  { value: 'none',  label: 'None' },
  { value: 'left',  label: 'Dark Left' },
  { value: 'right', label: 'Dark Right' },
]
const TEXT_COLORS = [
  { value: 'white', label: 'White' },
  { value: 'gold',  label: 'Gold' },
  { value: 'dark',  label: 'Dark' },
]

const overlayGradient = (style: string) => ({
  dark:  'linear-gradient(105deg,rgba(13,8,6,.85) 0%,rgba(13,8,6,.55) 55%,rgba(13,8,6,.2) 100%)',
  light: 'linear-gradient(105deg,rgba(255,255,255,.3) 0%,rgba(255,255,255,.1) 55%,transparent 100%)',
  none:  'none',
  left:  'linear-gradient(to right,rgba(13,8,6,.85) 0%,rgba(13,8,6,.4) 55%,transparent 100%)',
  right: 'linear-gradient(to left,rgba(13,8,6,.85) 0%,rgba(13,8,6,.4) 55%,transparent 100%)',
}[style] || 'linear-gradient(105deg,rgba(13,8,6,.85) 0%,rgba(13,8,6,.55) 55%,rgba(13,8,6,.2) 100%)')

const textColors = (color: string) => ({
  white: { primary: 'white',          accent: '#C9A84C' },
  gold:  { primary: '#C9A84C',        accent: 'white'   },
  dark:  { primary: '#1A0E0A',        accent: '#8B1A2B' },
}[color] || { primary: 'white', accent: '#C9A84C' })

function parseSlidesFromRow(b: BannerRow): Slide[] {
  // If banner has a slides JSON column with content, use that
  try {
    if (b.slides) {
      const parsed = JSON.parse(b.slides)
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((s: any) => ({ ...blankSlide(), ...s, id: uid() }))
      }
    }
  } catch {}

  // Fall back: build slides from legacy columns
  const slides: Slide[] = []

  // Legacy video_urls
  let videoUrls: string[] = []
  try {
    if (b.video_urls) videoUrls = JSON.parse(b.video_urls).filter(Boolean)
    else if (b.video_url) videoUrls = [b.video_url]
  } catch { if (b.video_url) videoUrls = [b.video_url] }

  if (videoUrls.length > 0) {
    videoUrls.forEach(url => {
      slides.push({
        ...blankSlide(),
        mediaType: 'video', videoUrl: url,
        imageUrl: b.image_url || '',
        heading: b.heading || '', headingItalic: b.heading_italic || '',
        subheading: b.subheading || '', badgeText: b.badge_text || '',
        ctaLabel: b.cta_label || 'Shop Now', ctaUrl: b.cta_url || '/shop',
        ctaSecondaryLabel: b.cta_secondary_label || '',
        ctaSecondaryUrl: b.cta_secondary_url || '',
      })
    })
    return slides
  }

  // Single image slide
  if (b.image_url) {
    slides.push({
      ...blankSlide(),
      mediaType: 'image', imageUrl: b.image_url, imageFocus: b.image_focus || 'center',
      heading: b.heading || '', headingItalic: b.heading_italic || '',
      subheading: b.subheading || '', badgeText: b.badge_text || '',
      ctaLabel: b.cta_label || 'Shop Now', ctaUrl: b.cta_url || '/shop',
      ctaSecondaryLabel: b.cta_secondary_label || '',
      ctaSecondaryUrl: b.cta_secondary_url || '',
    })
  }

  return slides.length > 0 ? slides : [blankSlide()]
}

// ─── SlideCard — the visual card in the list ──────────────────────────────────

function SlideCard({
  slide, index, total, overlayStyle, textColor, isActive,
  onEdit, onDelete, onMoveUp, onMoveDown,
}: {
  slide: Slide; index: number; total: number
  overlayStyle: string; textColor: string; isActive: boolean
  onEdit: () => void; onDelete: () => void
  onMoveUp: () => void; onMoveDown: () => void
}) {
  const tc = textColors(textColor)
  const bg = overlayGradient(overlayStyle)

  return (
    <div className="relative rounded-xl overflow-hidden border-2 transition-all"
      style={{ borderColor: isActive ? 'var(--crimson)' : '#E5E7EB', aspectRatio: '16/7', minHeight: 120 }}>

      {/* Background */}
      {slide.mediaType === 'video' && slide.videoUrl ? (
        <video src={slide.videoUrl} autoPlay muted loop playsInline
          className="absolute inset-0 w-full h-full object-cover" />
      ) : slide.imageUrl ? (
        <img src={slide.imageUrl} alt={slide.heading || `Slide ${index + 1}`}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ objectPosition: slide.imageFocus || 'center' }} />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center"
          style={{ background: 'linear-gradient(135deg,#0D0806,#2C1810)' }}>
          {slide.mediaType === 'video'
            ? <Video size={28} className="text-white/30" />
            : <ImageIcon size={28} className="text-white/30" />}
        </div>
      )}

      {/* Overlay */}
      <div className="absolute inset-0" style={{ background: bg }} />

      {/* Text preview */}
      <div className="absolute inset-0 flex flex-col justify-center px-5 py-3 pointer-events-none">
        {slide.badgeText && (
          <p className="text-xs tracking-widest uppercase mb-1" style={{ color: tc.accent, opacity: 0.9 }}>
            {slide.badgeText}
          </p>
        )}
        {slide.heading && (
          <p className="font-light leading-tight" style={{ color: tc.primary, fontSize: 'clamp(13px,2vw,20px)', fontFamily: 'Georgia,serif' }}>
            {slide.heading}
            {slide.headingItalic && <em style={{ color: tc.accent }}> {slide.headingItalic}</em>}
          </p>
        )}
        {slide.subheading && (
          <p className="mt-1 line-clamp-1" style={{ color: tc.primary, opacity: 0.7, fontSize: 10 }}>
            {slide.subheading}
          </p>
        )}
        {slide.ctaLabel && (
          <div className="mt-2 flex gap-2">
            <span className="inline-block px-3 py-1 text-xs font-medium"
              style={{ background: 'var(--crimson)', color: 'white', borderRadius: 4, fontSize: 9 }}>
              {slide.ctaLabel}
            </span>
            {slide.ctaSecondaryLabel && (
              <span className="inline-block px-3 py-1 text-xs font-medium border"
                style={{ color: tc.primary, borderColor: 'rgba(255,255,255,0.4)', borderRadius: 4, fontSize: 9 }}>
                {slide.ctaSecondaryLabel}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Badges */}
      <div className="absolute top-2 left-2 flex gap-1.5">
        <span className="text-xs px-1.5 py-0.5 rounded font-semibold"
          style={{ background: 'rgba(0,0,0,0.55)', color: 'white', fontSize: 9 }}>
          #{index + 1}
        </span>
        {slide.mediaType === 'video' && (
          <span className="text-xs px-1.5 py-0.5 rounded flex items-center gap-0.5"
            style={{ background: 'rgba(0,0,0,0.55)', color: 'white', fontSize: 9 }}>
            <Video size={8} /> Video
          </span>
        )}
        {!slide.imageUrl && !slide.videoUrl && (
          <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: '#F59E0B', color: 'white', fontSize: 9 }}>
            No media
          </span>
        )}
      </div>

      {/* Actions */}
      <div className="absolute top-2 right-2 flex gap-1.5">
        <button type="button" onClick={onEdit}
          className="w-7 h-7 rounded flex items-center justify-center transition-all"
          style={{ background: 'rgba(255,255,255,0.9)', color: '#374151' }}
          title="Edit slide">
          <Edit2 size={12} />
        </button>
        {total > 1 && (
          <button type="button" onClick={onDelete}
            className="w-7 h-7 rounded flex items-center justify-center transition-all"
            style={{ background: 'rgba(255,255,255,0.9)', color: '#DC2626' }}
            title="Delete slide">
            <X size={12} />
          </button>
        )}
      </div>

      {/* Reorder */}
      <div className="absolute bottom-2 right-2 flex gap-1">
        <button type="button" onClick={onMoveUp} disabled={index === 0}
          className="w-6 h-6 rounded flex items-center justify-center disabled:opacity-30 transition-all"
          style={{ background: 'rgba(0,0,0,0.45)', color: 'white' }} title="Move up">
          <ChevronUp size={11} />
        </button>
        <button type="button" onClick={onMoveDown} disabled={index === total - 1}
          className="w-6 h-6 rounded flex items-center justify-center disabled:opacity-30 transition-all"
          style={{ background: 'rgba(0,0,0,0.45)', color: 'white' }} title="Move down">
          <ChevronDown size={11} />
        </button>
      </div>
    </div>
  )
}

// ─── SlideEditor — full editing form for one slide ────────────────────────────

function SlideEditor({
  slide, onUpdate, onClose, cloudName,
}: {
  slide: Slide
  onUpdate: (updated: Slide) => void
  onClose: () => void
  cloudName: string | null
}) {
  const [s, setS] = useState<Slide>({ ...slide })
  const [uploadingImage, setUploadingImage] = useState(false)
  const [uploadingVideo, setUploadingVideo] = useState(false)
  const imageRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLInputElement>(null)

  const set = (key: keyof Slide, val: string) => setS(prev => ({ ...prev, [key]: val }))

  const uploadImage = async (file: File) => {
    if (!cloudName) { toast.error('Set Cloudinary Cloud Name in Config first'); return }
    setUploadingImage(true)
    try {
      const fd = new FormData()
      fd.append('file', file); fd.append('upload_preset', 'skss_banners'); fd.append('folder', 'skss/banners')
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: 'POST', body: fd })
      const data = await res.json()
      if (data.secure_url) { setS(p => ({ ...p, imageUrl: data.secure_url })); toast.success('Image uploaded!') }
      else toast.error('Upload failed')
    } catch { toast.error('Upload error') }
    setUploadingImage(false)
  }

  const uploadVideo = async (file: File) => {
    if (!cloudName) { toast.error('Set Cloudinary Cloud Name in Config first'); return }
    const allowed = ['video/mp4', 'video/webm', 'video/quicktime']
    if (!allowed.includes(file.type)) { toast.error('Only MP4, WebM or MOV'); return }
    if (file.size > 50 * 1024 * 1024) { toast.error('Max 50MB per video'); return }
    setUploadingVideo(true)
    try {
      const fd = new FormData()
      fd.append('file', file); fd.append('upload_preset', 'skss_banners'); fd.append('folder', 'skss/banners')
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/video/upload`, { method: 'POST', body: fd })
      const data = await res.json()
      if (data.secure_url) { setS(p => ({ ...p, videoUrl: data.secure_url })); toast.success('Video uploaded!') }
      else toast.error(data.error?.message || 'Upload failed')
    } catch { toast.error('Upload error') }
    setUploadingVideo(false)
  }

  const F = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div>
      <label className="text-xs font-medium text-gray-500 mb-1 block">{label}</label>
      {children}
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 flex" style={{ background: 'rgba(0,0,0,0.6)' }}>
      <div className="relative bg-white w-full max-w-2xl ml-auto flex flex-col h-full overflow-hidden shadow-2xl">

        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b" style={{ borderColor: '#E5E7EB' }}>
          <button type="button" onClick={onClose}
            className="p-1.5 hover:bg-gray-100 rounded transition-colors" title="Discard changes">
            <ArrowLeft size={16} />
          </button>
          <div className="flex-1">
            <h2 className="font-semibold text-gray-900">Edit Slide</h2>
            <p className="text-xs text-gray-400">Changes are not saved until you click Save Slide</p>
          </div>
          <button type="button" onClick={onClose}
            className="btn btn-secondary btn-sm">
            Discard
          </button>
          <button type="button" onClick={() => { onUpdate(s); onClose() }}
            className="btn btn-primary flex items-center gap-2 btn-sm">
            <Check size={13} /> Save Slide
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">

          {/* Live mini-preview */}
          <div className="relative rounded-xl overflow-hidden" style={{ aspectRatio: '16/7', minHeight: 100 }}>
            {s.mediaType === 'video' && s.videoUrl ? (
              <video src={s.videoUrl} autoPlay muted loop playsInline className="absolute inset-0 w-full h-full object-cover" />
            ) : s.imageUrl ? (
              <img src={s.imageUrl} alt="preview" className="absolute inset-0 w-full h-full object-cover"
                style={{ objectPosition: s.imageFocus || 'center' }} />
            ) : (
              <div className="absolute inset-0" style={{ background: 'linear-gradient(135deg,#0D0806,#2C1810)' }} />
            )}
            <div className="absolute inset-0 flex flex-col justify-center px-5" style={{ background: overlayGradient('dark') }}>
              {s.badgeText && <p className="text-xs tracking-widest uppercase mb-1" style={{ color: '#C9A84C' }}>{s.badgeText}</p>}
              {s.heading && (
                <p className="font-light text-white" style={{ fontSize: 16, fontFamily: 'Georgia,serif' }}>
                  {s.heading}{s.headingItalic && <em style={{ color: '#C9A84C' }}> {s.headingItalic}</em>}
                </p>
              )}
              {s.subheading && <p className="text-xs mt-1 text-white/60 line-clamp-1">{s.subheading}</p>}
              {s.ctaLabel && (
                <div className="mt-2 flex gap-2">
                  <span className="text-xs px-2 py-0.5 font-medium text-white" style={{ background: 'var(--crimson)', borderRadius: 3, fontSize: 9 }}>{s.ctaLabel}</span>
                  {s.ctaSecondaryLabel && (
                    <span className="text-xs px-2 py-0.5 font-medium text-white border border-white/30" style={{ borderRadius: 3, fontSize: 9 }}>{s.ctaSecondaryLabel}</span>
                  )}
                </div>
              )}
            </div>
            <div className="absolute top-2 right-2">
              <span className="text-xs bg-black/60 text-white px-2 py-0.5 rounded" style={{ fontSize: 9 }}>LIVE PREVIEW</span>
            </div>
          </div>

          {/* Media type */}
          <div>
            <p className="text-xs font-medium text-gray-500 mb-2">Media Type</p>
            <div className="grid grid-cols-2 gap-2">
              {(['image', 'video'] as const).map(type => (
                <button key={type} type="button"
                  onClick={() => setS(p => ({ ...p, mediaType: type }))}
                  className="py-2.5 rounded-lg border text-sm font-medium transition-all flex items-center justify-center gap-2"
                  style={{
                    borderColor: s.mediaType === type ? 'var(--crimson)' : '#E5E7EB',
                    background:  s.mediaType === type ? '#FEF2F2' : 'white',
                    color:       s.mediaType === type ? 'var(--crimson)' : '#6B7280',
                  }}>
                  {type === 'image' ? <ImageIcon size={14} /> : <Video size={14} />}
                  {type === 'image' ? 'Image' : 'Video'}
                </button>
              ))}
            </div>
          </div>

          {/* Image upload */}
          {s.mediaType === 'image' && (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-2">Slide Image</p>
              <input ref={imageRef} type="file" className="hidden" accept="image/*"
                onChange={e => e.target.files?.[0] && uploadImage(e.target.files[0])} />
              {s.imageUrl ? (
                <div className="space-y-2">
                  <div className="relative rounded-lg overflow-hidden border border-gray-200 group cursor-crosshair"
                    style={{ height: 140 }}
                    onClick={e => {
                      const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect()
                      const x = Math.round(((e.clientX - r.left) / r.width) * 100)
                      const y = Math.round(((e.clientY - r.top) / r.height) * 100)
                      setS(p => ({ ...p, imageFocus: `${x}% ${y}%` }))
                      toast.success(`Focus set: ${x}% ${y}%`, { duration: 1500 })
                    }}>
                    <img src={s.imageUrl} alt="" className="w-full h-full object-cover pointer-events-none"
                      style={{ objectPosition: s.imageFocus || 'center' }} />
                    {/* Focus dot */}
                    {(() => {
                      const parts = (s.imageFocus || '50% 50%').split(' ')
                      const px = parseFloat(parts[0]) || 50
                      const py = parseFloat(parts[1]) || 50
                      return (
                        <div className="absolute pointer-events-none"
                          style={{ left: `${px}%`, top: `${py}%`, transform: 'translate(-50%,-50%)' }}>
                          <div style={{ width: 28, height: 28, borderRadius: '50%', border: '2px solid white', boxShadow: '0 0 0 1px rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.15)' }}>
                            <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--crimson)', boxShadow: '0 0 0 2px white' }} />
                          </div>
                        </div>
                      )
                    })()}
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-all flex items-center justify-center">
                      <span className="text-white text-xs bg-black/50 px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity">
                        Click to set focus point
                      </span>
                    </div>
                    <div className="absolute bottom-1 right-2 pointer-events-none">
                      <span className="text-white text-xs bg-black/50 px-1.5 py-0.5 rounded font-mono" style={{ fontSize: 9 }}>
                        {s.imageFocus || 'center'}
                      </span>
                    </div>
                  </div>
                  <button type="button" onClick={() => imageRef.current?.click()} disabled={uploadingImage}
                    className="btn btn-secondary btn-sm flex items-center gap-1 w-full justify-center">
                    <Upload size={11} /> {uploadingImage ? 'Uploading...' : 'Change Image'}
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => imageRef.current?.click()} disabled={uploadingImage}
                  className="w-full h-24 border-2 border-dashed border-gray-200 rounded-lg flex flex-col items-center justify-center gap-2 hover:border-red-300 transition-colors">
                  {uploadingImage
                    ? <><div className="w-5 h-5 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" /><p className="text-xs text-gray-500">Uploading...</p></>
                    : <><Upload size={18} className="text-gray-400" /><p className="text-xs text-gray-400">Click to upload image</p><p className="text-xs text-gray-300">Recommended: 1920×1080px</p></>}
                </button>
              )}
            </div>
          )}

          {/* Video upload */}
          {s.mediaType === 'video' && (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-2">Slide Video</p>
              <input ref={videoRef} type="file" className="hidden" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                onChange={e => e.target.files?.[0] && uploadVideo(e.target.files[0])} />
              {s.videoUrl ? (
                <div className="space-y-2">
                  <div className="relative rounded-lg overflow-hidden border border-gray-200 bg-black" style={{ height: 140 }}>
                    <video src={s.videoUrl} autoPlay muted loop playsInline className="w-full h-full object-cover" />
                    <div className="absolute top-2 left-2">
                      <span className="text-xs bg-black/60 text-white px-2 py-0.5 rounded flex items-center gap-1">
                        <Video size={9} /> Video set
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => videoRef.current?.click()} disabled={uploadingVideo}
                      className="btn btn-secondary btn-sm flex items-center gap-1 flex-1 justify-center">
                      <Upload size={11} /> {uploadingVideo ? 'Uploading...' : 'Replace Video'}
                    </button>
                    <button type="button" onClick={() => setS(p => ({ ...p, videoUrl: '' }))}
                      className="btn btn-danger btn-sm flex items-center gap-1">
                      <X size={11} /> Remove
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <button type="button" onClick={() => videoRef.current?.click()} disabled={uploadingVideo}
                    className="w-full h-24 border-2 border-dashed border-gray-200 rounded-lg flex flex-col items-center justify-center gap-2 hover:border-red-300 transition-colors">
                    {uploadingVideo
                      ? <><div className="w-5 h-5 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" /><p className="text-xs text-gray-500">Uploading...</p></>
                      : <><Video size={18} className="text-gray-400" /><p className="text-xs text-gray-400">Click to upload video</p><p className="text-xs text-gray-300">MP4, WebM or MOV · Max 50MB</p></>}
                  </button>
                  <input className="input text-xs" value={s.videoUrl}
                    onChange={e => setS(p => ({ ...p, videoUrl: e.target.value }))}
                    placeholder="Or paste a Cloudinary video URL..." />
                </div>
              )}
            </div>
          )}

          {/* Divider */}
          <div className="border-t" style={{ borderColor: '#F3F4F6' }} />

          {/* Text fields */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">Text & CTA</p>
            <F label="Badge Text">
              <input className="input" value={s.badgeText}
                onChange={e => set('badgeText', e.target.value)}
                placeholder="e.g. New Collection 2025" />
            </F>
            <div className="grid grid-cols-2 gap-3">
              <F label="Heading">
                <input className="input" value={s.heading}
                  onChange={e => set('heading', e.target.value)}
                  placeholder="e.g. Draped in" />
              </F>
              <F label="Heading Italic (accent colour)">
                <input className="input" value={s.headingItalic}
                  onChange={e => set('headingItalic', e.target.value)}
                  placeholder="e.g. Royal Elegance" />
              </F>
            </div>
            <F label="Subheading">
              <textarea className="input" rows={2} value={s.subheading}
                onChange={e => set('subheading', e.target.value)}
                placeholder="Short description..." />
            </F>
            <div className="grid grid-cols-2 gap-3">
              <F label="Primary Button">
                <input className="input" value={s.ctaLabel}
                  onChange={e => set('ctaLabel', e.target.value)}
                  placeholder="Shop Now" />
              </F>
              <F label="Primary Button URL">
                <input className="input" value={s.ctaUrl}
                  onChange={e => set('ctaUrl', e.target.value)}
                  placeholder="/shop" />
              </F>
              <F label="Secondary Button">
                <input className="input" value={s.ctaSecondaryLabel}
                  onChange={e => set('ctaSecondaryLabel', e.target.value)}
                  placeholder="New Arrivals (optional)" />
              </F>
              <F label="Secondary Button URL">
                <input className="input" value={s.ctaSecondaryUrl}
                  onChange={e => set('ctaSecondaryUrl', e.target.value)}
                  placeholder="/shop?filter=new" />
              </F>
            </div>

            {/* Duration — image slides only */}
            {s.mediaType === 'image' && (
              <div className="pt-3 border-t" style={{ borderColor: '#F3F4F6' }}>
                <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide mb-3">Display Duration</p>
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <F label="Seconds to show this slide">
                      <div className="flex items-center gap-3">
                        <input
                          type="range" min={2} max={20} step={1}
                          value={s.slideDuration ?? 5}
                          onChange={e => setS(p => ({ ...p, slideDuration: Number(e.target.value) }))}
                          className="flex-1 accent-red-700"
                          style={{ accentColor: 'var(--crimson)' }}
                        />
                        <div className="w-16 text-center">
                          <span className="text-2xl font-bold" style={{ color: 'var(--crimson)' }}>
                            {s.slideDuration ?? 5}
                          </span>
                          <span className="text-xs text-gray-400 block">seconds</span>
                        </div>
                      </div>
                    </F>
                  </div>
                </div>
                <p className="text-xs text-gray-400 mt-1.5">
                  For video slides the full video plays before advancing. This setting only applies to image slides.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── BannerEditor — the main form for one banner ──────────────────────────────

interface BannerEditorState {
  id:           string | null   // null = new banner
  slides:       Slide[]
  overlayStyle: string
  textColor:    string
  isActive:     boolean
}

function BannerEditor({
  initial, onSave, onCancel, displayOrder,
}: {
  initial: BannerEditorState
  onSave: (b: BannerEditorState) => Promise<void>
  onCancel: () => void
  displayOrder: number
}) {
  const [state, setState] = useState<BannerEditorState>({ ...initial })
  const [editingSlideIdx, setEditingSlideIdx] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [cloudName, setCloudName] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('site_config').select('value').eq('key', 'cloudinary_cloud_name').single()
      .then(({ data }) => setCloudName(data?.value || null))
  }, [])

  const addSlide = () => {
    const next = [...state.slides, blankSlide()]
    setState(p => ({ ...p, slides: next }))
    setEditingSlideIdx(next.length - 1)
  }

  const updateSlide = (idx: number, updated: Slide) =>
    setState(p => ({ ...p, slides: p.slides.map((s, i) => i === idx ? updated : s) }))

  const deleteSlide = (idx: number) => {
    if (state.slides.length <= 1) { toast.error('A banner must have at least one slide'); return }
    if (!confirm('Delete this slide?')) return
    setState(p => ({ ...p, slides: p.slides.filter((_, i) => i !== idx) }))
  }

  const moveSlide = (idx: number, dir: 'up' | 'down') => {
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1
    if (swapIdx < 0 || swapIdx >= state.slides.length) return
    const next = [...state.slides]
    ;[next[idx], next[swapIdx]] = [next[swapIdx], next[idx]]
    setState(p => ({ ...p, slides: next }))
  }

  const handleSave = async () => {
    const hasMedia = state.slides.every(s => s.imageUrl || s.videoUrl)
    if (!hasMedia) {
      toast.error('Every slide needs an image or video')
      return
    }
    setSaving(true)
    try { await onSave(state) }
    catch (e: any) { toast.error(e.message) }
    setSaving(false)
  }

  return (
    <div className="card p-5 border-2 mb-6" style={{ borderColor: 'var(--crimson)' }}>
      {/* Editor header */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <Layers size={18} style={{ color: 'var(--crimson)' }} />
          <h2 className="font-semibold text-gray-900">{state.id ? 'Edit Banner' : 'New Banner'}</h2>
          <span className="text-xs text-gray-400">{state.slides.length} slide{state.slides.length > 1 ? 's' : ''}</span>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="btn btn-secondary btn-sm">Cancel</button>
          <button type="button" onClick={handleSave} disabled={saving}
            className="btn btn-primary btn-sm flex items-center gap-2">
            {saving && <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />}
            {saving ? 'Saving to database...' : '💾 Save Banner'}
          </button>
        </div>
      </div>

      {/* Global settings row */}
      <div className="flex flex-wrap gap-4 p-4 rounded-xl mb-5" style={{ background: '#F9FAFB', border: '1px solid #E5E7EB' }}>
        <div className="flex-1 min-w-40">
          <label className="text-xs font-medium text-gray-500 mb-1.5 block">Overlay Style</label>
          <select className="input" value={state.overlayStyle}
            onChange={e => setState(p => ({ ...p, overlayStyle: e.target.value }))}>
            {OVERLAYS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div className="flex-1 min-w-40">
          <label className="text-xs font-medium text-gray-500 mb-1.5 block">Text Colour</label>
          <select className="input" value={state.textColor}
            onChange={e => setState(p => ({ ...p, textColor: e.target.value }))}>
            {TEXT_COLORS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div className="flex items-end pb-0.5">
          <label className="flex items-center gap-2 cursor-pointer text-sm">
            <input type="checkbox" checked={state.isActive}
              onChange={e => setState(p => ({ ...p, isActive: e.target.checked }))}
              className="w-4 h-4" style={{ accentColor: 'var(--crimson)' }} />
            <span className="text-gray-700 font-medium">Active</span>
          </label>
        </div>
      </div>

      {/* Slide info */}
      {state.slides.length > 1 && (
        <div className="text-xs text-gray-500 flex items-center gap-1.5 mb-3 px-1">
          <Layers size={11} />
          {state.slides.length} slides — auto-rotate every 5 seconds on storefront
        </div>
      )}

      {/* Slide cards grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
        {state.slides.map((slide, idx) => (
          <SlideCard
            key={slide.id}
            slide={slide}
            index={idx}
            total={state.slides.length}
            overlayStyle={state.overlayStyle}
            textColor={state.textColor}
            isActive={editingSlideIdx === idx}
            onEdit={() => setEditingSlideIdx(idx)}
            onDelete={() => deleteSlide(idx)}
            onMoveUp={() => moveSlide(idx, 'up')}
            onMoveDown={() => moveSlide(idx, 'down')}
          />
        ))}

        {/* Add slide card */}
        <button type="button" onClick={addSlide}
          className="rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-2 transition-all hover:border-red-300"
          style={{ aspectRatio: '16/7', minHeight: 120, borderColor: '#E5E7EB' }}>
          <Plus size={20} className="text-gray-300" />
          <p className="text-xs font-medium text-gray-400">Add Slide</p>
        </button>
      </div>

      {/* Slide editor drawer */}
      {editingSlideIdx !== null && (
        <SlideEditor
          slide={state.slides[editingSlideIdx]}
          cloudName={cloudName}
          onUpdate={updated => updateSlide(editingSlideIdx, updated)}
          onClose={() => setEditingSlideIdx(null)}
        />
      )}
    </div>
  )
}

// ─── BannerListCard — compact card in the list view ───────────────────────────

function BannerListCard({
  banner, index, total,
  onEdit, onDelete, onToggle, onMoveUp, onMoveDown,
}: {
  banner: BannerRow; index: number; total: number
  onEdit: () => void; onDelete: () => void; onToggle: () => void
  onMoveUp: () => void; onMoveDown: () => void
}) {
  const slides: Slide[] = parseSlidesFromRow(banner)
  const firstSlide = slides[0]
  let slideCount = 1
  try { if (banner.slides) slideCount = JSON.parse(banner.slides).length } catch {}

  return (
    <div className="card p-0 overflow-hidden flex flex-col sm:flex-row gap-0">
      {/* Thumbnail */}
      <div className="relative flex-shrink-0 sm:w-40 bg-gray-100" style={{ minHeight: 80 }}>
        {firstSlide?.videoUrl ? (
          <video src={firstSlide.videoUrl} autoPlay muted loop playsInline className="absolute inset-0 w-full h-full object-cover" />
        ) : firstSlide?.imageUrl ? (
          <img src={firstSlide.imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover"
            style={{ objectPosition: firstSlide.imageFocus || 'center' }} />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center" style={{ background: '#1A0E0A' }}>
            <ImageIcon size={20} className="text-white/20" />
          </div>
        )}
        <div className="absolute top-1.5 left-1.5 flex gap-1">
          <span className="text-xs bg-black/60 text-white px-1.5 py-0.5 rounded" style={{ fontSize: 9 }}>
            #{index + 1}
          </span>
          {slideCount > 1 && (
            <span className="text-xs bg-black/60 text-white px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ fontSize: 9 }}>
              <Layers size={8} /> {slideCount}
            </span>
          )}
        </div>
      </div>

      {/* Info */}
      <div className="flex-1 flex items-center gap-3 px-4 py-3 min-w-0">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <p className="font-semibold text-gray-900 truncate text-sm">
              {firstSlide?.heading || '(No heading)'}{firstSlide?.headingItalic ? ` ${firstSlide.headingItalic}` : ''}
            </p>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${banner.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
              {banner.is_active ? 'Active' : 'Hidden'}
            </span>
          </div>
          {firstSlide?.subheading && (
            <p className="text-xs text-gray-400 truncate">{firstSlide.subheading}</p>
          )}
          <div className="flex gap-3 mt-1 text-xs text-gray-400 flex-wrap">
            <span>CTA: {firstSlide?.ctaLabel} → {firstSlide?.ctaUrl}</span>
            <span>{banner.overlay_style || 'dark'} overlay</span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <button type="button" onClick={onMoveUp} disabled={index === 0}
            className="p-1.5 hover:bg-gray-100 rounded disabled:opacity-30" title="Move up">
            <ChevronUp size={14} />
          </button>
          <button type="button" onClick={onMoveDown} disabled={index === total - 1}
            className="p-1.5 hover:bg-gray-100 rounded disabled:opacity-30" title="Move down">
            <ChevronDown size={14} />
          </button>
          <button type="button" onClick={onEdit}
            className="p-1.5 hover:bg-gray-100 rounded" title="Edit">
            <Edit2 size={14} style={{ color: 'var(--crimson)' }} />
          </button>
          <button type="button" onClick={onToggle}
            className="p-1.5 hover:bg-gray-100 rounded" title={banner.is_active ? 'Hide' : 'Show'}>
            {banner.is_active ? <EyeOff size={14} className="text-gray-400" /> : <Eye size={14} className="text-green-500" />}
          </button>
          <button type="button" onClick={onDelete}
            className="p-1.5 hover:bg-red-50 rounded" title="Delete">
            <Trash2 size={14} className="text-red-400" />
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function BannersPage() {
  const [banners, setBanners] = useState<BannerRow[]>([])
  const [editingBanner, setEditingBanner] = useState<BannerEditorState | null>(null)

  useEffect(() => {
    supabase.from('banners').select('*').order('display_order')
      .then(({ data }) => setBanners((data || []) as BannerRow[]))
  }, [])

  const buildPayload = (state: BannerEditorState, displayOrder: number) => {
    const firstSlide = state.slides[0]
    // Back-fill legacy columns from first slide for backwards compat
    return {
      image_url:             firstSlide?.imageUrl || '',
      image_focus:           firstSlide?.imageFocus || 'center',
      video_url:             state.slides.find(s => s.videoUrl)?.videoUrl || null,
      video_urls:            null,  // deprecated — use slides column
      slides:                JSON.stringify(state.slides),
      heading:               firstSlide?.heading || '',
      heading_italic:        firstSlide?.headingItalic || '',
      subheading:            firstSlide?.subheading || null,
      badge_text:            firstSlide?.badgeText || null,
      cta_label:             firstSlide?.ctaLabel || 'Shop Now',
      cta_url:               firstSlide?.ctaUrl || '/shop',
      cta_secondary_label:   firstSlide?.ctaSecondaryLabel || null,
      cta_secondary_url:     firstSlide?.ctaSecondaryUrl || null,
      overlay_style:         state.overlayStyle,
      text_color:            state.textColor,
      is_active:             state.isActive,
      display_order:         displayOrder,
    }
  }

  const handleSave = async (state: BannerEditorState) => {
    if (state.id) {
      const banner = banners.find(b => b.id === state.id)!
      const payload = buildPayload(state, banner.display_order)
      const { data, error } = await supabase.from('banners').update(payload).eq('id', state.id).select().single()
      if (error) throw new Error(error.message)
      const saved = data as BannerRow
      // Warn if slides column doesn't exist in DB yet
      if (saved.slides === undefined && payload.slides) {
        toast.error('⚠️ Run add-banner-slides.sql in Supabase first — slides data was not saved!', { duration: 8000 })
      }
      setBanners(prev => prev.map(b => b.id === state.id ? saved : b))
      toast.success('Banner updated!')
    } else {
      const payload = buildPayload(state, banners.length + 1)
      const { data, error } = await supabase.from('banners').insert(payload).select().single()
      if (error) throw new Error(error.message)
      const saved = data as BannerRow
      if (saved.slides === undefined && payload.slides) {
        toast.error('⚠️ Run add-banner-slides.sql in Supabase first — slides data was not saved!', { duration: 8000 })
      }
      setBanners(prev => [...prev, saved])
      toast.success('Banner created!')
    }
    setEditingBanner(null)
  }

  const startNew = () => setEditingBanner({
    id: null,
    slides: [blankSlide()],
    overlayStyle: 'dark',
    textColor: 'white',
    isActive: true,
  })

  const startEdit = (b: BannerRow) => setEditingBanner({
    id: b.id,
    slides: parseSlidesFromRow(b),
    overlayStyle: b.overlay_style || 'dark',
    textColor: b.text_color || 'white',
    isActive: b.is_active,
  })

  const toggleActive = async (id: string, active: boolean) => {
    await supabase.from('banners').update({ is_active: !active }).eq('id', id)
    setBanners(prev => prev.map(b => b.id === id ? { ...b, is_active: !active } : b))
  }

  const deleteBanner = async (id: string) => {
    if (!confirm('Delete this banner?')) return
    await supabase.from('banners').delete().eq('id', id)
    setBanners(prev => prev.filter(b => b.id !== id))
    toast.success('Banner deleted')
  }

  const moveOrder = async (id: string, dir: 'up' | 'down') => {
    const idx = banners.findIndex(b => b.id === id)
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1
    if (swapIdx < 0 || swapIdx >= banners.length) return
    const a = banners[idx], b2 = banners[swapIdx]
    await Promise.all([
      supabase.from('banners').update({ display_order: b2.display_order }).eq('id', a.id),
      supabase.from('banners').update({ display_order: a.display_order }).eq('id', b2.id),
    ])
    const updated = [...banners]
    updated[idx] = { ...a, display_order: b2.display_order }
    updated[swapIdx] = { ...b2, display_order: a.display_order }
    setBanners(updated.sort((x, y) => x.display_order - y.display_order))
  }

  return (
    <AdminLayout>
      <div className="max-w-4xl">
        <div className="page-header">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Hero Banners</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Each banner is a slideshow — add multiple slides with images or videos and individual CTAs
            </p>
          </div>
          <button type="button" onClick={startNew} className="btn btn-primary flex items-center gap-2">
            <Plus size={15} /> New Banner
          </button>
        </div>

        {editingBanner && (
          <BannerEditor
            initial={editingBanner}
            displayOrder={banners.length + 1}
            onSave={handleSave}
            onCancel={() => setEditingBanner(null)}
          />
        )}

        <div className="space-y-3">
          {banners.map((b, idx) => (
            <BannerListCard
              key={b.id}
              banner={b}
              index={idx}
              total={banners.length}
              onEdit={() => startEdit(b)}
              onDelete={() => deleteBanner(b.id)}
              onToggle={() => toggleActive(b.id, b.is_active)}
              onMoveUp={() => moveOrder(b.id, 'up')}
              onMoveDown={() => moveOrder(b.id, 'down')}
            />
          ))}
          {banners.length === 0 && !editingBanner && (
            <div className="card p-12 text-center">
              <Layers size={32} className="mx-auto mb-3 text-gray-200" />
              <p className="text-sm text-gray-400 mb-4">No banners yet</p>
              <button type="button" onClick={startNew} className="btn btn-primary btn-sm">
                <Plus size={13} /> Create First Banner
              </button>
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  )
}
