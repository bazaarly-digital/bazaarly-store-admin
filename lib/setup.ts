// Shop setup screen (admin → Setup): the steps, the checks on every field and
// the ready-made policy texts. No React here, so it can be tested on its own.
//
// Everything is saved in site_config, the same settings the Config page edits:
//   store_launch_status   'coming_soon' (new shop, hidden) or 'live'. Missing = live
//                         (shops set up before this screen existed, like SKSS).
//   store_setup_progress  JSON: { done: [step ids], finished: boolean }

export type Cfg = Record<string, string>

export const LAUNCH_KEY = 'store_launch_status'
export const PROGRESS_KEY = 'store_setup_progress'

export interface Progress { done: string[]; finished: boolean }

export function readProgress(cfg: Cfg): Progress {
  try {
    const p = JSON.parse(cfg[PROGRESS_KEY] || '{}')
    return { done: Array.isArray(p.done) ? p.done.filter((x: any) => typeof x === 'string') : [], finished: p.finished === true }
  } catch { return { done: [], finished: false } }
}

/** A shop that has never been through setup and is still hidden from customers */
export function needsSetup(cfg: Cfg): boolean {
  return (cfg[LAUNCH_KEY] || '').trim() === 'coming_soon' && !readProgress(cfg).finished
}
export function isComingSoon(cfg: Cfg): boolean {
  return (cfg[LAUNCH_KEY] || '').trim() === 'coming_soon'
}

// ── The steps ──────────────────────────────────────────────────────
export interface StepDef {
  id: string
  title: string
  short: string          // label in the progress bar
  intro: string
  /** Needed before the store can open */
  required: boolean
  /** Settings this step saves */
  keys: string[]
}

export const STEPS: StepDef[] = [
  { id: 'password', title: 'Your password', short: 'Password', required: true, keys: [],
    intro: 'Choose your own password for this admin panel. Only you should know it — not even Bazaarly staff.' },
  { id: 'business', title: 'Business details', short: 'Business', required: true,
    keys: ['brand_name', 'brand_short_name', 'brand_subtitle', 'brand_tagline', 'gstin', 'business_address'],
    intro: 'How your shop appears on the website, on invoices and in emails.' },
  { id: 'contact', title: 'Contact & order alerts', short: 'Contact', required: true,
    keys: ['whatsapp_number', 'support_email', 'business_email', 'contact_hours', 'contact_map_url',
           'setup_admin_email', 'instagram_url', 'facebook_url', 'youtube_url'],
    intro: 'How customers reach you, and where we send an email when a new order arrives.' },
  { id: 'look', title: 'Logo & colours', short: 'Look', required: false,
    keys: ['logo_url', 'color_primary', 'color_accent', 'color_background', 'color_page_bg'],
    intro: 'Your logo and the colours of your website.' },
  { id: 'homepage', title: 'Homepage heading', short: 'Homepage', required: false,
    keys: ['text_hero_heading', 'text_hero_heading_italic', 'text_store_blurb'],
    intro: 'The big heading customers see first, and a short line about your shop. Leave a box empty to use the suggestion shown in grey.' },
  { id: 'shipping', title: 'Shipping & returns', short: 'Shipping', required: true,
    keys: ['default_shipping_charge', 'free_shipping_above', 'estimated_delivery_days', 'return_window_days'],
    intro: 'What delivery costs, how long it takes, and how many days customers have to return an item.' },
  { id: 'payments', title: 'Online payments', short: 'Payments', required: true,
    keys: ['setup_razorpay_key_id', 'setup_razorpay_key_secret', 'setup_razorpay_webhook_secret',
           'default_gst_rate', 'enquiry_above_amount'],
    intro: 'Customers pay through your own Razorpay account; the money goes straight to your bank.' },
  { id: 'shiprocket', title: 'Shiprocket (optional)', short: 'Shiprocket', required: false,
    keys: ['shiprocket_email', 'setup_shiprocket_password', 'shiprocket_pickup_pincode'],
    intro: 'If you use Shiprocket to send parcels, connect it here. You can skip this and ship yourself.' },
  { id: 'pages', title: 'Optional pages', short: 'Pages', required: false,
    keys: ['page_weavers_enabled', 'page_fabric_guide_enabled', 'page_lookbook_enabled'],
    intro: 'Extra pages you can show on your website. You can switch them on or off any time.' },
  { id: 'policies', title: 'Policies & About us', short: 'Policies', required: true,
    keys: ['about_content', 'shipping_content', 'policy_content', 'privacy_content', 'terms_content'],
    intro: 'Razorpay and the law require these pages before you can take online payments. Start from our ready-made text, read it, and change anything that does not fit your shop.' },
  // id stays 'review' so progress saved by earlier versions still matches
  { id: 'review', title: 'Go live', short: 'Go live', required: false, keys: [],
    intro: 'The last step. Every earlier step must be finished; then switch to live payments and open your store. After this, the only thing left is adding your products.' },
]

/** Where Shiprocket picks up parcels: the setting, else the PIN code in the shop address */
export function pickupPincodeOf(c: Cfg): string {
  const own = String(c.shiprocket_pickup_pincode || '').trim()
  if (/^[1-9]\d{5}$/.test(own)) return own
  const m = String(c.business_address || '').match(/\b[1-9]\d{5}\b/)
  return m ? m[0] : ''
}

// ── Field checks ───────────────────────────────────────────────────
const t = (v: string | undefined) => String(v ?? '').trim()
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
const URL_RE = /^https:\/\/[^\s]+\.[^\s]+$/i
const HEX = /^#[0-9a-f]{6}$/i

/** 10-digit Indian mobile, or with +91 / 91 / 0 in front → "+91XXXXXXXXXX". Empty if not valid. */
export function normaliseIndianMobile(v: string): string {
  let d = t(v).replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return /^[6-9]\d{9}$/.test(d) ? `+91${d}` : ''
}

/** "SRK" from "Sri Radha Krishna Jewellers": used to suggest the order number prefix */
export function suggestShortName(name: string): string {
  const words = t(name).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
  const s = words.length > 1 ? words.map(w => w[0]).join('') : (words[0] || '').slice(0, 4)
  return s.slice(0, 6)
}

function money(v: string, { optional = false } = {}): string | null {
  const s = t(v)
  if (!s) return optional ? null : 'Required'
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return 'Enter an amount in rupees, numbers only (e.g. 99)'
  if (Number(s) > 10_000_000) return 'That amount looks too large'
  return null
}

/** Problems with this step's values: field key → message. Empty object = all good. */
export function validateStep(id: string, c: Cfg): Record<string, string> {
  const e: Record<string, string> = {}
  const need = (k: string, msg = 'Required') => { if (!t(c[k])) e[k] = msg }
  const optUrl = (k: string) => { if (t(c[k]) && !URL_RE.test(t(c[k]))) e[k] = 'Must be a full link starting with https://' }
  const optEmail = (k: string) => { if (t(c[k]) && !EMAIL.test(t(c[k]))) e[k] = 'Enter a valid email address' }

  switch (id) {
    case 'business':
      need('brand_name', 'Enter your shop name')
      if (t(c.brand_name) && t(c.brand_name).length < 2) e.brand_name = 'Too short'
      if (t(c.brand_name).length > 60) e.brand_name = 'Keep it under 60 characters'
      if (!/^[A-Z0-9]{2,6}$/.test(t(c.brand_short_name)))
        e.brand_short_name = '2 to 6 capital letters or numbers (used at the start of every order number)'
      if (t(c.gstin) && !GSTIN.test(t(c.gstin).toUpperCase()))
        e.gstin = 'A GSTIN has 15 characters, e.g. 29ABCDE1234F1Z5. Leave empty if you are not registered.'
      need('business_address', 'Enter your shop address (shown on invoices and the contact page)')
      if (t(c.business_address) && t(c.business_address).length < 15) e.business_address = 'Please enter the full address with city and PIN code'
      else if (t(c.business_address) && !/\b\d{6}\b/.test(t(c.business_address))) e.business_address = 'Please include the 6-digit PIN code'
      break
    case 'contact':
      if (!normaliseIndianMobile(c.whatsapp_number || '')) e.whatsapp_number = 'Enter a 10-digit mobile number that has WhatsApp'
      need('support_email', 'Enter the email customers can write to')
      optEmail('support_email')
      optEmail('business_email')
      need('setup_admin_email', 'Enter the email where new order alerts should go')
      optEmail('setup_admin_email')
      need('contact_hours', 'Enter your opening hours')
      optUrl('contact_map_url'); optUrl('instagram_url'); optUrl('facebook_url'); optUrl('youtube_url')
      break
    case 'look':
      for (const k of ['color_primary', 'color_accent', 'color_background', 'color_page_bg'])
        if (t(c[k]) && !HEX.test(t(c[k]))) e[k] = 'Colour code like #8B1A2B'
      optUrl('logo_url')
      break
    case 'homepage':
      if (t(c.text_hero_heading).length > 40) e.text_hero_heading = 'Keep it under 40 characters'
      if (t(c.text_hero_heading_italic).length > 40) e.text_hero_heading_italic = 'Keep it under 40 characters'
      if (t(c.text_store_blurb).length > 200) e.text_store_blurb = 'Keep it under 200 characters'
      break
    case 'shipping': {
      const sc = money(c.default_shipping_charge || ''); if (sc) e.default_shipping_charge = sc === 'Required' ? 'Enter 0 if delivery is always free' : sc
      const fs = money(c.free_shipping_above || '', { optional: true }); if (fs) e.free_shipping_above = fs
      if (!/^\d{1,2}(\s*-\s*\d{1,2})?$/.test(t(c.estimated_delivery_days))) e.estimated_delivery_days = 'Days, e.g. 5 or 5-7'
      else { const [a, b] = t(c.estimated_delivery_days).split('-').map(x => Number(x.trim())); if (b !== undefined && b < a) e.estimated_delivery_days = 'The second number must be bigger, e.g. 5-7' }
      const r = t(c.return_window_days)
      if (!/^\d{1,2}$/.test(r) || Number(r) < 1 || Number(r) > 60) e.return_window_days = 'Number of days from 1 to 60'
      break
    }
    case 'payments': {
      const id_ = t(c.setup_razorpay_key_id)
      if (!/^rzp_(test|live)_[A-Za-z0-9]{6,}$/.test(id_)) e.setup_razorpay_key_id = 'Starts with rzp_test_ (testing) or rzp_live_ (real payments)'
      need('setup_razorpay_key_secret', 'Enter the Key Secret shown with the Key ID in Razorpay')
      const g = t(c.default_gst_rate)
      if (!/^\d{1,2}(\.\d{1,2})?$/.test(g) || Number(g) > 28) e.default_gst_rate = 'GST percent, e.g. 3 or 5'
      const lim = money(c.enquiry_above_amount || '', { optional: true }); if (lim) e.enquiry_above_amount = lim
      break
    }
    case 'shiprocket':
      if (t(c.shiprocket_email) || t(c.setup_shiprocket_password)) {
        need('shiprocket_email', 'Enter the Shiprocket API user email'); optEmail('shiprocket_email')
        need('setup_shiprocket_password', 'Enter the Shiprocket API user password')
      }
      if (t(c.shiprocket_pickup_pincode) && !/^[1-9]\d{5}$/.test(t(c.shiprocket_pickup_pincode)))
        e.shiprocket_pickup_pincode = 'A 6-digit PIN code, e.g. 560004'
      break
    case 'policies':
      for (const k of ['shipping_content', 'policy_content', 'privacy_content', 'terms_content'])
        if (htmlText(c[k] || '').length < 40) e[k] = 'This page is still empty'
      break
  }
  return e
}

export function passwordProblem(pw: string, confirm: string): string | null {
  if (pw.length < 8) return 'Use at least 8 characters'
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Use both letters and numbers'
  if (pw !== confirm) return 'The two passwords do not match'
  return null
}

/** Clean values before saving (trim, capitalise codes, standard phone format) */
export function cleanForSave(id: string, c: Cfg): Cfg {
  const step = STEPS.find(s => s.id === id)
  const out: Cfg = {}
  for (const k of step?.keys || []) out[k] = t(c[k])
  if (id === 'business') {
    out.brand_short_name = out.brand_short_name.toUpperCase()
    out.gstin = out.gstin.toUpperCase()
  }
  if (id === 'contact') out.whatsapp_number = normaliseIndianMobile(out.whatsapp_number) || out.whatsapp_number
  if (id === 'shipping') out.estimated_delivery_days = out.estimated_delivery_days.replace(/\s+/g, '')
  if (id === 'pages') for (const k of step!.keys) out[k] = out[k] === 'true' ? 'true' : ''
  return out
}

// ── Ready-made policy texts ────────────────────────────────────────
export function escapeHtml(s: string): string {
  return String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!))
}
/** Plain text of an HTML page, to check it is not empty */
export function htmlText(html: string): string {
  return String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
}

export type PolicyKey = 'about_content' | 'shipping_content' | 'policy_content' | 'privacy_content' | 'terms_content'
export const POLICY_PAGES: { key: PolicyKey; titleKey: string; title: string; path: string; required: boolean }[] = [
  { key: 'shipping_content', titleKey: 'shipping_title', title: 'Shipping Policy',        path: '/shipping', required: true },
  { key: 'policy_content',   titleKey: 'policy_title',   title: 'Return & Refund Policy', path: '/policy',   required: true },
  { key: 'privacy_content',  titleKey: 'privacy_title',  title: 'Privacy Policy',         path: '/privacy',  required: true },
  { key: 'terms_content',    titleKey: 'terms_title',    title: 'Terms of Service',       path: '/terms',    required: true },
  { key: 'about_content',    titleKey: 'about_title',    title: 'About Us',               path: '/about',    required: false },
]

/** Fills a ready-made page with this shop's details. Every value is escaped. */
export function policyTemplate(key: PolicyKey, c: Cfg, shopType: 'textile' | 'jewellery'): string {
  const name = escapeHtml(t(c.brand_name) || 'our shop')
  const address = escapeHtml(t(c.business_address) || '[shop address]')
  const email = escapeHtml(t(c.support_email) || '[support email]')
  const phone = escapeHtml(t(c.whatsapp_number) || '[phone number]')
  const days = escapeHtml(t(c.estimated_delivery_days) || '5-7')
  const ret = escapeHtml(t(c.return_window_days) || '7')
  const charge = t(c.default_shipping_charge)
  const free = t(c.free_shipping_above)
  const gstin = t(c.gstin) ? ` (GSTIN ${escapeHtml(t(c.gstin).toUpperCase())})` : ''
  const contact = `<p>For any questions, write to <a href="mailto:${email}">${email}</a> or call / WhatsApp ${phone}.</p>`
  const jewel = shopType === 'jewellery'
  const things = jewel ? 'jewellery' : 'products'

  switch (key) {
    case 'about_content':
      return `<p>Welcome to ${name}. ${jewel
        ? 'We offer gold, silver and diamond jewellery, chosen with care and certified for purity.'
        : 'We offer a carefully chosen collection, with attention to quality in every piece.'}</p>
<p>Our store is at ${address}. You are welcome to visit us, or shop online and have your order delivered to your door.</p>
${contact}`

    case 'shipping_content':
      return `<h2>Delivery</h2>
<p>${name} ships across India. Orders are usually delivered within <strong>${days} working days</strong> after they are packed. Remote areas may take longer.</p>
<h2>Delivery charges</h2>
<p>${charge && Number(charge) > 0 ? `Delivery costs <strong>₹${escapeHtml(charge)}</strong> per order` : 'Delivery is <strong>free</strong>'}${free && Number(free) > 0 ? `, and is free on orders above <strong>₹${escapeHtml(free)}</strong>` : ''}. The exact amount is shown at checkout before you pay.</p>
<h2>Tracking</h2>
<p>When your order is shipped, we send you the tracking details by email. You can also see them under <em>My Orders</em> on this website.</p>
${jewel ? '<h2>Safe delivery</h2>\n<p>Jewellery is sent in tamper-proof, insured packaging. Please check that the package is sealed before you accept it, and record a video while opening it.</p>\n' : ''}<h2>Questions</h2>
${contact}`

    case 'policy_content':
      return `<h2>Returns</h2>
<p>If you are not happy with your order, you can ask for a return within <strong>${ret} days</strong> of delivery from <em>My Orders</em> on this website. Items must be unused, in their original packaging and with all tags${jewel ? ', certificates and invoices' : ''}.</p>
<h2>Items that cannot be returned</h2>
<ul>
${jewel
  ? '<li>Custom-made, resized or engraved jewellery</li>\n<li>Items that show signs of wear, damage or alteration</li>\n<li>Gold and silver coins and bars</li>'
  : '<li>Items that have been used, washed or altered (for example stitched or with fall and pico added)</li>\n<li>Items bought on final sale, if marked so on the product page</li>'}
</ul>
<h2>Damaged or wrong item</h2>
<p>If your order arrives damaged or is not what you ordered, tell us within 48 hours of delivery with photos (and the unboxing video, if you have one), and we will replace it or refund you in full.</p>
<h2>Refunds</h2>
<p>Once we receive and check the returned item, we refund the amount to your original payment method within 7 working days. For cash-on-delivery orders, we refund to your bank account or UPI ID. Delivery charges are not refunded unless the item was damaged or wrong.</p>
<h2>Cancellations</h2>
<p>You can cancel an order from <em>My Orders</em> until it is shipped. Paid orders are refunded in full.</p>
${contact}`

    case 'privacy_content':
      return `<p>This policy explains how ${name}${gstin}, ${address}, collects and uses your personal information when you use this website.</p>
<h2>What we collect</h2>
<ul>
<li>Your name, email address, phone number and delivery address when you create an account or place an order</li>
<li>Your order history, cart and wishlist</li>
<li>Messages you send us through the contact form or WhatsApp</li>
</ul>
<p>Payments are handled by Razorpay. We never see or store your card, UPI or bank details.</p>
<h2>How we use it</h2>
<ul>
<li>To process and deliver your orders, and to send you updates about them</li>
<li>To answer your questions and give support</li>
<li>To send offers, only if you subscribed to them; you can unsubscribe any time</li>
</ul>
<h2>Who we share it with</h2>
<p>Only with the services needed to run the store: the payment gateway (Razorpay), courier partners who deliver your order, and the companies that host this website and send our emails. We do not sell your information.</p>
<h2>Your choices</h2>
<p>You can see and update your details under <em>My Profile</em>. To have your account and data deleted, write to us at the email below.</p>
<h2>Contact</h2>
${contact}`

    case 'terms_content':
      return `<p>These terms apply when you use this website or buy from ${name}${gstin}, ${address}. By placing an order, you agree to them.</p>
<h2>Products and prices</h2>
<p>We try to show every product, colour and price accurately. ${jewel
  ? 'Weights and stone details are approximate; actual values are on the invoice and certificate. Prices of gold and silver items follow the market rate and may change until the order is paid.'
  : 'Colours can look slightly different on different screens, and handmade items may vary a little.'} All prices are in Indian rupees and include GST unless stated otherwise.</p>
<h2>Orders</h2>
<p>An order is confirmed when you receive the confirmation email. We may cancel an order, with a full refund, if an item is out of stock, a price was shown wrongly, or we suspect misuse.</p>
<h2>Payment</h2>
<p>Online payments are processed securely by Razorpay.</p>
<h2>Delivery, returns and refunds</h2>
<p>Please see our <a href="/shipping">Shipping Policy</a> and <a href="/policy">Return &amp; Refund Policy</a>.</p>
<h2>Your account</h2>
<p>Keep your password private. You are responsible for orders placed from your account.</p>
<h2>Law</h2>
<p>These terms are governed by the laws of India. Any dispute is subject to the courts where our store is located.</p>
<h2>Contact</h2>
${contact}`
  }
}

/** Default page titles, saved with the text so the pages are complete */
export function policyTitle(key: PolicyKey): string {
  return POLICY_PAGES.find(p => p.key === key)!.title
}

// ── Go live ────────────────────────────────────────────────────────
/** Steps that must be finished before Go live: all of them, optional ones
 *  included (an optional step counts once it is saved or skipped), so that
 *  after opening the only thing left is adding products. */
export function stepsBeforeGoLive(cfg: Cfg): StepDef[] {
  const done = readProgress(cfg).done
  return STEPS.filter(s => s.id !== 'review' && !done.includes(s.id))
}
export const LIVE_KEY_ID = /^rzp_live_[A-Za-z0-9]{6,}$/
export function hasLiveKeys(cfg: Cfg): boolean {
  return LIVE_KEY_ID.test(t(cfg.setup_razorpay_key_id)) && t(cfg.setup_razorpay_key_secret).length > 0
}
/** Checks on the live-key boxes of the Go live screen */
export function liveKeyProblems(keyId: string, secret: string): Record<string, string> {
  const e: Record<string, string> = {}
  const id = t(keyId)
  if (!id) e.live_key_id = 'Required'
  else if (id.startsWith('rzp_test_')) e.live_key_id = 'This is a test key. Use the live key — it starts with rzp_live_'
  else if (!LIVE_KEY_ID.test(id)) e.live_key_id = 'A live Key ID starts with rzp_live_'
  if (!t(secret)) e.live_key_secret = 'Required'
  return e
}
/** Accounts ticked for removal by default on Go live: Bazaarly helper accounts */
export function isBazaarlyHelper(email: string): boolean {
  return /bazaarly/i.test(String(email || ''))
}

// ── Launch checklist (dashboard, after setup) ──────────────────────
// Everything except products is done before Go live, so that is all that is left.
export interface ChecklistCounts { products: number }
export function checklist(cfg: Cfg, n: ChecklistCounts) {
  const items = [
    { id: 'products', label: 'Add your products', done: n.products > 0, href: '/products/new' },
  ]
  if (isComingSoon(cfg)) items.unshift({ id: 'open', label: 'Go live — open your store to customers', done: false, href: '/setup?step=review' })
  return items
}
