import { MetadataRoute } from 'next'
import { createClient } from '@supabase/supabase-js'

// Lets the owner add the admin panel to a phone's home screen as an app
// (Chrome: menu → "Add to Home screen" / "Install app"; iPhone Safari: Share →
// "Add to Home Screen"). Opens straight on the dashboard, without the browser bar.

async function brand(): Promise<{ name: string; short: string }> {
  try {
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
    const { data } = await supabase.from('site_config').select('key,value').in('key', ['brand_name', 'brand_short_name'])
    const get = (k: string) => (data?.find((r: any) => r.key === k)?.value || '').trim()
    const name = get('brand_name') || process.env.NEXT_PUBLIC_BRAND_NAME || 'Store'
    return { name, short: get('brand_short_name') || name.split(/\s+/)[0] }
  } catch { return { name: process.env.NEXT_PUBLIC_BRAND_NAME || 'Store', short: 'Store' } }
}

export const revalidate = 3600

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { name, short } = await brand()
  return {
    id: '/dashboard',
    name: `${name} Admin`,
    short_name: `${short} Admin`.slice(0, 20),
    description: `Orders, products and settings for ${name}`,
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    background_color: '#FFFFFF',
    theme_color: '#8B1A2B',
    icons: [
      { src: '/app-icon/192.png', sizes: '192x192', type: 'image/png' },
      { src: '/app-icon/512.png', sizes: '512x512', type: 'image/png' },
      { src: '/app-icon/512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    lang: 'en-IN',
  }
}
