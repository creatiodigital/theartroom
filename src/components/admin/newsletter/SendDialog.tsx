'use client'

import { useId, useState, type FormEvent } from 'react'
import { PaperPlaneTilt } from '@phosphor-icons/react'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import Input from '@/components/ui/Input/Input'

import { wordsOf } from './api'

import styles from './Newsletter.module.scss'

const WORD = 'SEND'

/** "Send to 412 subscribers…" (docs/newsletter N5): the subject, how many, and SEND typed out. */
export function SendDialog({
  subject,
  subscribers,
  onSend,
  onClose,
}: {
  subject: string
  subscribers: number
  onSend: (typed: string) => Promise<void>
  onClose: () => void
}) {
  const formId = useId()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = typed.trim() === WORD

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setError('')
    try {
      await onSend(WORD)
      onClose()
    } catch (failure) {
      setError(wordsOf(failure))
      setBusy(false)
    }
  }

  return (
    <AdminConfirmModal
      title={`Send to ${subscribers} ${subscribers === 1 ? 'subscriber' : 'subscribers'}?`}
      icon={PaperPlaneTilt}
      message={
        <form id={formId} className={styles.form} onSubmit={submit}>
          <p>
            <strong>{subject}</strong>
            <br />
            It goes out at once and can’t be called back.
          </p>
          <div className={styles.field}>
            <label htmlFor={`${formId}-word`} className={styles.fieldLabel}>
              Type <strong>{WORD}</strong> to send it
            </label>
            <Input
              id={`${formId}-word`}
              size="bare"
              inputClassName={styles.input}
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
        </form>
      }
      warning={error || undefined}
      confirmLabel="Send"
      busyLabel="Sending…"
      confirmDisabled={!ready}
      busy={busy}
      form={formId}
      onCancel={onClose}
    />
  )
}
