'use client'

import { useState } from 'react'
import { DownloadSimple } from '@phosphor-icons/react'

import { Button } from '@/components/ui/Button'

import { downloadOriginal } from './originalsApi'
import styles from './Originals.module.scss'

/**
 * Download original (docs/gallerists G5): the admin's, on the artwork and the order page. The
 * server writes "Downloaded original" to the audit log, then hands a link that works 5 minutes.
 */
export function DownloadOriginalButton({
  artworkId,
  from,
  hint = 'Logged. The link works for 5 minutes.',
}: {
  artworkId: string
  /** 'order': logged as from an order page. */
  from?: 'order'
  hint?: string | null
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const download = async () => {
    setBusy(true)
    setError(null)
    try {
      await downloadOriginal(artworkId, from)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The download could not start.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <span className={styles.download}>
      <Button
        variant="secondary"
        font="dashboard"
        iconLeft={<DownloadSimple size={16} weight="light" aria-hidden />}
        disabled={busy}
        onClick={() => void download()}
        label={busy ? 'Preparing…' : 'Download original'}
      />
      {error ? (
        <span role="alert" className={styles.error}>
          {error}
        </span>
      ) : (
        hint && <span className={styles.hint}>{hint}</span>
      )}
    </span>
  )
}
