'use client'
import { useEffect, useState } from 'react'

type Notice = { notice: 'due' | 'paused' | null; contact?: { name: string; phone: string; whatsapp: string } }

// Banner for the shop owner only (the server checks the role). Customers never see it.
export default function BazaarlyNotice() {
  const [data, setData] = useState<Notice | null>(null)
  useEffect(() => {
    fetch('/api/bazaarly-notice', { cache: 'no-store' })
      .then(r => r.json()).then(setData).catch(() => {})
  }, [])
  if (!data?.notice || !data.contact) return null
  const paused = data.notice === 'paused'
  const wa = `https://wa.me/${data.contact.whatsapp}`
  return (
    <div role="alert" className="mb-4 rounded-lg p-4 text-sm"
      style={{ background: paused ? '#FEF2F2' : '#FFFBEB', border: `1px solid ${paused ? '#FECACA' : '#FDE68A'}`, color: paused ? '#991B1B' : '#92400E' }}>
      <p className="font-semibold mb-1">{paused ? 'Your online store is paused' : 'Payment due'}</p>
      <p>
        {paused
          ? 'Your online store is paused because the payment to Bazaarly is overdue. Customers currently see "temporarily unavailable". This admin panel still works, so you can complete existing orders.'
          : 'Your payment to Bazaarly is overdue. Please pay soon to keep your online store running without a break.'}
        {' '}Contact Bazaarly: <a href={wa} target="_blank" rel="noopener noreferrer" className="underline font-medium">{data.contact.phone} (WhatsApp)</a>
      </p>
    </div>
  )
}
