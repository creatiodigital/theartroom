'use client'

import { useState } from 'react'

import form from '@/components/admin/AddArtistModal/AddArtistModal.module.scss'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { formatIban, type BankTransfer } from '@/lib/uniqueSales/bankTransfer'

import { saveOriginalsSaleTerms } from '@/app/admin/settings/actions'

import styles from './AdminPricing.module.scss'
import { INVALID_PCT, parsePct, pctLabel } from './format'

export type SaleTermsView = {
  insurancePct: number | null
  /** The whole details, for whoever may change them. */
  bank?: BankTransfer | null
  /** "GB82 ···· 5432", for everybody else. */
  maskedIban: string | null
}

const textOf = ({ insurancePct, bank }: Pick<SaleTermsView, 'insurancePct' | 'bank'>) => ({
  pct: insurancePct === null ? '' : String(insurancePct),
  accountName: bank?.accountName ?? '',
  iban: bank ? formatIban(bank.iban) : '',
  bic: bank?.bic ?? '',
  bankName: bank?.bankName ?? '',
})

const BANK_FIELDS = [
  { key: 'accountName', label: 'Name on the account' },
  { key: 'iban', label: 'IBAN' },
  { key: 'bic', label: 'BIC' },
  { key: 'bankName', label: 'Bank (optional)' },
] as const

/**
 * Admin › Sales › Pricing, Selling an original (docs/unique-sales UQ9): the insurance rate, a cost of
 * the gallery, and the account buyers pay to by bank transfer. The super admin's; another admin reads
 * the rate and which account it is.
 */
export function SaleTermsCard({ canEdit, terms }: { canEdit: boolean; terms: SaleTermsView }) {
  const [saved, setSaved] = useState(() => textOf(terms))
  const [text, setText] = useState(saved)
  const [busy, setBusy] = useState(false)
  // Silent until Save (the app's form rule).
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const dirty = (Object.keys(saved) as (keyof typeof saved)[]).some(
    (key) => text[key] !== saved[key],
  )
  const change = (key: keyof typeof text) => (value: string) => {
    setDone(false)
    setText((current) => ({ ...current, [key]: value }))
  }

  const save = async () => {
    const insurancePct = text.pct.trim() === '' ? null : parsePct(text.pct)
    if (insurancePct !== null && Number.isNaN(insurancePct)) {
      setError(INVALID_PCT)
      return
    }
    const { pct: _, ...bank } = text
    setBusy(true)
    const res = await saveOriginalsSaleTerms({ insurancePct, bank }).catch(() => ({
      ok: false as const,
      error: 'It wasn’t saved. Please try again.',
    }))
    setBusy(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    const next = textOf(res)
    setSaved(next)
    setText(next)
    setError(null)
    setDone(true)
  }

  return (
    <section className={styles.card} aria-labelledby="sale-terms-title">
      <div className={styles.cardHead}>
        <h2 id="sale-terms-title" className={styles.cardTitle}>
          Selling an original
        </h2>
        <span className={styles.cardSub}>
          What a sale in Unique pieces needs: the insurance of the parcel, and where a buyer pays by
          bank transfer.
        </span>
      </div>

      {done && (
        <FeedbackBar tone="success" onDismiss={() => setDone(false)}>
          <strong>Saved.</strong> Sales already started keep the insurance rate they started with.
        </FeedbackBar>
      )}

      {canEdit ? (
        <form
          className={form.form}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <div className={styles.field}>
            <label htmlFor="originals-insurance" className={styles.label}>
              Insurance
            </label>
            <div className={styles.inputWrap}>
              <Input
                id="originals-insurance"
                type="text"
                inputMode="decimal"
                size="bare"
                inputClassName={styles.input}
                value={text.pct}
                onChange={(e) => change('pct')(e.target.value)}
                autoComplete="off"
              />
              <span className={styles.suffix} aria-hidden="true">
                %
              </span>
            </div>
          </div>
          <div className={form.pair}>
            {BANK_FIELDS.map(({ key, label }) => (
              <div key={key} className={styles.field}>
                <label htmlFor={`originals-bank-${key}`} className={styles.label}>
                  {label}
                </label>
                <Input
                  id={`originals-bank-${key}`}
                  size="bare"
                  inputClassName={form.input}
                  value={text[key]}
                  maxLength={120}
                  onChange={(e) => change(key)(e.target.value)}
                  autoComplete="off"
                />
              </div>
            ))}
          </div>
          <div className={styles.row}>
            <Button
              type="submit"
              variant="bare"
              font="dashboard"
              className={styles.save}
              disabled={!dirty || busy}
            >
              {busy ? 'Saving…' : 'Save'}
            </Button>
            {dirty && <span className={styles.unsaved}>Not saved yet.</span>}
          </div>
        </form>
      ) : (
        <dl className={styles.facts}>
          <div>
            <dt className={styles.label}>Insurance</dt>
            <dd>{terms.insurancePct === null ? '—' : pctLabel(terms.insurancePct)}</dd>
          </div>
          <div>
            <dt className={styles.label}>Bank account</dt>
            <dd>{terms.maskedIban ?? '—'}</dd>
          </div>
        </dl>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <p className={styles.footnote}>
        The gallery pays the insurance out of its commission: a percentage of the price of the
        piece, never charged to the buyer or the artist. The bank details show only on a sale
        waiting for its payment, to copy into your email to the buyer.
        {!canEdit && ' Only the super admin can change these.'}
      </p>
    </section>
  )
}
