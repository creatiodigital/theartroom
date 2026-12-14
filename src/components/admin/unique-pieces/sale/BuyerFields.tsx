'use client'

import form from '@/components/admin/AddArtistModal/AddArtistModal.module.scss'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { COUNTRY_NAMES } from '@/lib/print-providers/dialCodes'
import type { SaleView } from '@/lib/uniqueSales/saleView'

import { Field, NoteField } from './Field'

export type BuyerForm = {
  name: string
  email: string
  phone: string
  country: string
  line1: string
  line2: string
  city: string
  state: string
  postalCode: string
  deliveryNotes: string
}

export const buyerFormOf = (buyer: Partial<SaleView['buyer']>): BuyerForm => ({
  name: buyer.name ?? '',
  email: buyer.email ?? '',
  phone: buyer.phone ?? '',
  country: buyer.country ?? '',
  line1: buyer.address?.line1 ?? '',
  line2: buyer.address?.line2 ?? '',
  city: buyer.address?.city ?? '',
  state: buyer.address?.state ?? '',
  postalCode: buyer.address?.postalCode ?? '',
  deliveryNotes: buyer.deliveryNotes ?? '',
})

/** As the server reads it. */
export const buyerBody = ({
  name,
  email,
  phone,
  country,
  deliveryNotes,
  ...address
}: BuyerForm) => ({
  name,
  email,
  phone,
  country,
  deliveryNotes,
  address,
})

const COUNTRIES = Object.entries(COUNTRY_NAMES).sort(([, a], [, b]) => a.localeCompare(b))

/** Who buys and where it goes: to start a sale, and to correct one. */
export function BuyerFields({
  buyer,
  onChange,
}: {
  buyer: BuyerForm
  onChange: (buyer: BuyerForm) => void
}) {
  const bind = (key: keyof BuyerForm) => ({
    id: `sale-buyer-${key}`,
    value: buyer[key],
    onChange: (value: string) => onChange({ ...buyer, [key]: value }),
  })
  return (
    <>
      <div className={form.pair}>
        <Field {...bind('name')} label="Full name" />
        <Field {...bind('email')} label="Email" type="email" />
      </div>
      <div className={form.pair}>
        <Field {...bind('phone')} label="Phone" type="tel" optional maxLength={32} />
        <AdminSelect
          id="sale-buyer-country"
          label="Country"
          size="form"
          value={buyer.country}
          onChange={(country) => onChange({ ...buyer, country })}
        >
          <option value="">Not known yet</option>
          {COUNTRIES.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </AdminSelect>
      </div>
      <Field {...bind('line1')} label="Street and number" optional />
      <div className={form.pair}>
        <Field {...bind('line2')} label="Floor, door, building" optional />
        <Field {...bind('postalCode')} label="Postal code" optional maxLength={20} />
      </div>
      <div className={form.pair}>
        <Field {...bind('city')} label="City" optional />
        <Field {...bind('state')} label="State or region" optional />
      </div>
      <NoteField {...bind('deliveryNotes')} label="Delivery notes" optional rows={2} />
    </>
  )
}
