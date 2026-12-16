'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { X } from '@phosphor-icons/react'

import { Callout } from '@/components/admin/ui/Callout'
import { Button } from '@/components/ui/Button'
import FileInput from '@/components/ui/FileInput/FileInput'
import { shortDay } from '@/lib/gallerists/stageLine'
import {
  needsPackingApproval,
  PACKING_FILE_MAX_BYTES,
  PACKING_PHOTOS_MAX,
  PACKING_PLAN_LIMIT,
} from '@/lib/uniqueSales/packing'
import { UNIQUE_PIECES_PATH } from '@/lib/uniqueSales/saleView'

import formStyles from './ArtworkEditForm.module.scss'
import { RequiredMark } from './RequiredMark'
import { shrinkPhoto } from './shrinkPhoto'
import styles from './UniquePieceSection.module.scss'
import type { UniqueSectionProps } from './UniquePieceSection'
import { UniqueRow } from './UniqueRow'

const FAILED = 'That didn’t work. Please try again.'
const PLAN_ID = 'unique-packing-plan'

/**
 * How it's packed (docs/unique-sales UQ8): only for the pieces whose packing our insurer approves
 * before they go on sale. The description is saved with the artwork, each photo at once. Approved,
 * it can only be read.
 */
export function UniquePacking({
  form,
  view,
  artworkId,
  artworkType,
  onChange,
  onViewChange,
}: Pick<
  UniqueSectionProps,
  'form' | 'view' | 'artworkId' | 'artworkType' | 'onChange' | 'onViewChange'
>) {
  const { plan, photos, approvedAt } = view.packing
  const needed = needsPackingApproval({
    artworkType,
    packingType: form.packingType,
    chosen: form.answers.chosen,
  })
  if (!needed && !approvedAt) return null

  const setPhotos = (next: string[]) => onViewChange({ packing: { ...view.packing, photos: next } })

  return (
    <UniqueRow step="packingPlan" title="How it’s packed">
      {approvedAt ? (
        <>
          <p className={styles.line}>
            <strong>Approved by our insurer</strong> · {shortDay(approvedAt)}
          </p>
          <p className={styles.plan}>{plan}</p>
          <PackingPhotos artworkId={artworkId} photos={photos} />
          <p className={formStyles.help}>
            When it sells, pack it this way: our insurer only covers this packing. To change it,
            write to The Art Room.
          </p>
        </>
      ) : (
        <>
          <p className={formStyles.help}>
            Our insurer approves the packing of sculptures, and of works with glass or fragile
            parts, before they go on sale. Plan for new, rigid materials and two boxes, one inside
            the other, with nothing outside that says what’s in it. Buyers never see this.
          </p>
          <div className={formStyles.field}>
            <div className={formStyles.labelRow}>
              <label htmlFor={PLAN_ID} className={formStyles.label}>
                How do you pack it?
              </label>
              {!form.packingPlan.trim() && <RequiredMark />}
            </div>
            <textarea
              id={PLAN_ID}
              className={formStyles.textarea}
              rows={4}
              maxLength={PACKING_PLAN_LIMIT}
              placeholder="e.g. Glass taped, acid-free paper, 5 cm of foam on every side, a double-wall box inside a second one with 5 cm of padding between them."
              value={form.packingPlan}
              onChange={(e) => {
                const packingPlan = e.target.value
                onChange((current) => ({ ...current, packingPlan }))
              }}
            />
          </div>
          <AddPhotos artworkId={artworkId} photos={photos} onPhotos={setPhotos} />
          {view.canControl && view.enabled && (
            <p className={formStyles.help}>
              The insurer’s approval is added on{' '}
              <Link className={styles.link} href={`${UNIQUE_PIECES_PATH}/${artworkId}`}>
                this piece’s page in Unique pieces
              </Link>
              .
            </p>
          )}
        </>
      )}
    </UniqueRow>
  )
}

function AddPhotos({
  artworkId,
  photos,
  onPhotos,
}: {
  artworkId: string
  photos: string[]
  onPhotos: (photos: string[]) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** What the server has now, or the reason it said no. */
  const send = async (init: RequestInit, query = ''): Promise<string | null> => {
    try {
      const res = await fetch(`/api/artworks/${artworkId}/packing${query}`, init)
      const data = (await res.json().catch(() => null)) as {
        photos?: string[]
        error?: string
      } | null
      if (!res.ok || !data?.photos) return data?.error ?? FAILED
      onPhotos(data.photos)
      return null
    } catch {
      return FAILED
    }
  }

  const add = async (files: File[]) => {
    setBusy(true)
    setError(null)
    for (const file of files) {
      const photo = await shrinkPhoto(file, PACKING_FILE_MAX_BYTES)
      const body = new FormData()
      if (photo) body.set('file', photo)
      const refused = photo
        ? await send({ method: 'POST', body })
        : 'That photo couldn’t be read. Use a JPG, PNG or WebP.'
      if (refused) {
        setError(refused)
        break
      }
    }
    setBusy(false)
  }

  const remove = async (id: string) => {
    setBusy(true)
    setError(await send({ method: 'DELETE' }, `?photo=${encodeURIComponent(id)}`))
    setBusy(false)
  }

  return (
    <div className={formStyles.field}>
      <div className={formStyles.labelRow}>
        <span className={formStyles.label}>Photos of the packing</span>
        {photos.length === 0 && <RequiredMark />}
      </div>
      <p className={formStyles.help}>
        The materials and the boxes you’ll use, or an artwork you packed the same way. Up to{' '}
        {PACKING_PHOTOS_MAX}.
      </p>
      <PackingPhotos
        artworkId={artworkId}
        photos={photos}
        onRemove={busy ? undefined : (id) => void remove(id)}
      />
      {photos.length < PACKING_PHOTOS_MAX && (
        <div>
          <FileInput
            ref={input}
            id="unique-packing-photos"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={(e) => {
              const files = [...(e.target.files ?? [])]
              // The same file can be chosen again after an error.
              e.target.value = ''
              if (files.length > 0) void add(files)
            }}
          />
          <Button
            variant="bare"
            font="dashboard"
            className={styles.outline}
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            {busy ? 'One moment…' : 'Add photos of the packing'}
          </Button>
        </div>
      )}
      {error && (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      )}
    </div>
  )
}

function PackingPhotos({
  artworkId,
  photos,
  onRemove,
}: {
  artworkId: string
  photos: string[]
  onRemove?: (id: string) => void
}) {
  if (photos.length === 0) return null
  return (
    <ul className={styles.packingPhotos}>
      {photos.map((id, index) => (
        <li key={id}>
          <img
            src={`/api/artworks/${artworkId}/packing?photo=${id}`}
            alt={`Packing, photo ${index + 1}`}
          />
          {onRemove && (
            <Button
              variant="bare"
              className={styles.removePhoto}
              aria-label={`Remove photo ${index + 1} of the packing`}
              onClick={() => onRemove(id)}
            >
              <X size={16} aria-hidden />
            </Button>
          )}
        </li>
      ))}
    </ul>
  )
}
