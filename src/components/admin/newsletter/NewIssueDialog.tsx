'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { SegmentedControl } from '@/components/admin/ui/SegmentedControl'
import { STARTED_FROM, type StartedFrom } from '@/lib/newsletter/blocks'

import { call, wordsOf } from './api'
import { PICK_WORDS, optionsFor, type PickContent } from './pick'

import styles from './Newsletter.module.scss'

const FROM = (['exhibition', 'artist', 'blank'] as const).map((id) => ({
  id,
  label: STARTED_FROM[id],
}))

const FORM = 'new-newsletter'

/** "New issue" (docs/newsletter N5): start from a new exhibition, a new artist, or blank. */
export function NewIssueDialog({
  content,
  onClose,
}: {
  content: PickContent
  onClose: () => void
}) {
  const router = useRouter()
  const [from, setFrom] = useState<StartedFrom>('exhibition')
  const [picked, setPicked] = useState({
    exhibition: content.exhibitions[0]?.id ?? '',
    artist: content.artists[0]?.id ?? '',
    blank: '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const options = from === 'blank' ? [] : optionsFor(from, content)
  const nothing = from !== 'blank' && options.length === 0

  const start = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || nothing) return
    setBusy(true)
    setError('')
    try {
      const { id } = await call<{ id: string }>('issues', 'POST', {
        startedFrom: from,
        ...(from === 'blank' ? {} : { pickedId: picked[from] }),
      })
      router.push(`/admin/newsletter/${id}`)
    } catch (failure) {
      setError(wordsOf(failure))
      setBusy(false)
    }
  }

  return (
    <AdminConfirmModal
      title="New issue"
      icon={null}
      message={
        <form id={FORM} className={styles.form} onSubmit={start}>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>Start from</span>
            <SegmentedControl label="Start from" options={FROM} value={from} onChange={setFrom} />
          </div>
          {from !== 'blank' &&
            (nothing ? (
              <p className={styles.hint}>{PICK_WORDS[from].none}</p>
            ) : (
              <AdminSelect
                label={PICK_WORDS[from].label}
                size="form"
                value={picked[from]}
                onChange={(value) => setPicked({ ...picked, [from]: value })}
              >
                {options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </AdminSelect>
            ))}
        </form>
      }
      warning={error || undefined}
      confirmLabel="Start"
      busyLabel="Starting…"
      confirmDisabled={nothing}
      busy={busy}
      form={FORM}
      onCancel={onClose}
    />
  )
}
