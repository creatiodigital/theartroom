'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState, type ChangeEvent } from 'react'
import { CheckCircle, X } from '@phosphor-icons/react'

import { AdminBreadcrumb } from '@/components/admin/ui/AdminBreadcrumb'
import { AdminCheckbox } from '@/components/admin/ui/AdminCheckbox'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { Callout } from '@/components/admin/ui/Callout'
import { Panel } from '@/components/admin/ui/Panel'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { Button } from '@/components/ui/Button'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import type { ArtistSaleView } from '@/lib/uniqueSales/artistSale'

import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'

import { STAGE_TONE } from './OriginalSalesList'
import styles from './OriginalSales.module.scss'

/**
 * One sale of an original, as its artist sees it (docs/unique-sales UQ18, UQ19, UQ21): their answer,
 * the pickup day, the packing with its checklist and photos, the gallery's documents, their invoice.
 * Never the buyer, where it goes or a gallerist's cut: the server never sends them.
 */

const FAILED = 'Something went wrong. Please try again.'

type Send = (
  body: Record<string, unknown> | FormData,
  method?: 'POST' | 'DELETE',
  query?: string,
) => Promise<string | null>

function useSend(id: string): { send: Send; busy: boolean } {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const send: Send = async (body, method = 'POST', query = '') => {
    setBusy(true)
    try {
      const form = body instanceof FormData
      const res = await fetch(
        `/api/studio/original-sales/${id}${form || method === 'DELETE' ? '/files' : ''}${query}`,
        {
          method,
          ...(!form && method === 'POST' && { headers: { 'Content-Type': 'application/json' } }),
          ...(method === 'POST' && { body: form ? body : JSON.stringify(body) }),
        },
      )
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null
        return data?.error ?? FAILED
      }
      router.refresh()
      return null
    } catch {
      return FAILED
    } finally {
      setBusy(false)
    }
  }
  return { send, busy }
}

const fileUrl = (id: string, query: string) => `/api/studio/original-sales/${id}/files?${query}`

export function OriginalSalePage({ sale }: { sale: ArtistSaleView }) {
  const { send, busy } = useSend(sale.id)
  const tone = sale.theirTurn ? 'amber' : STAGE_TONE[sale.stage]

  return (
    <div className={page.page}>
      <AdminBreadcrumb
        items={[{ label: 'Sales', href: '/dashboard/sales' }, { label: sale.ref }]}
      />
      <AdminPageHeader
        title={sale.title}
        description={[sale.year, sale.ref, `You receive ${formatDisplayPrice(sale.artistCents)}`]
          .filter(Boolean)
          .join(' · ')}
        actions={<StatusPill label={sale.stageLabel} tone={tone} />}
      />
      {sale.next && (
        <Callout tone={sale.theirTurn ? 'amber' : 'info'} title="Next">
          {sale.next}
        </Callout>
      )}
      {sale.ask.open && <AnswerPanel sale={sale} send={send} busy={busy} />}
      {sale.stage !== 'confirm' && sale.stage !== 'canceled' && (
        <PickupPanel sale={sale} send={send} busy={busy} />
      )}
      {sale.packing && <PackingPanel sale={sale} send={send} busy={busy} />}
      {sale.documents.length > 0 && (
        <Panel title={sale.packing ? 'To print and put in the parcel' : 'To print and hand over'}>
          <div className={styles.body}>
            <p className={styles.hint}>
              Sign the certificate. Both go{' '}
              {sale.packing ? 'inside, with the work' : 'with the work'}.
            </p>
            <div className={styles.files}>
              {sale.documents.map((document) => (
                <a
                  key={document.id}
                  className={page.outline}
                  href={fileUrl(sale.id, `document=${document.id}`)}
                >
                  {document.kind === 'certificate'
                    ? 'Certificate of authenticity'
                    : 'Thank-you letter'}{' '}
                  (PDF)
                </a>
              ))}
            </div>
          </div>
        </Panel>
      )}
      {(sale.invoice.canUpload || sale.invoice.uploadedAt) && (
        <InvoicePanel sale={sale} send={send} busy={busy} />
      )}
      {sale.paidAt && (
        <Panel title="Paid">
          <div className={styles.body}>
            <p className={styles.line}>
              We paid you {formatDisplayPrice(sale.artistCents)} on{' '}
              {new Date(sale.paidAt).toLocaleDateString('en-US', { dateStyle: 'long' })}. Thank you.
            </p>
          </div>
        </Panel>
      )}
    </div>
  )
}

type PanelProps = { sale: ArtistSaleView; send: Send; busy: boolean }

function AnswerPanel({ sale, send, busy }: PanelProps) {
  const [answer, setAnswer] = useState<'available' | 'not_available' | null>(null)
  const [day, setDay] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    if (!answer) return
    if (answer === 'available' && !day) return setError('Choose the day, from tomorrow on.')
    setError(
      await send({ action: 'answer', answer, ...(answer === 'available' && { pickupDate: day }) }),
    )
  }
  return (
    <Panel title="Is it still available?">
      <div className={styles.body}>
        <p className={styles.line}>A buyer wants it. Please answer by {sale.ask.answerBy}.</p>
        <div className={styles.actions} role="group" aria-label="Your answer">
          <Button
            variant="bare"
            font="dashboard"
            className={answer === 'available' ? page.primary : page.outline}
            label="Yes, it’s available"
            aria-pressed={answer === 'available'}
            onClick={() => setAnswer('available')}
          />
          <Button
            variant="bare"
            font="dashboard"
            className={answer === 'not_available' ? page.primary : page.outline}
            label="No, it’s not available"
            aria-pressed={answer === 'not_available'}
            onClick={() => setAnswer('not_available')}
          />
        </div>
        {answer === 'available' && (
          <div className={page.field}>
            <label htmlFor="answer-day" className={page.label}>
              Packed and ready for pickup on
            </label>
            <input
              id="answer-day"
              type="date"
              className={styles.dayInput}
              min={sale.ask.firstDay}
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
          </div>
        )}
        {answer && (
          <div className={styles.actions}>
            <Button
              variant="bare"
              font="dashboard"
              className={page.primary}
              label="Send my answer"
              disabled={busy}
              onClick={() => void submit()}
            />
          </div>
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </Panel>
  )
}

function PickupPanel({ sale, send, busy }: PanelProps) {
  const [day, setDay] = useState(sale.pickup.date ?? '')
  const [error, setError] = useState<string | null>(null)
  return (
    <Panel title="Pickup">
      <div className={styles.body}>
        <p className={styles.line}>{sale.leaves}</p>
        {sale.pickup.text && (
          <p className={styles.line}>
            Packed and ready on <strong>{sale.pickup.text}</strong>.
          </p>
        )}
        {sale.pickup.changeable && (
          <div className={styles.actions}>
            <div className={page.field}>
              <label htmlFor="pickup-day" className={page.label}>
                Packed and ready for pickup on
              </label>
              <input
                id="pickup-day"
                type="date"
                className={styles.dayInput}
                min={sale.pickup.firstDay}
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            </div>
            <Button
              variant="bare"
              font="dashboard"
              className={page.outline}
              label="Change the day"
              disabled={busy || !day || day === sale.pickup.date}
              onClick={async () => setError(await send({ action: 'pickup-day', pickupDate: day }))}
            />
          </div>
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </Panel>
  )
}

function PackingPanel({ sale, send, busy }: PanelProps) {
  const packing = sale.packing!
  const [error, setError] = useState<string | null>(null)
  // A tick shows at once and is saved after the one before it; it goes back if it couldn't be saved.
  const [ticks, setTicks] = useState<Record<string, boolean>>({})
  const saving = useRef<Promise<void>>(Promise.resolve())
  const run = async (...args: Parameters<Send>) => setError(await send(...args))
  const tick = (item: string, checked: boolean) => {
    setTicks((now) => ({ ...now, [item]: checked }))
    saving.current = saving.current.then(async () => {
      const failed = await send({ action: 'tick', item, checked })
      setError(failed)
      if (failed) setTicks(({ [item]: _undone, ...rest }) => rest)
    })
  }
  const upload = (step: string) => async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    for (const file of files) {
      const form = new FormData()
      form.set('kind', 'photo')
      form.set('step', step)
      form.set('file', file)
      const failed = await send(form)
      setError(failed)
      if (failed) break
    }
  }

  return (
    <Panel
      title="Packing"
      action={
        packing.packedAt ? <StatusPill label="Packed" tone="green" icon={CheckCircle} /> : null
      }
    >
      <div className={styles.body}>
        {packing.approved && (
          <Callout tone="info" title="Pack it exactly as our insurer approved">
            {packing.approved.plan}
          </Callout>
        )}
        {packing.approved && packing.approved.photos.length > 0 && (
          <ul className={styles.photos} aria-label="The approved packing">
            {packing.approved.photos.map((src, i) => (
              <li key={src} className={styles.photo}>
                <img src={src} alt={`Approved packing, ${i + 1}`} />
              </li>
            ))}
          </ul>
        )}
        <ul className={styles.checklist} aria-label="Checklist">
          {packing.items.map((item) =>
            packing.editable ? (
              <li key={item.id}>
                <AdminCheckbox
                  id={`pack-${item.id}`}
                  label={item.label}
                  checked={ticks[item.id] ?? item.checked}
                  onChange={(checked) => tick(item.id, checked)}
                />
              </li>
            ) : (
              <li key={item.id} className={styles.done}>
                <CheckCircle size={18} weight={item.checked ? 'fill' : 'light'} aria-hidden />
                <span>{item.label}</span>
              </li>
            ),
          )}
        </ul>
        {packing.steps.map((step) => {
          const photos = packing.photos.filter((photo) => photo.step === step.id)
          return (
            <section key={step.id} className={styles.step} aria-label={step.label}>
              <h3 className={styles.stepTitle}>
                {step.label} ({photos.length} of at least {step.min})
              </h3>
              <p className={styles.hint}>{step.hint}</p>
              {photos.length > 0 && (
                <ul className={styles.photos}>
                  {photos.map((photo, i) => (
                    <li key={photo.id} className={styles.photo}>
                      <img
                        src={fileUrl(sale.id, `photo=${photo.id}`)}
                        alt={`${step.label}, ${i + 1}`}
                      />
                      {packing.editable && (
                        <Button
                          variant="bare"
                          font="dashboard"
                          className={`${page.outline} ${styles.remove}`}
                          aria-label={`Remove ${step.label.toLowerCase()} photo ${i + 1}`}
                          disabled={busy}
                          onClick={() => void run({}, 'DELETE', `?photo=${photo.id}`)}
                        >
                          <X size={14} aria-hidden />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {packing.editable && photos.length < step.max && (
                <div className={page.field}>
                  <label htmlFor={`photos-${step.id}`} className={page.label}>
                    Add photos of {step.label.toLowerCase()}
                  </label>
                  <input
                    id={`photos-${step.id}`}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={busy}
                    onChange={upload(step.id)}
                  />
                </div>
              )}
            </section>
          )
        })}
        {packing.editable && (
          <>
            {packing.missing.length > 0 && (
              <>
                <p className={styles.hint}>Still to do:</p>
                <ul className={styles.missing}>
                  {packing.missing.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </>
            )}
            <div className={styles.actions}>
              <Button
                variant="bare"
                font="dashboard"
                className={page.primary}
                label="It’s packed"
                disabled={busy || packing.missing.length > 0}
                onClick={() => void run({ action: 'packed' })}
              />
            </div>
          </>
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </Panel>
  )
}

function InvoicePanel({ sale, send, busy }: PanelProps) {
  const [error, setError] = useState<string | null>(null)
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const form = new FormData()
    form.set('kind', 'invoice')
    form.set('file', file)
    setError(await send(form))
  }
  return (
    <Panel title="Your invoice">
      <div className={styles.body}>
        <p className={styles.line}>
          {sale.invoice.uploadedAt
            ? `Received on ${new Date(sale.invoice.uploadedAt).toLocaleDateString('en-US', { dateStyle: 'long' })}. We pay you once the buyer’s return window has closed.`
            : `Your invoice to The Art Room for ${formatDisplayPrice(sale.artistCents)}, as a PDF. We pay you once the buyer’s return window has closed.`}
        </p>
        {sale.invoice.canUpload && (
          <div className={page.field}>
            <label htmlFor="artist-invoice" className={page.label}>
              {sale.invoice.uploadedAt ? 'Replace your invoice' : 'Upload your invoice'}
            </label>
            <input
              id="artist-invoice"
              type="file"
              accept="application/pdf"
              disabled={busy}
              onChange={upload}
            />
          </div>
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </Panel>
  )
}
