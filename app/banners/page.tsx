'use client'
import { useEffect, useState, useRef, useCallback, useMemo } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { supabase } from '@/lib/supabase'
import {
  Plus, Trash2, Edit2, Eye, EyeOff, ChevronUp, ChevronDown,
  Video, X, Upload, Image as ImageIcon, ArrowLeft,
  Check, Layers,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useConfirm } from '@/components/ui/ConfirmModal'

// ─── Types ────────────────────────────────────────────────────────────────────

type MediaType = 'image' | 'video'

interface Slide {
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
  slideDuration:       number
}

interface BannerRow {
  id:                  string
  display_order:       number
  is_active:           boolean
  overlay_style:       string
  text_color:          string
  image_url:           string
  image_focus:         string
  video_url:           string | null
  video_urls:          string | null
  slides:              string | null
  heading:             string
  heading_italic:      string
  subheading:          string | null
  badge_text:          string | null
  cta_label:           string
  cta_url:             string
  cta_secondary_label: string | null
  cta_secondary_url:   string | null
}

interface BannerEditorState {
  id:           string | null
  slides:       Slide[]
  overlayStyle: string
  textColor:    string
  isActive:     boolean
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const blankSlide = (): Slide => ({
  mediaType: 'image',
  imageUrl: '', imageFocus: 'center', videoUrl: '',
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

const getOverlayGradient = (style: string): string => ({
  dark:  'linear-gradient(105deg,rgba(13,8,6,.85) 0%,rgba(13,8,6,.55) 55%,rgba(13,8,6,.2) 100%)',
  light: 'linear-gradient(105deg,rgba(255,255,255,.3) 0%,rgba(255,255,255,.1) 55%,transparent 100%)',
  none:  'none',
  left:  'linear-gradient(to right,rgba(13,8,6,.85) 0%,rgba(13,8,6,.4) 55%,transparent 100%)',
  right: 'linear-gradient(to left,rgba(13,8,6,.85) 0%,rgba(13,8,6,.4) 55%,transparent 100%)',
}[style] ?? 'linear-gradient(105deg,rgba(13,8,6,.85) 0%,rgba(13,8,6,.55) 55%,rgba(13,8,6,.2) 100%)')

const getTextColors = (color: string) => ({
  white: { primary: 'white',   accent: '#C9A84C' },
  gold:  { primary: '#C9A84C', accent: 'white'   },
  dark:  { primary: '#1A0E0A', accent: '#8B1A2B' },
}[color] ?? { primary: 'white', accent: '#C9A84C' })

function parseSlidesFromRow(b: BannerRow): Slide[] {
  // Try new slides column first
  try {
    if (b.slides) {
      const parsed = JSON.parse(b.slides)
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Strip any internal id field — we never persist local ids to DB
        return parsed.map((s: any) => {
          const { id: _id, ...rest } = s
          return { ...blankSlide(), ...rest }
        })
      }
    }
  } catch {}

  // Fall back to legacy columns
  const base: Partial<Slide> = {
    heading: b.heading || '', headingItalic: b.heading_italic || '',
    subheading: b.subheading || '', badgeText: b.badge_text || '',
    ctaLabel: b.cta_label || 'Shop Now', ctaUrl: b.cta_url || '/shop',
    ctaSecondaryLabel: b.cta_secondary_label || '',
    ctaSecondaryUrl: b.cta_secondary_url || '',
  }

  let videoUrls: string[] = []
  try {
    if (b.video_urls) videoUrls = JSON.parse(b.video_urls).filter(Boolean)
    else if (b.video_url) videoUrls = [b.video_url]
  } catch { if (b.video_url) videoUrls = [b.video_url] }

  if (videoUrls.length > 0) {
    return videoUrls.map(url => ({
      ...blankSlide(), ...base,
      mediaType: 'video' as const,
      videoUrl: url,
      imageUrl: b.image_url || '',
    }))
  }

  return [{ ...blankSlide(), ...base, mediaType: 'image', imageUrl: b.image_url || '', imageFocus: b.image_focus || 'center' }]
}

function buildPayload(state: BannerEditorState, displayOrder: number) {
  const first = state.slides[0]
  // Slides saved without the local id field — keeps DB clean
  const slidesForDb = state.slides.map(({ ...s }) => s)
  return {
    image_url:           first?.imageUrl || '',
    image_focus:         first?.imageFocus || 'center',
    video_url:           state.slides.find(s => s.mediaType === 'video' && s.videoUrl)?.videoUrl || null,
    video_urls:          null,
    slides:              JSON.stringify(slidesForDb),
    heading:             first?.heading || '',
    heading_italic:      first?.headingItalic || '',
    subheading:          first?.subheading || null,
    badge_text:          first?.badgeText || null,
    cta_label:           first?.ctaLabel || 'Shop Now',
    cta_url:             first?.ctaUrl || '/shop',
    cta_secondary_label: first?.ctaSecondaryLabel || null,
    cta_secondary_url:   first?.ctaSecondaryUrl || null,
    overlay_style:       state.overlayStyle,
    text_color:          state.textColor,
    is_active:           state.isActive,
    display_order:       displayOrder,
  }
}

// ─── SlideCard ────────────────────────────────────────────────────────────────

function SlideCard({
  slide, index, total, overlayStyle, textColor, isActive,
  onEdit, onDelete, onMoveUp, onMoveDown,
}: {
  slide: Slide; index: number; total: number
  overlayStyle: string; textColor: string; isActive: boolean
  onEdit: () => void; onDelete: () => void
  onMoveUp: () => void; onMoveDown: () => void
  key?: any
}) {
  const tc = getTextColors(textColor)
  const bg = getOverlayGradient(overlayStyle)
  const hasMedia = !!(slide.mediaType === 'video' ? slide.videoUrl : slide.imageUrl)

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

      <div className="absolute inset-0" style={{ background: bg }} />

      {/* Text preview */}
      <div className="absolute inset-0 flex flex-col justify-center px-5 py-3 pointer-events-none">
        {slide.badgeText && (
          <p className="text-xs tracking-widest uppercase mb-1" style={{ color: tc.accent, opacity: 0.9 }}>
            {slide.badgeText}
          </p>
        )}
        {(slide.heading || slide.headingItalic) && (
          <p className="font-light leading-tight"
            style={{ color: tc.primary, fontSize: 'clamp(13px,2vw,20px)', fontFamily: 'Georgia,serif' }}>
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
        {!hasMedia && (
          <span className="text-xs px-1.5 py-0.5 rounded"
            style={{ background: '#F59E0B', color: 'white', fontSize: 9 }}>
            No media
          </span>
        )}
      </div>

      {/* Actions */}
      <div className="absolute top-2 right-2 flex gap-1.5">
        <button type="button" onClick={onEdit}
          className="w-7 h-7 rounded flex items-center justify-center"
          style={{ background: 'rgba(255,255,255,0.92)', color: '#374151' }} title="Edit slide">
          <Edit2 size={12} />
        </button>
        {total > 1 && (
          <button type="button" onClick={onDelete}
            className="w-7 h-7 rounded flex items-center justify-center"
            style={{ background: 'rgba(255,255,255,0.92)', color: '#DC2626' }} title="Delete slide">
            <X size={12} />
          </button>
        )}
      </div>

      {/* Reorder */}
      <div className="absolute bottom-2 right-2 flex gap-1">
        <button type="button" onClick={onMoveUp} disabled={index === 0}
          className="w-6 h-6 rounded flex items-center justify-center disabled:opacity-30"
          style={{ background: 'rgba(0,0,0,0.45)', color: 'white' }}>
          <ChevronUp size={11} />
        </button>
        <button type="button" onClick={onMoveDown} disabled={index === total - 1}
          className="w-6 h-6 rounded flex items-center justify-center disabled:opacity-30"
          style={{ background: 'rgba(0,0,0,0.45)', color: 'white' }}>
          <ChevronDown size={11} />
        </button>
      </div>
    </div>
  )
}

// ─── SlideEditor ──────────────────────────────────────────────────────────────

function SlideEditor({ slide, onUpdate, onClose, cloudName }: {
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

  // When slide prop changes (e.g. editing a different slide), re-initialise
  useEffect(() => { setS({ ...slide }) }, [slide])

  const setField = <K extends keyof Slide>(key: K, val: Slide[K]) =>
    setS(prev => ({ ...prev, [key]: val }))

  const uploadImage = async (file: File) => {
    if (!cloudName) { toast.error('Set Cloudinary Cloud Name in Config first'); return }
    if (file.size > 10 * 1024 * 1024) { toast.error('Image must be under 10MB'); return }
    setUploadingImage(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('upload_preset', 'skss_banners')
      fd.append('folder', 'skss/banners')
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: 'POST', body: fd })
      const data = await res.json()
      if (data.secure_url) {
        setS(p => ({ ...p, imageUrl: data.secure_url }))
        toast.success('Image uploaded!')
      } else {
        toast.error(data.error?.message || 'Upload failed')
      }
    } catch { toast.error('Upload error — check Cloudinary settings') }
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
      fd.append('file', file)
      fd.append('upload_preset', 'skss_banners')
      fd.append('folder', 'skss/banners')
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/video/upload`, { method: 'POST', body: fd })
      const data = await res.json()
      if (data.secure_url) {
        setS(p => ({ ...p, videoUrl: data.secure_url }))
        toast.success('Video uploaded!')
      } else {
        toast.error(data.error?.message || 'Video upload failed')
      }
    } catch { toast.error('Upload error — check Cloudinary settings') }
    setUploadingVideo(false)
  }

  const F: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
    <div>
      <label className="text-xs font-medium text-gray-500 mb-1 block">{label}</label>
      {children}
    </div>
  )

  const hasUnsavedMedia = s.mediaType === 'video' ? !s.videoUrl : !s.imageUrl

  return (
    <div className="fixed inset-0 z-50 flex" style={{ background: 'rgba(0,0,0,0.65)' }}>
      <div className="relative bg-white w-full max-w-2xl ml-auto flex flex-col h-full overflow-hidden shadow-2xl">

        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b flex-shrink-0" style={{ borderColor: '#E5E7EB' }}>
          <button type="button" onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded" title="Discard">
            <ArrowLeft size={16} />
          </button>
          <div className="flex-1">
            <h2 className="font-semibold text-gray-900">Edit Slide</h2>
            <p className="text-xs text-gray-400">Click Save Slide to apply — then Save Banner to publish</p>
          </div>
          <button type="button" onClick={onClose} className="btn btn-secondary btn-sm">Discard</button>
          <button type="button"
            onClick={() => { onUpdate(s); onClose() }}
            disabled={hasUnsavedMedia}
            className="btn btn-primary flex items-center gap-2 btn-sm"
            title={hasUnsavedMedia ? 'Upload media first' : ''}>
            <Check size={13} /> Save Slide
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">

          {/* Live preview */}
          <div className="relative rounded-xl overflow-hidden flex-shrink-0" style={{ aspectRatio: '16/7', minHeight: 100 }}>
            {s.mediaType === 'video' && s.videoUrl ? (
              <video src={s.videoUrl} autoPlay muted loop playsInline className="absolute inset-0 w-full h-full object-cover" />
            ) : s.imageUrl ? (
              <img src={s.imageUrl} alt="preview"
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: s.imageFocus || 'center' }} />
            ) : (
              <div className="absolute inset-0" style={{ background: 'linear-gradient(135deg,#0D0806,#2C1810)' }} />
            )}
            <div className="absolute inset-0 flex flex-col justify-center px-5"
              style={{ background: getOverlayGradient('dark') }}>
              {s.badgeText && <p className="text-xs tracking-widest uppercase mb-1" style={{ color: '#C9A84C' }}>{s.badgeText}</p>}
              {(s.heading || s.headingItalic) && (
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
            <span className="absolute top-2 right-2 text-xs bg-black/60 text-white px-2 py-0.5 rounded" style={{ fontSize: 9 }}>
              PREVIEW
            </span>
          </div>

          {/* Media type toggle */}
          <div>
            <p className="text-xs font-medium text-gray-500 mb-2">Media Type</p>
            <div className="grid grid-cols-2 gap-2">
              {(['image', 'video'] as const).map(type => (
                <button key={type} type="button"
                  onClick={() => setField('mediaType', type)}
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
              <p className="text-xs font-medium text-gray-500 mb-2">
                Slide Image <span className="text-red-500">*</span>
              </p>
              <input ref={imageRef} type="file" className="hidden" accept="image/jpeg,image/png,image/webp"
                onChange={e => e.target.files?.[0] && uploadImage(e.target.files[0])} />
              {s.imageUrl ? (
                <div className="space-y-2">
                  <div className="relative rounded-lg overflow-hidden border border-gray-200 group"
                    style={{ height: 140, cursor: 'crosshair' }}
                    onClick={e => {
                      const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect()
                      const x = Math.round(((e.clientX - r.left) / r.width) * 100)
                      const y = Math.round(((e.clientY - r.top) / r.height) * 100)
                      setField('imageFocus', `${x}% ${y}%`)
                      toast.success(`Focus: ${x}% ${y}%`, { duration: 1200 })
                    }}>
                    <img src={s.imageUrl} alt="" className="w-full h-full object-cover pointer-events-none"
                      style={{ objectPosition: s.imageFocus || 'center' }} />
                    {(() => {
                      const p = (s.imageFocus || '50% 50%').split(' ')
                      const px = parseFloat(p[0]) || 50
                      const py = parseFloat(p[1]) || 50
                      return (
                        <div className="absolute pointer-events-none"
                          style={{ left: `${px}%`, top: `${py}%`, transform: 'translate(-50%,-50%)' }}>
                          <div style={{ width: 26, height: 26, borderRadius: '50%', border: '2px solid white', boxShadow: '0 0 0 1px rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <div style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--crimson)', boxShadow: '0 0 0 2px white' }} />
                          </div>
                        </div>
                      )
                    })()}
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 bg-black/10 transition-opacity">
                      <span className="text-white text-xs bg-black/50 px-2 py-1 rounded">Click to set focus point</span>
                    </div>
                    <span className="absolute bottom-1 right-2 text-white bg-black/50 px-1.5 py-0.5 rounded font-mono pointer-events-none" style={{ fontSize: 9 }}>
                      {s.imageFocus || 'center'}
                    </span>
                  </div>
                  <button type="button" onClick={() => imageRef.current?.click()} disabled={uploadingImage}
                    className="btn btn-secondary btn-sm flex items-center gap-1 w-full justify-center">
                    <Upload size={11} /> {uploadingImage ? 'Uploading...' : 'Change Image'}
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => imageRef.current?.click()} disabled={uploadingImage}
                  className="w-full h-24 border-2 border-dashed rounded-lg flex flex-col items-center justify-center gap-2 hover:border-red-300 transition-colors"
                  style={{ borderColor: '#E5E7EB' }}>
                  {uploadingImage
                    ? <><div className="w-5 h-5 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" /><p className="text-xs text-gray-500">Uploading...</p></>
                    : <><Upload size={18} className="text-gray-400" /><p className="text-xs text-gray-400">Click to upload image</p><p className="text-xs text-gray-300">JPEG, PNG, WebP · Recommended 1920×1080</p></>}
                </button>
              )}
            </div>
          )}

          {/* Video upload */}
          {s.mediaType === 'video' && (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-2">
                Slide Video <span className="text-red-500">*</span>
              </p>
              <input ref={videoRef} type="file" className="hidden"
                accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                onChange={e => e.target.files?.[0] && uploadVideo(e.target.files[0])} />
              {s.videoUrl ? (
                <div className="space-y-2">
                  <div className="relative rounded-lg overflow-hidden border border-gray-200 bg-black" style={{ height: 140 }}>
                    <video src={s.videoUrl} autoPlay muted loop playsInline className="w-full h-full object-cover" />
                    <span className="absolute top-2 left-2 text-xs bg-black/60 text-white px-2 py-0.5 rounded flex items-center gap-1">
                      <Video size={9} /> Video set
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => videoRef.current?.click()} disabled={uploadingVideo}
                      className="btn btn-secondary btn-sm flex items-center gap-1 flex-1 justify-center">
                      <Upload size={11} /> {uploadingVideo ? 'Uploading...' : 'Replace'}
                    </button>
                    <button type="button" onClick={() => setField('videoUrl', '')}
                      className="btn btn-danger btn-sm flex items-center gap-1">
                      <X size={11} /> Remove
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <button type="button" onClick={() => videoRef.current?.click()} disabled={uploadingVideo}
                    className="w-full h-24 border-2 border-dashed rounded-lg flex flex-col items-center justify-center gap-2 hover:border-red-300 transition-colors"
                    style={{ borderColor: '#E5E7EB' }}>
                    {uploadingVideo
                      ? <><div className="w-5 h-5 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" /><p className="text-xs text-gray-500">Uploading...</p></>
                      : <><Video size={18} className="text-gray-400" /><p className="text-xs text-gray-400">Click to upload video</p><p className="text-xs text-gray-300">MP4, WebM or MOV · Max 50MB</p></>}
                  </button>
                  <p className="text-xs text-gray-400 text-center">or paste a URL</p>
                  <input className="input text-xs" value={s.videoUrl}
                    onChange={e => setField('videoUrl', e.target.value)}
                    placeholder="https://res.cloudinary.com/..." />
                </div>
              )}
            </div>
          )}

          <div className="border-t" style={{ borderColor: '#F3F4F6' }} />

          {/* Text & CTA */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">Text & CTA</p>
            <F label="Badge Text">
              <input className="input" value={s.badgeText}
                onChange={e => setField('badgeText', e.target.value)}
                placeholder="e.g. New Collection 2025" />
            </F>
            <div className="grid grid-cols-2 gap-3">
              <F label="Heading">
                <input className="input" value={s.heading}
                  onChange={e => setField('heading', e.target.value)}
                  placeholder="e.g. Draped in" />
              </F>
              <F label="Heading Italic">
                <input className="input" value={s.headingItalic}
                  onChange={e => setField('headingItalic', e.target.value)}
                  placeholder="e.g. Royal Elegance" />
              </F>
            </div>
            <F label="Subheading">
              <textarea className="input" rows={2} value={s.subheading}
                onChange={e => setField('subheading', e.target.value)}
                placeholder="Short description..." />
            </F>
            <div className="grid grid-cols-2 gap-3">
              <F label="Primary Button Label">
                <input className="input" value={s.ctaLabel}
                  onChange={e => setField('ctaLabel', e.target.value)}
                  placeholder="Shop Now" />
              </F>
              <F label="Primary Button URL">
                <input className="input" value={s.ctaUrl}
                  onChange={e => setField('ctaUrl', e.target.value)}
                  placeholder="/shop" />
              </F>
              <F label="Secondary Button Label">
                <input className="input" value={s.ctaSecondaryLabel}
                  onChange={e => setField('ctaSecondaryLabel', e.target.value)}
                  placeholder="New Arrivals (optional)" />
              </F>
              <F label="Secondary Button URL">
                <input className="input" value={s.ctaSecondaryUrl}
                  onChange={e => setField('ctaSecondaryUrl', e.target.value)}
                  placeholder="/shop?filter=new" />
              </F>
            </div>

            {/* Duration — image slides only */}
            {s.mediaType === 'image' && (
              <div className="pt-3 border-t" style={{ borderColor: '#F3F4F6' }}>
                <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide mb-3">
                  Display Duration
                </p>
                <F label="Seconds to show this slide (image slides only)">
                  <div className="flex items-center gap-4">
                    <input type="range" min={2} max={20} step={1}
                      value={s.slideDuration ?? 5}
                      onChange={e => setField('slideDuration', Number(e.target.value) as any)}
                      className="flex-1" style={{ accentColor: 'var(--crimson)' }} />
                    <div className="w-16 text-center flex-shrink-0">
                      <span className="text-2xl font-bold" style={{ color: 'var(--crimson)' }}>
                        {s.slideDuration ?? 5}
                      </span>
                      <span className="text-xs text-gray-400 block">seconds</span>
                    </div>
                  </div>
                </F>
                <p className="text-xs text-gray-400 mt-1.5">
                  Videos play to completion before advancing regardless of this setting.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── BannerEditor ─────────────────────────────────────────────────────────────

function BannerEditor({ initial, onSave, onCancel, displayOrder }: {
  initial: BannerEditorState
  onSave: (b: BannerEditorState) => Promise<void>
  onCancel: () => void
  displayOrder: number
}) {
  const [state, setState] = useState<BannerEditorState>(initial)
  const [editingIdx, setEditingIdx] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [cloudName, setCloudName] = useState<string | null>(null)

  // Re-initialise when initial changes (different banner opened)
  useEffect(() => { setState(initial); setEditingIdx(null) }, [initial])

  useEffect(() => {
    supabase.from('site_config').select('value').eq('key', 'cloudinary_cloud_name').single()
      .then(({ data }) => setCloudName(data?.value || null))
  }, [])

  const addSlide = () => {
    const next = [...state.slides, blankSlide()]
    setState(p => ({ ...p, slides: next }))
    setEditingIdx(next.length - 1)
  }

  const updateSlide = useCallback((idx: number, updated: Slide) =>
    setState(p => ({ ...p, slides: p.slides.map((s, i) => i === idx ? updated : s) })), [])

  const deleteSlide = (idx: number) => {
    if (state.slides.length <= 1) { toast.error('A banner must have at least one slide'); return }
    if (!confirm(`Delete Slide ${idx + 1}?`)) return
    setState(p => ({ ...p, slides: p.slides.filter((_, i) => i !== idx) }))
    if (editingIdx === idx) setEditingIdx(null)
    else if (editingIdx !== null && editingIdx > idx) setEditingIdx(editingIdx - 1)
  }

  const moveSlide = (idx: number, dir: 'up' | 'down') => {
    const swap = dir === 'up' ? idx - 1 : idx + 1
    if (swap < 0 || swap >= state.slides.length) return
    const next = [...state.slides];
    [next[idx], next[swap]] = [next[swap], next[idx]]
    setState(p => ({ ...p, slides: next }))
  }

  const handleSave = async () => {
    // Validate all slides have media
    const invalid = state.slides.filter(s =>
      s.mediaType === 'video' ? !s.videoUrl : !s.imageUrl
    )
    if (invalid.length > 0) {
      toast.error(`${invalid.length} slide(s) are missing media — upload an image or video for each`)
      return
    }
    // Validate CTAs have URLs if labels are set
    const badCta = state.slides.filter(s => s.ctaLabel && !s.ctaUrl)
    if (badCta.length > 0) {
      toast.error('Some slides have a CTA label but no URL — add a URL or clear the label')
      return
    }
    setSaving(true)
    try { await onSave(state) }
    catch (e: any) { toast.error('Save failed: ' + e.message) }
    setSaving(false)
  }

  return (
    <div className="card p-5 border-2 mb-6" style={{ borderColor: 'var(--crimson)' }}>
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <Layers size={18} style={{ color: 'var(--crimson)' }} />
          <h2 className="font-semibold text-gray-900">{state.id ? 'Edit Banner' : 'New Banner'}</h2>
          <span className="text-xs text-gray-400">{state.slides.length} slide{state.slides.length !== 1 ? 's' : ''}</span>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="btn btn-secondary btn-sm">Cancel</button>
          <button type="button" onClick={handleSave} disabled={saving}
            className="btn btn-primary btn-sm flex items-center gap-2">
            {saving && <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />}
            {saving ? 'Saving...' : '💾 Save Banner'}
          </button>
        </div>
      </div>

      {/* Global settings */}
      <div className="flex flex-wrap gap-4 p-4 rounded-xl mb-5" style={{ background: '#F9FAFB', border: '1px solid #E5E7EB' }}>
        <div className="flex-1 min-w-36">
          <label className="text-xs font-medium text-gray-500 mb-1.5 block">Overlay Style</label>
          <select className="input" value={state.overlayStyle}
            onChange={e => setState(p => ({ ...p, overlayStyle: e.target.value }))}>
            {OVERLAYS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div className="flex-1 min-w-36">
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
            <span className="text-gray-700 font-medium">Active on storefront</span>
          </label>
        </div>
      </div>

      {state.slides.length > 1 && (
        <p className="text-xs text-gray-400 flex items-center gap-1.5 mb-3 px-1">
          <Layers size={11} />
          {state.slides.length} slides — image slides rotate per duration, videos play to end
        </p>
      )}

      {/* Slide grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
        {state.slides.map((slide, idx) => (
          <SlideCard
            key={idx}
            slide={slide}
            index={idx}
            total={state.slides.length}
            overlayStyle={state.overlayStyle}
            textColor={state.textColor}
            isActive={editingIdx === idx}
            onEdit={() => setEditingIdx(idx)}
            onDelete={() => deleteSlide(idx)}
            onMoveUp={() => moveSlide(idx, 'up')}
            onMoveDown={() => moveSlide(idx, 'down')}
          />
        ))}
        <button type="button" onClick={addSlide}
          className="rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-2 hover:border-red-300 transition-colors"
          style={{ aspectRatio: '16/7', minHeight: 120, borderColor: '#E5E7EB' }}>
          <Plus size={20} className="text-gray-300" />
          <p className="text-xs font-medium text-gray-400">Add Slide</p>
        </button>
      </div>

      {editingIdx !== null && editingIdx < state.slides.length && (
        <SlideEditor
          slide={state.slides[editingIdx]}
          cloudName={cloudName}
          onUpdate={updated => updateSlide(editingIdx, updated)}
          onClose={() => setEditingIdx(null)}
        />
      )}
    </div>
  )
}

// ─── BannerListCard ───────────────────────────────────────────────────────────

function BannerListCard({ banner, index, total, onEdit, onDelete, onToggle, onMoveUp, onMoveDown }: {
  banner: BannerRow; index: number; total: number
  onEdit: () => void; onDelete: () => Promise<void> | void
  onToggle: () => Promise<void> | void; onMoveUp: () => Promise<void> | void
  onMoveDown: () => Promise<void> | void
  key?: any
}) {
  // Memoised so re-parsing doesn't happen on unrelated parent re-renders
  const { slides, slideCount } = useMemo(() => {
    const s = parseSlidesFromRow(banner)
    return { slides: s, slideCount: s.length }
  }, [banner.slides, banner.image_url, banner.video_url, banner.video_urls])

  const first = slides[0]

  return (
    <div className="card p-0 overflow-hidden flex flex-col sm:flex-row">
      <div className="relative flex-shrink-0 sm:w-40 bg-gray-100" style={{ minHeight: 80 }}>
        {first?.mediaType === 'video' && first.videoUrl ? (
          <video src={first.videoUrl} autoPlay muted loop playsInline className="absolute inset-0 w-full h-full object-cover" />
        ) : first?.imageUrl ? (
          <img src={first.imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover"
            style={{ objectPosition: first.imageFocus || 'center' }} />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center" style={{ background: '#1A0E0A' }}>
            <ImageIcon size={20} className="text-white/20" />
          </div>
        )}
        <div className="absolute top-1.5 left-1.5 flex gap-1">
          <span className="text-xs bg-black/60 text-white px-1.5 py-0.5 rounded" style={{ fontSize: 9 }}>#{index + 1}</span>
          {slideCount > 1 && (
            <span className="text-xs bg-black/60 text-white px-1.5 py-0.5 rounded flex items-center gap-0.5" style={{ fontSize: 9 }}>
              <Layers size={8} /> {slideCount}
            </span>
          )}
        </div>
      </div>

      <div className="flex-1 flex items-center gap-3 px-4 py-3 min-w-0">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5 flex-wrap">
            <p className="font-semibold text-gray-900 truncate text-sm">
              {first?.heading || '(No heading)'}{first?.headingItalic ? ` ${first.headingItalic}` : ''}
            </p>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${banner.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
              {banner.is_active ? 'Active' : 'Hidden'}
            </span>
          </div>
          {first?.subheading && <p className="text-xs text-gray-400 truncate">{first.subheading}</p>}
          <div className="flex gap-3 mt-1 text-xs text-gray-400 flex-wrap">
            {first?.ctaLabel && <span>CTA: {first.ctaLabel} → {first.ctaUrl}</span>}
            <span>{banner.overlay_style || 'dark'} overlay · {banner.text_color || 'white'} text</span>
          </div>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button type="button" onClick={onMoveUp} disabled={index === 0} className="p-1.5 hover:bg-gray-100 rounded disabled:opacity-30"><ChevronUp size={14} /></button>
          <button type="button" onClick={onMoveDown} disabled={index === total - 1} className="p-1.5 hover:bg-gray-100 rounded disabled:opacity-30"><ChevronDown size={14} /></button>
          <button type="button" onClick={onEdit} className="p-1.5 hover:bg-gray-100 rounded"><Edit2 size={14} style={{ color: 'var(--crimson)' }} /></button>
          <button type="button" onClick={onToggle} className="p-1.5 hover:bg-gray-100 rounded">
            {banner.is_active ? <EyeOff size={14} className="text-gray-400" /> : <Eye size={14} className="text-green-500" />}
          </button>
          <button type="button" onClick={onDelete} className="p-1.5 hover:bg-red-50 rounded"><Trash2 size={14} className="text-red-400" /></button>
        </div>
      </div>
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function BannersPage() {
  const [banners, setBanners] = useState<BannerRow[]>([])
  const [loading, setLoading] = useState(true)
  const [editingBanner, setEditingBanner] = useState<BannerEditorState | null>(null)
  const { confirm, ConfirmModal } = useConfirm()

  useEffect(() => {
    supabase.from('banners').select('*').order('display_order')
      .then(({ data, error }) => {
        if (error) toast.error('Failed to load banners: ' + error.message)
        setBanners((data || []) as BannerRow[])
        setLoading(false)
      })
  }, [])

  const handleSave = async (state: BannerEditorState) => {
    const order = state.id
      ? banners.find(b => b.id === state.id)?.display_order ?? banners.length + 1
      : banners.length + 1
    const payload = buildPayload(state, order)

    if (state.id) {
      const { data, error } = await supabase.from('banners').update(payload).eq('id', state.id).select().single()
      if (error) throw new Error(error.message)
      const saved = data as BannerRow
      if ('slides' in saved && saved.slides === null && payload.slides) {
        toast('⚠️ Run add-banner-slides.sql in Supabase to enable multi-slide banners', { duration: 8000, icon: '⚠️' })
      }
      setBanners(prev => prev.map(b => b.id === state.id ? saved : b))
      toast.success('Banner saved!')
    } else {
      const { data, error } = await supabase.from('banners').insert(payload).select().single()
      if (error) throw new Error(error.message)
      setBanners(prev => [...prev, data as BannerRow])
      toast.success('Banner created!')
    }
    setEditingBanner(null)
  }

  const toggleActive = async (id: string, current: boolean) => {
    const { error } = await supabase.from('banners').update({ is_active: !current }).eq('id', id)
    if (error) { toast.error('Failed to update: ' + error.message); return }
    setBanners(prev => prev.map(b => b.id === id ? { ...b, is_active: !current } : b))
  }

  const deleteBanner = async (id: string) => {
    const ok = await confirm({ title: 'Delete Banner?', message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true })
    if (!ok) return
    const { error } = await supabase.from('banners').delete().eq('id', id)
    if (error) { toast.error('Delete failed: ' + error.message); return }
    setBanners(prev => prev.filter(b => b.id !== id))
    toast.success('Banner deleted')
  }

  const moveOrder = async (id: string, dir: 'up' | 'down') => {
    const idx = banners.findIndex(b => b.id === id)
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1
    if (swapIdx < 0 || swapIdx >= banners.length) return
    const a = banners[idx], b2 = banners[swapIdx]
    const [r1, r2] = await Promise.all([
      supabase.from('banners').update({ display_order: b2.display_order }).eq('id', a.id),
      supabase.from('banners').update({ display_order: a.display_order }).eq('id', b2.id),
    ])
    if (r1.error || r2.error) { toast.error('Reorder failed'); return }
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
          <button type="button" onClick={() => setEditingBanner({ id: null, slides: [blankSlide()], overlayStyle: 'dark', textColor: 'white', isActive: true })}
            className="btn btn-primary flex items-center gap-2">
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

        {loading ? (
          <div className="space-y-3">
            {[1, 2].map(i => <div key={i} className="skeleton h-20 rounded-xl" />)}
          </div>
        ) : (
          <div className="space-y-3">
            {banners.map((b, idx) => (
              <BannerListCard
                key={b.id} banner={b} index={idx} total={banners.length}
                onEdit={() => setEditingBanner({ id: b.id, slides: parseSlidesFromRow(b), overlayStyle: b.overlay_style || 'dark', textColor: b.text_color || 'white', isActive: b.is_active })}
                onDelete={() => deleteBanner(b.id)}
                onToggle={() => toggleActive(b.id, b.is_active)}
                onMoveUp={() => moveOrder(b.id, 'up')}
                onMoveDown={() => moveOrder(b.id, 'down')}
              />
            ))}
            {banners.length === 0 && (
              <div className="card p-12 text-center">
                <Layers size={32} className="mx-auto mb-3 text-gray-200" />
                <p className="text-sm text-gray-400 mb-4">No banners yet</p>
                <button type="button"
                  onClick={() => setEditingBanner({ id: null, slides: [blankSlide()], overlayStyle: 'dark', textColor: 'white', isActive: true })}
                  className="btn btn-primary btn-sm">
                  <Plus size={13} /> Create First Banner
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {ConfirmModal}
    </AdminLayout>
  )
}
