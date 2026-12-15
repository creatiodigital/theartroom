'use client'

import { useId, useState } from 'react'

import form from '@/components/admin/AddArtistModal/AddArtistModal.module.scss'
import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Toggle } from '@/components/ui/Toggle'
import { formatIban, type BankTransfer } from '@/lib/uniqueSales/bankTransfer'

import { saveOriginalsSaleTerms, setOriginalsOnSale } from '@/app/admin/settings/actions'

import styles from './AdminPricing.module.scss'
import { INVALID_PCT, parsePct, pctLabel } from './format'

export type SaleTermsView = {
  /** The launch switch (UQ16): buyers see originals only while it's on. */
  onSale: boolean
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

const SWITCH_LINE = {
  on: 'On: buyers see the originals approved for sale.',
  off: 'Off: buyers see no original. Artists and gallerists prepare theirs, and you approve them, as usual.',
}

/**
 * Admin › Sales › Pricing, Selling an original (docs/unique-sales UQ9, UQ16): the launch switch,
 * Originals on sale; the insurance rate, a cost of the gallery; and the account buyers pay to by
 * bank transfer. The super admin's, the switch after a confirm; another admin reads them.
 */
export function SaleTermsCard({ canEdit, terms }: { canEdit: boolean; terms: SaleTermsView }) {
  const switchName = useId()
  const switchLine = useId()
  const [onSale, setOnSale] = useState(terms.onSale)
  const [asking, setAsking] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [switchError, setSwitchError] = useState<string | null>(null)

  const confirmSwitch = async () => {
    setSwitching(true)
    const res = await setOriginalsOnSale(!onSale).catch(() => ({
      ok: false as const,
      error: 'It wasn’t saved. Please try again.',
    }))
    setSwitching(false)
    setAsking(false)
    if (!res.ok) {
      setSwitchError(res.error)
      return
    }
    setSwitchError(null)
    setOnSale(res.onSale)
  }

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

      <div id="originals-on-sale" className={styles.switchRow}>
        <div className={styles.switchText}>
          <span id={switchName} className={styles.label}>
            Originals on sale
          </span>
          <span id={switchLine} className={styles.meta}>
            {onSale ? SWITCH_LINE.on : SWITCH_LINE.off}
          </span>
        </div>
        {canEdit ? (
          <Toggle
            tone="admin"
            checked={onSale}
            disabled={switching}
            aria-labelledby={switchName}
            aria-describedby={switchLine}
            onChange={() => setAsking(true)}
          />
        ) : (
          <strong className={styles.switchState}>{onSale ? 'On' : 'Off'}</strong>
        )}
      </div>
      {switchError && (
        <p className={styles.error} role="alert">
          {switchError}
        </p>
      )}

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

      {asking && (
        <AdminConfirmModal
          title={onSale ? 'Take originals off sale?' : 'Put originals on sale?'}
          message={
            <div className={styles.dialog}>
              {onSale ? (
                <p>
                  Buyers will see no original anywhere: no Originals menu or page, no price or
                  button, and no How to buy page. Sales already started go on in Unique pieces.
                </p>
              ) : (
                <p>
                  Buyers will see the Originals menu and page, every original approved for sale, and
                  the How to buy page, from the next page they open.
                </p>
              )}
            </div>
          }
          confirmLabel={onSale ? 'Take them off sale' : 'Put them on sale'}
          busyLabel="Saving…"
          busy={switching}
          icon={null}
          onCancel={() => setAsking(false)}
          onConfirm={() => void confirmSwitch()}
        />
      )}
    </section>
  )
}
