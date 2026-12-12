import { ImageResponse } from 'next/og'

// App icon for the admin panel when the owner adds it to a phone's home screen.
// Drawn from the shop's own settings (short name + main colour), so every shop
// gets its own icon without uploading anything. Paths: /app-icon/192.png etc.
// (ending in .png keeps them outside the login check in middleware.ts).

export const runtime = 'edge'
export const revalidate = 3600

const SIZES = [180, 192, 512]
const HEX = /^#[0-9a-f]{6}$/i

async function shopLook(): Promise<{ label: string; colour: string }> {
  let short = '', name = '', colour = ''
  try {
    const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/site_config?select=key,value&key=in.(brand_short_name,brand_name,color_primary)`
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
    const res = await fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}` }, next: { revalidate: 3600 } })
    if (res.ok) for (const r of (await res.json()) as { key: string; value: string }[]) {
      if (r.key === 'brand_short_name') short = (r.value || '').trim()
      if (r.key === 'brand_name') name = (r.value || '').trim()
      if (r.key === 'color_primary') colour = (r.value || '').trim()
    }
  } catch { /* fall back to defaults below */ }
  const fromName = name.split(/\s+/).filter(Boolean).map(w => w[0]).join('')
  const label = (short || fromName || 'A').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'A'
  return { label, colour: HEX.test(colour) ? colour : '#8B1A2B' }
}

export async function GET(_req: Request, { params }: { params: { file: string } }) {
  const size = Number(String(params.file).replace(/\.png$/, ''))
  if (!SIZES.includes(size) || !String(params.file).endsWith('.png')) return new Response('Not found', { status: 404 })
  const { label, colour } = await shopLook()
  const big = Math.round(size * (label.length <= 2 ? 0.36 : label.length === 3 ? 0.28 : 0.22))
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: colour, color: 'white' }}>
        <div style={{ fontSize: big, fontWeight: 700, letterSpacing: size * 0.01, lineHeight: 1 }}>{label}</div>
        <div style={{ fontSize: Math.round(size * 0.09), marginTop: size * 0.05, letterSpacing: size * 0.012, opacity: 0.85 }}>ADMIN</div>
      </div>
    ),
    { width: size, height: size },
  )
}
