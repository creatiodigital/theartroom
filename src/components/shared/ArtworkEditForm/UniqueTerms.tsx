'use client'

import { useState } from 'react'
import { Check } from '@phosphor-icons/react'

import { Callout } from '@/components/admin/ui/Callout'
import { Button } from '@/components/ui/Button'
import { UNIQUE_TERMS_REFUSED } from '@/lib/gallerists/permissions'

import formStyles from './ArtworkEditForm.module.scss'
import { UniqueRow } from './UniqueRow'

import styles from './UniquePieceSection.module.scss'

/**
 * What an artist agrees to, once for all their originals (PLAN.md, "Artist agreement for unique
 * pieces"). Change the wording and its version together: TERMS_VERSION in lib/uniqueSales/pieceStore.
 */
const TERMS = [
  'I won’t sell a piece cheaper anywhere else while it’s for sale on The Art Room. I can offer it elsewhere at the same price.',
  'If it sells elsewhere, I’ll tell The Art Room within 24 hours.',
  'When it sells here, I’ll answer within 48 hours whether it’s available, and when I can pack it.',
  'I’ll pack it as The Art Room asks and send photos of each step. I or someone I trust will be there when the courier collects it.',
  'What I write about the piece is true, and I’ll send a legal invoice to be paid.',
  'I’m responsible for the packing. If a piece arrives damaged because it wasn’t packed properly, the buyer is refunded and I’m not paid.',
]

/** The unique-piece terms: the artist accepts them, or the super admin for them (`canAcceptUniqueTerms`). */
export function UniqueTerms({
  artistId,
  accepted,
  canAccept,
  isArtist,
  onAccepted,
}: {
  artistId: string
  accepted: boolean
  canAccept: boolean
  isArtist: boolean
  onAccepted: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const accept = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/unique-terms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ artistId }),
      })
      if (res.ok) onAccepted()
      else setError((await res.json().catch(() => ({}))).error ?? 'That could not be saved.')
    } catch {
      setError('That could not be saved. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const list = (
    <ul className={styles.list}>
      {TERMS.map((term) => (
        <li key={term}>{term}</li>
      ))}
    </ul>
  )

  return (
    <UniqueRow step="terms" title="Unique-piece terms">
      {accepted ? (
        <>
          <p className={styles.done}>
            <Check size={16} weight="bold" aria-hidden />
            Accepted, for all {isArtist ? 'your' : 'the artist’s'} originals
          </p>
          <details className={styles.read}>
            <summary>Read the terms</summary>
            {list}
          </details>
        </>
      ) : (
        <>
          <p className={formStyles.help}>Accepted once, for all originals.</p>
          {list}
          {canAccept ? (
            <>
              {!isArtist && (
                <p className={formStyles.help}>
                  You accept them for the artist. It’s recorded under your name.
                </p>
              )}
              <div>
                <Button
                  variant="bare"
                  font="dashboard"
                  className={styles.outline}
                  disabled={busy}
                  onClick={accept}
                >
                  {busy ? 'Saving…' : 'I accept these terms'}
                </Button>
              </div>
            </>
          ) : (
            <p className={formStyles.help}>{UNIQUE_TERMS_REFUSED}</p>
          )}
          {error && (
            <Callout tone="red" role="alert">
              {error}
            </Callout>
          )}
        </>
      )}
    </UniqueRow>
  )
}
