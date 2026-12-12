import type { Metadata, Viewport } from 'next'
import './globals.css'
import { Toaster } from 'react-hot-toast'
import { createClient } from '@supabase/supabase-js'

async function getBrandName(): Promise<string> {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )
    const { data } = await supabase.from('site_config').select('value').eq('key', 'brand_name').maybeSingle()
    return data?.value || process.env.NEXT_PUBLIC_BRAND_NAME || 'Store Admin'
  } catch { return process.env.NEXT_PUBLIC_BRAND_NAME || 'Store Admin' }
}

// Fix #8 — viewport exported separately as required by Next.js 14
// Putting viewport inside generateMetadata causes a build warning
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#8B1A2B',
}

export async function generateMetadata(): Promise<Metadata> {
  const brandName = await getBrandName()
  return {
    title: `${brandName} — Admin Panel`,
    description: `Admin Panel for ${brandName}`,
    // Phone app (see app/manifest.ts): iPhone home-screen icon and full-screen mode
    icons: { apple: '/app-icon/180.png' },
    appleWebApp: { capable: true, title: 'Admin', statusBarStyle: 'default' },
  }
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
      </head>
      <body>
        {children}
        <Toaster position="top-right" toastOptions={{ duration: 3000 }} />
      </body>
    </html>
  )
}
