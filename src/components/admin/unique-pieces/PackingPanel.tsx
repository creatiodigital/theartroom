'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { Callout } from '@/components/admin/ui/Callout'
import { Panel } from '@/components/admin/ui/Panel'
import { Button } from '@/components/ui/Button'
import FileInput from '@/components/ui/FileInput/FileInput'
import { PACKING_APPROVAL_REFUSED } from '@/lib/gallerists/permissions'
import { shortDay } from '@/lib/gallerists/stageLine'
import type { PieceReview } from '@/lib/uniqueSales/approvalView'
import { PACKING_FILE_MAX_BYTES } from '@/lib/uniqueSales/packing'

import styles from './UniquePieces.module.scss'

const FAILED = 'Something went wrong. Please try again.'

/**
 * How a fragile piece is packed, and the insurer's written approval of it (docs/unique-sales UQ8):
 * without it the piece can't be approved, nor leave with the gallery's courier.
 */
export function PackingPanel({
  piece,
  check,
}: {
  piece: PieceReview
  check: NonNullable<PieceReview['packingCheck']>
}) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const path = `/api/admin/unique-pieces/${piece.id}/packing`
  const complete = Boolean(check.plan) && check.photos.length > 0

  const send = async (init: RequestInit) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(path, init)
      if (res.ok) router.refresh()
      else setError((await res.json().catch(() => null))?.error ?? FAILED)
    } catch {
      setError(FAILED)
    } finally {
      setBusy(false)
      setRemoving(false)
    }
  }
  const upload = (file: File) => {
    if (file.size > PACKING_FILE_MAX_BYTES) {
      setError('Keep the file under 4 MB.')
      return
    }
    const body = new FormData()
    body.set('seen', piece.packingSeen)
    body.set('file', file)
    void send({ method: 'POST', body })
  }

  return (
    <Panel title="Packing" subtitle="Private: only its artist, their gallerist and the admins.">
      {check.plan ? (
        <p className={styles.plan}>{check.plan}</p>
      ) : (
        <p className={styles.missing}>Not described yet</p>
      )}
      {check.photos.length > 0 ? (
        <ul className={styles.photos}>
          {check.photos.map((id, index) => (
            <li key={id} className={styles.photo}>
              <a href={`${path}?photo=${id}`} target="_blank" rel="noreferrer">
                <img src={`${path}?photo=${id}`} alt={`Packing, photo ${index + 1}`} />
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.missing}>No photo yet</p>
      )}

      {check.approvedAt ? (
        <div className={styles.actions}>
          <span>
            Approved by Secursus, added {shortDay(check.approvedAt)}:{' '}
            <a className={styles.fileLink} href={`${path}?approval=1`}>
              {check.approvalName}
            </a>
          </span>
          {piece.canDecide && (
            <Button
              variant="secondary"
              font="dashboard"
              label="Remove…"
              disabled={busy}
              onClick={() => setRemoving(true)}
            />
          )}
        </div>
      ) : piece.canDecide ? (
        <>
          <Callout tone="amber" title="Secursus approves this packing first.">
            Send them this description and these photos. When they say yes in writing, add their
            answer here. From then on the packing can’t change.
          </Callout>
          <div className={styles.actions}>
            <FileInput
              ref={input}
              id="packing-approval"
              accept="application/pdf,image/jpeg,image/png"
              onChange={(e) => {
                const file = e.target.files?.[0]
                // The same file can be chosen again after an error.
                e.target.value = ''
                if (file) upload(file)
              }}
            />
            <Button
              variant="secondary"
              font="dashboard"
              disabled={busy || !complete}
              label={busy ? 'Uploading…' : 'Add Secursus’s approval'}
              onClick={() => input.current?.click()}
            />
            <span className={styles.quiet}>PDF, JPG or PNG, under 4 MB</span>
          </div>
        </>
      ) : (
        <p className={styles.quiet}>Not approved yet. {PACKING_APPROVAL_REFUSED}</p>
      )}
      {error && (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      )}

      {removing && (
        <AdminConfirmModal
          title="Remove the insurer’s approval?"
          message={
            <p className={styles.line}>
              The file is deleted, and the packing can change again. Until a new approval is here,
              this piece can’t leave with our courier.
            </p>
          }
          cancelLabel="Keep it"
          confirmLabel="Remove"
          busyLabel="Removing…"
          destructive
          focusCancel
          busy={busy}
          onConfirm={() => void send({ method: 'DELETE' })}
          onCancel={() => setRemoving(false)}
        />
      )}
    </Panel>
  )
}
