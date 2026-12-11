'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { getShopText, normaliseShopType, SHOP_TEXT_KEYS, type ShopText, type ShopType } from '@/lib/shop-text'

// Example hints for admin forms, by shop type
const EXAMPLES: Record<ShopType, { productName: string; categoryName: string; saleDescription: string }> = {
  textile: {
    productName: 'e.g. Kanjivaram Silk Saree',
    categoryName: 'e.g. Silk Sarees',
    saleDescription: 'e.g. Up to 40% off on select sarees',
  },
  jewellery: {
    productName: 'e.g. 22K Gold Temple Necklace',
    categoryName: 'e.g. Necklaces',
    saleDescription: 'e.g. Flat 20% off on making charges',
  },
}

let cached: Record<string, string> | null = null

/** The shop's wording (from admin Config → Shop Type & Wording), loaded once per visit */
export function useShopText(): ShopText & { examples: typeof EXAMPLES[ShopType] } {
  const [cfg, setCfg] = useState<Record<string, string> | null>(cached)
  useEffect(() => {
    if (cached) return
    supabase.from('site_config').select('key, value').in('key', SHOP_TEXT_KEYS).then(({ data }) => {
      const c: Record<string, string> = {}
      data?.forEach((r: any) => { if (r.value != null) c[r.key] = r.value })
      cached = c
      setCfg(c)
    })
  }, [])
  const text = getShopText(cfg)
  return { ...text, examples: EXAMPLES[normaliseShopType(cfg?.shop_type)] }
}
