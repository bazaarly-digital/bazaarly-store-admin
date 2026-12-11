'use client'
// Jewellery product details (decision 34): metal, purity, gross weight,
// net weight, stone details, making charges, HUID.
// Shown in place of fabric / weave / origin when the shop type is jewellery.

import { SHOP_PROFILE } from '@/lib/shop-text'

export type JewelleryValues = {
  metal: string
  purity: string
  gross_weight_g: string
  net_weight_g: string
  stone_details: string
  making_charges: string
  huid: string
}

export const EMPTY_JEWELLERY: JewelleryValues = {
  metal: '', purity: '', gross_weight_g: '', net_weight_g: '',
  stone_details: '', making_charges: '', huid: '',
}

/** From a products row (numbers become text for the inputs) */
export function jewelleryFromRow(r: any): JewelleryValues {
  const t = (v: any) => (v === null || v === undefined ? '' : String(v))
  return {
    metal: t(r?.metal), purity: t(r?.purity),
    gross_weight_g: t(r?.gross_weight_g), net_weight_g: t(r?.net_weight_g),
    stone_details: t(r?.stone_details), making_charges: t(r?.making_charges), huid: t(r?.huid),
  }
}

/** For saving to the products table */
export function jewelleryToRow(v: JewelleryValues) {
  const n = (s: string) => {
    const x = Number(String(s).replace(',', '.'))
    return s.trim() === '' || !Number.isFinite(x) ? null : x
  }
  return {
    metal: v.metal.trim() || null,
    purity: v.purity.trim() || null,
    gross_weight_g: n(v.gross_weight_g),
    net_weight_g: n(v.net_weight_g),
    stone_details: v.stone_details.trim() || null,
    making_charges: v.making_charges.trim() || null,
    huid: v.huid.trim().toUpperCase() || null,
  }
}

/** Returns a message if something is wrong, or '' */
export function checkJewellery(v: JewelleryValues): string {
  const g = Number(v.gross_weight_g), nw = Number(v.net_weight_g)
  if (v.gross_weight_g && v.net_weight_g && nw > g) return 'Net weight cannot be more than gross weight'
  // HUID: 6 letters/numbers (BIS hallmark unique ID)
  if (v.huid.trim() && !/^[A-Za-z0-9]{6}$/.test(v.huid.trim())) return 'HUID should be 6 letters or numbers (as stamped on the piece)'
  return ''
}

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode; col2?: boolean }> = ({ label, hint, children, col2 }) => (
  <div className={col2 ? 'col-span-2' : ''}>
    <label className="text-xs text-gray-600 font-medium mb-1 block">{label}</label>
    {children}
    {hint && <p className="text-xs text-gray-400 mt-0.5">{hint}</p>}
  </div>
)

export default function JewelleryFields({ value, onChange, metals, idPrefix = 'jw' }: {
  value: JewelleryValues
  onChange: (v: JewelleryValues) => void
  metals: string[]
  idPrefix?: string
}) {
  const set = (k: keyof JewelleryValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    onChange({ ...value, [k]: e.target.value })
  return (
    <>
      <Field label="Metal">
        <select className="input" value={value.metal} onChange={set('metal')}>
          <option value="">Select metal...</option>
          {[...metals, ...(value.metal && !metals.includes(value.metal) ? [value.metal] : [])].map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </Field>
      <Field label="Purity">
        <input className="input" list={`${idPrefix}-purity`} value={value.purity} onChange={set('purity')} placeholder="22K, 18K, 925 Sterling..." />
        <datalist id={`${idPrefix}-purity`}>{SHOP_PROFILE.puritySuggestions.map(p => <option key={p} value={p} />)}</datalist>
      </Field>
      <Field label="Gross Weight (grams)" hint="Whole piece, with stones">
        <input className="input" type="number" step="0.001" min="0" value={value.gross_weight_g} onChange={set('gross_weight_g')} />
      </Field>
      <Field label="Net Weight (grams)" hint="Metal only">
        <input className="input" type="number" step="0.001" min="0" value={value.net_weight_g} onChange={set('net_weight_g')} />
      </Field>
      <Field label="Stone Details" col2>
        <input className="input" value={value.stone_details} onChange={set('stone_details')} placeholder="e.g. 12 diamonds, 0.35 ct, VS-GH · or Ruby & emerald" />
      </Field>
      <Field label="Making Charges" hint="Shown to customers for information. The price above is the final price.">
        <input className="input" value={value.making_charges} onChange={set('making_charges')} placeholder="e.g. 12% or ₹850" />
      </Field>
      <Field label="HUID (hallmark number)" hint="6 characters, from the BIS hallmark">
        <input className="input" value={value.huid} onChange={set('huid')} maxLength={6} placeholder="e.g. AB12C3" style={{ textTransform: 'uppercase' }} />
      </Field>
    </>
  )
}
