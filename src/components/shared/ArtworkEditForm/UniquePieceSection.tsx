'use client'

import { useCallback, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { Check, Circle } from '@phosphor-icons/react'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { Callout } from '@/components/admin/ui/Callout'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { Button } from '@/components/ui/Button'
import { Toggle } from '@/components/ui/Toggle'
import type { ArtworkMediaItem } from '@/lib/artwork/artworkMediaTypes'
import type { Role } from '@/lib/gallerists/permissions'
import { originalsSplit } from '@/lib/uniqueSales/originalsPricing'
import {
  CONDITIONS,
  isOriginalOnSale,
  MARKS_VIEW,
  PACKING_TYPES,
  parsePriceCents,
  requiredViews,
  uniqueStatusOf,
  type Condition,
  type UniqueStep,
} from '@/lib/uniqueSales/piece'
import type { UniquePieceView } from '@/lib/uniqueSales/pieceView'
import { salePath } from '@/lib/uniqueSales/saleView'

import formStyles from './ArtworkEditForm.module.scss'
import { EditorPanel } from './EditorPanel'
import { ObjectSize, type ObjectFormFields } from './ObjectFields'
import { ObjectMediaManager, type MediaView } from './ObjectMediaManager'
import { OptionChips } from './OptionChips'
import { ARTWORK_SECTION, panelDescriptionId, panelTitleId } from './sections'
import { NoteField, UniqueCare } from './UniqueCare'
import { coverNow, euros, rateNow, stepsNow, type UniqueField, type UniqueForm } from './uniqueForm'
import { UniquePacking } from './UniquePacking'
import { UniqueCommission, UniquePrice } from './UniquePrice'
import { UniqueRow, uniqueStepAnchor } from './UniqueRow'
import { UniqueShipsFrom } from './UniqueShipsFrom'
import { UniqueTerms } from './UniqueTerms'

import styles from './UniquePieceSection.module.scss'

const REQUIRED_HINTS = {
  front: 'The whole work',
  back: 'The whole back',
  detail: 'A close-up of the surface',
  room: 'Or beside a person, to show its size',
  marks: 'A close-up of each one',
} as const satisfies Record<ReturnType<typeof requiredViews>[number]['role'], string>

/** Worth having. */
const MORE_VIEWS: readonly MediaView[] = [
  // Never only "Signature": the artist's own, for the prints' certificates, is in Profile.
  {
    role: 'signature',
    label: 'Signature on the artwork',
    hint: 'A close-up of where you signed it',
    required: false,
  },
  { role: 'video', label: 'Video', hint: 'A short look at the piece', required: false },
]

/** The photos asked for: those a buyer can't do without, then `MORE_VIEWS`. */
const viewsFor = (condition: Condition | null): readonly MediaView[] => [
  ...requiredViews(condition).map((view) => ({
    ...view,
    hint: REQUIRED_HINTS[view.role],
    required: true,
  })),
  ...MORE_VIEWS,
]

const CONDITION_EXAMPLE: Record<Condition, string> = {
  condition_clean: 'e.g. As new. Painted in 2025, never framed or shown.',
  condition_marks: 'e.g. A small scratch, 2 cm, at the top left. Fine cracks along the lower edge.',
}

/** What the page gives the form for this section (the studio's editor only). */
export type UniquePage = {
  artistId: string
  view: UniquePieceView
  /** A function, so two changes close together never undo each other. */
  onChange: (update: (form: UniqueForm) => UniqueForm) => void
  /** Stored already, by its own route: the terms, a photo. Keep its identity. */
  onViewChange: (patch: Partial<UniquePieceView>) => void
  /** Saves everything and stays on the page. */
  onSave: () => void
  /** Saves, then sends for approval. What the server refused, if it did. */
  onSend: () => Promise<string | null>
  busy: boolean
}

export type UniqueSectionProps = UniquePage & {
  form: UniqueForm
  artworkId: string
  artworkType: string
  title: string
  technique: string
  sizes: ObjectFormFields
  onSizeChange: (field: keyof ObjectFormFields, value: string | boolean) => void
  /** The real person's role, never the account viewed as. */
  viewer: Role
  errorOf: (field: UniqueField) => string | undefined
  /** The whole form is fit to save; if not, its errors show. */
  check: () => boolean
  /** The Materials editor: Details' own field, asked here while the section is on. */
  materials: ReactNode
  /** "Ask to change it", for the artist: opens the studio's message box with this text. */
  askToChange?: (message: string) => ReactNode
  onAsk?: (message: string) => void
}

/**
 * "Sell as unique piece" (docs/unique-sales UQ4, designs/2026-12/StudioSellUnique.dc.html): the
 * original itself, beside its prints and independent of them. Every fact about the piece is asked
 * here once; the checklist says what is missing before it can be sent to The Art Room.
 */
export function UniquePieceSection(props: UniqueSectionProps) {
  const { form, view, onChange } = props
  const section = ARTWORK_SECTION.unique
  const onSale = isOriginalOnSale({ uniqueEnabled: view.enabled, uniqueReview: view.review })

  return (
    <EditorPanel
      section={section}
      description="Sell the original work itself. Its prints, if on, keep selling below, and can continue after the original sells."
      aside={
        <Toggle
          tone="admin"
          aria-labelledby={panelTitleId(section)}
          aria-describedby={panelDescriptionId(section)}
          checked={form.enabled}
          // On sale, only The Art Room takes it off (docs/price-lock).
          disabled={(onSale && !view.canControl) || Boolean(view.sale)}
          onChange={(e) => {
            const enabled = e.target.checked
            onChange((current) => ({ ...current, enabled }))
          }}
        />
      }
    >
      {form.enabled && <UniquePieceFields {...props} onSale={onSale} />}
    </EditorPanel>
  )
}

function UniquePieceFields(props: UniqueSectionProps & { onSale: boolean }) {
  const {
    form,
    view,
    viewer,
    artistId,
    artworkId,
    artworkType,
    title,
    technique,
    sizes,
    materials,
    busy,
    onSale,
    onChange,
    onViewChange,
    onSizeChange,
    onSave,
  } = props
  const isArtist = viewer === 'artist'
  const isObject = artworkType === 'object'
  const quotedTitle = `“${title.trim() || 'this artwork'}”`
  const steps = stepsNow(form, view, { artworkType, technique, ...sizes })
  const condition = CONDITIONS.find(({ id }) => id === form.condition)

  const handleMedia = useCallback(
    (media: ArtworkMediaItem[]) => {
      // Photos only, as the server counts them (`viewsOf`): a video is no photo of the detail.
      const photos = media.filter(({ kind }) => kind === 'image')
      onViewChange({ views: [...new Set(photos.flatMap(({ role }) => role ?? []))] })
    },
    [onViewChange],
  )

  return (
    <>
      {!onSale && <Checklist steps={steps} />}

      <div className={styles.rows}>
        <UniqueStatus {...props} quotedTitle={quotedTitle} />
        <UniquePrice {...props} quotedTitle={quotedTitle} />
        <UniqueCommission {...props} />

        <UniqueRow step="piece" title="The piece">
          <div className={formStyles.field}>{materials}</div>
          <ObjectSize
            fields={sizes}
            onChange={onSizeChange}
            required
            help="Measure it with its frame, if it has one, and without packing. We add the packing from its packing type to quote shipping."
          />
          <div id={uniqueStepAnchor('packing')}>
            <OptionChips
              title="Packing type"
              required
              locked={view.packing.approvedAt !== null}
              options={PACKING_TYPES.map(({ id, label }) => ({
                id,
                label,
                pressed: form.packingType === id,
              }))}
              onToggle={(id) =>
                onChange((current) => ({
                  ...current,
                  packingType:
                    current.packingType === id
                      ? null
                      : (PACKING_TYPES.find((type) => type.id === id)?.id ?? null),
                }))
              }
            />
          </div>
        </UniqueRow>

        <UniqueCare form={form} artworkType={artworkType} onChange={onChange} />

        <UniquePacking {...props} />

        <UniqueRow step="photos" title="Photos and video">
          <p className={formStyles.help}>
            In daylight, without filters or color editing. Visitors see them once the piece is on
            sale.
          </p>
          {/* The server takes an artist's photos of an image once its switch is saved. */}
          {isObject || view.enabled ? (
            <ObjectMediaManager
              artworkId={artworkId}
              artworkType={artworkType}
              views={viewsFor(form.condition)}
              labelRequired={!isObject && viewer !== 'admin'}
              onMediaChange={handleMedia}
            />
          ) : (
            <div>
              <Button
                variant="bare"
                font="dashboard"
                className={styles.outline}
                disabled={busy}
                onClick={onSave}
              >
                {busy ? 'Saving…' : 'Save and add photos'}
              </Button>
            </div>
          )}
        </UniqueRow>

        <UniqueRow step="condition" title="Condition">
          <OptionChips
            title="Does it have any marks or flaws?"
            required
            options={CONDITIONS.map(({ id, label }) => ({
              id,
              label,
              pressed: form.condition === id,
            }))}
            onToggle={(id) =>
              onChange((current) => ({
                ...current,
                condition:
                  current.condition === id
                    ? null
                    : (CONDITIONS.find((one) => one.id === id)?.id ?? null),
              }))
            }
          />
          {condition && (
            <NoteField
              id="unique-condition-note"
              label={condition.note}
              required
              placeholder={CONDITION_EXAMPLE[condition.id]}
              value={form.conditionNote}
              onChange={(conditionNote) => onChange((current) => ({ ...current, conditionNote }))}
            />
          )}
          <p className={formStyles.help}>
            Tell buyers about any mark, sign of age or repair, and show it in a photo labeled{' '}
            <strong>{MARKS_VIEW.label}</strong>. This is also the condition report for the insurer,
            who doesn’t pay for damage that was there before.
          </p>
        </UniqueRow>

        <UniqueShipsFrom {...props} />

        <UniqueTerms
          artistId={artistId}
          accepted={view.termsAccepted}
          canAccept={view.canAcceptTerms}
          isArtist={isArtist}
          onAccepted={() => onViewChange({ termsAccepted: true })}
        />
      </div>

      <div className={styles.box}>
        <h3 className={styles.rowTitle}>What happens when it sells</h3>
        <ol className={styles.list}>
          <li>
            We ask {isArtist ? 'you' : 'the artist'} to confirm it’s available, within{' '}
            <strong>48 hours</strong>.
          </li>
          <li>
            {isArtist ? 'You pack it' : 'The artist packs it'} and {isArtist ? 'send' : 'sends'} us
            photos of the piece, each layer, the sealed box, and the box measured.
          </li>
          <li>
            The certificate and a thank-you letter go in the box. We email them, ready to print and
            sign.
          </li>
          <li>We book an insured courier, who collects it.</li>
          <li>
            The buyer has 14 days to return it. {isArtist ? 'You are' : 'The artist is'} paid{' '}
            <strong>about one month after the sale</strong>, against a legal invoice.
          </li>
        </ol>
      </div>

      <SendForApproval {...props} steps={steps} quotedTitle={quotedTitle} />
    </>
  )
}

function Checklist({ steps }: { steps: UniqueStep[] }) {
  return (
    <div className={styles.box}>
      <h3 className={styles.rowTitle}>Before it can go on sale</h3>
      <p className={formStyles.help}>
        The Art Room checks and approves every original before it’s shown for sale. Buyers never see
        it in person, so every answer below goes on its page.
      </p>
      <ul className={styles.checklist}>
        {steps.map(({ id, label, done }) => (
          <li key={id} className={done ? styles.stepDone : styles.stepOpen}>
            {done ? (
              <Check size={16} weight="bold" aria-hidden />
            ) : (
              <Circle size={16} weight="bold" aria-hidden />
            )}
            <span className="sr-only">{done ? 'Done:' : 'To do:'} </span>
            {done ? label : <a href={`#${uniqueStepAnchor(id)}`}>{label}</a>}
          </li>
        ))}
      </ul>
    </div>
  )
}

function UniqueStatus({
  form,
  view,
  artworkId,
  onSale,
  quotedTitle,
  onChange,
  onViewChange,
  onAsk,
}: Pick<
  UniqueSectionProps,
  'form' | 'view' | 'artworkId' | 'onChange' | 'onViewChange' | 'onAsk'
> & { onSale: boolean; quotedTitle: string }) {
  const { control } = form
  const changeControl = (patch: Partial<NonNullable<typeof control>>) =>
    onChange((current) => ({
      ...current,
      control: current.control && { ...current.control, ...patch },
    }))

  return (
    <UniqueRow title="Status">
      <div>
        <StatusPill shape="tag" {...uniqueStatusOf(view)} />
      </div>
      {view.enabled && view.review === 'changes_requested' && view.reviewNote && (
        <Callout tone="amber" title="From The Art Room:">
          {view.reviewNote}
        </Callout>
      )}
      {control ? (
        <div className={styles.control}>
          <AdminSelect
            id="unique-status"
            label="The original is"
            size="form"
            value={control.status}
            disabled={Boolean(view.sale)}
            onChange={(status) => changeControl({ status })}
          >
            <option value="available">Available</option>
            <option value="unavailable">Not available</option>
            {/* Comes with an order, never by hand. */}
            {view.status === 'reserved' && <option value="reserved">Reserved</option>}
            <option value="sold">Sold</option>
          </AdminSelect>
          {view.sale && (
            <p className={formStyles.help}>
              It follows its sale, <Link href={salePath(view.sale.id)}>{view.sale.ref}</Link>.
            </p>
          )}
          <div className={styles.switchLine}>
            <Toggle
              tone="admin"
              aria-labelledby="unique-buy-now"
              aria-describedby="unique-buy-now-help"
              checked={control.buyNowShown}
              onChange={(e) => changeControl({ buyNowShown: e.target.checked })}
            />
            <div>
              <span id="unique-buy-now" className={styles.line}>
                Show “Buy original”
              </span>
              <p id="unique-buy-now-help" className={formStyles.help}>
                {coverNow(form, view) === 'none'
                  ? 'It can’t show: our insurer doesn’t cover shipments from where this piece is.'
                  : 'Off, its page stays and buyers can’t buy it there.'}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <>
          {onSale && (view.status === 'available' || view.status === 'unavailable') && (
            <AvailableSwitch
              artworkId={artworkId}
              available={view.status === 'available'}
              onChanged={(status) => onViewChange({ status })}
            />
          )}
          <p className={formStyles.help}>
            Reserved and Sold are set by The Art Room.
            {onAsk && (
              <>
                {' '}
                If you sell this piece elsewhere, tell us at once:{' '}
                <Button
                  variant="bare"
                  font="dashboard"
                  className={formStyles.askLink}
                  onClick={() => onAsk(`I sold the original ${quotedTitle} outside The Art Room.`)}
                >
                  Sold elsewhere…
                </Button>
              </>
            )}
          </p>
        </>
      )}
    </UniqueRow>
  )
}

/**
 * "Available for sale" (owner, 2026-12-14), the artist's or their gallerist's for them. Stored at
 * once, not with Save: a piece sold elsewhere must stop selling here the moment they say so.
 */
function AvailableSwitch({
  artworkId,
  available,
  onChanged,
}: {
  artworkId: string
  available: boolean
  onChanged: (status: 'available' | 'unavailable') => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const change = async (next: boolean) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/artworks/${artworkId}/availability`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ available: next }),
      })
      if (res.ok) onChanged(next ? 'available' : 'unavailable')
      else setError((await res.json().catch(() => ({}))).error ?? NOT_CHANGED)
    } catch {
      setError(NOT_CHANGED)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className={styles.switchLine}>
        <Toggle
          tone="admin"
          aria-labelledby="unique-available"
          aria-describedby="unique-available-help"
          checked={available}
          disabled={busy}
          onChange={(e) => void change(e.target.checked)}
        />
        <div>
          <span id="unique-available" className={styles.line}>
            Available for sale
          </span>
          <p id="unique-available-help" className={formStyles.help}>
            Turn it off as soon as the piece sells elsewhere, or if you don’t want to sell it now.
            Nobody can buy it here while it’s off. It changes at once, without Save. Prints keep
            selling.
          </p>
        </div>
      </div>
      {error && (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      )}
    </>
  )
}

const NOT_CHANGED = 'That could not be changed. Please try again, or write to The Art Room.'

function SendForApproval({
  form,
  view,
  viewer,
  steps,
  quotedTitle,
  busy,
  check,
  onSend,
}: Pick<UniqueSectionProps, 'form' | 'view' | 'viewer' | 'busy' | 'check' | 'onSend'> & {
  steps: UniqueStep[]
  quotedTitle: string
}) {
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // What is stored: a switch turned on again starts as a draft.
  const review = view.enabled ? view.review : 'draft'
  if (review === 'approved') return null
  if (review === 'submitted') {
    return (
      <p className={styles.line}>
        Sent for approval. Changes you save before The Art Room answers are part of it.
      </p>
    )
  }

  const left = steps.filter(({ done }) => !done).length
  const priceCents = parsePriceCents(form.price)
  const { pct } = rateNow(form, view)

  const send = async () => {
    setError(null)
    const refused = await onSend()
    setConfirming(false)
    setError(refused)
  }

  return (
    <div className={styles.footer}>
      <span className={styles.left}>
        {left > 0
          ? `${left} ${left === 1 ? 'step' : 'steps'} left before ${
              viewer === 'artist' ? 'you can send it' : 'it can be sent'
            } for approval.`
          : 'Everything is ready.'}
      </span>
      <div className={formStyles.actions}>
        <Button
          variant="bare"
          font="dashboard"
          className={formStyles.save}
          disabled={left > 0 || busy}
          onClick={() => {
            if (check()) setConfirming(true)
          }}
        >
          Send for approval
        </Button>
      </div>
      {error && (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      )}
      {confirming && priceCents !== null && (
        <AdminConfirmModal
          title="Check before you send it"
          message={
            <>
              <p className={styles.line}>
                <strong>The original</strong> of {quotedTitle} · Buyers pay {euros(priceCents)}
                {pct !== null &&
                  ` · ${viewer === 'artist' ? 'You earn' : 'The artist earns'} ${euros(
                    originalsSplit(priceCents, pct).artistCents,
                  )}`}
              </p>
              <p className={styles.note}>
                This saves your changes and sends the piece to The Art Room. Once we approve it, it
                goes on sale, and only The Art Room can change its price or take it off sale.
              </p>
            </>
          }
          cancelLabel="Go back"
          confirmLabel="Send for approval"
          busyLabel="Sending…"
          busy={busy}
          focusCancel
          onConfirm={() => void send()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  )
}
