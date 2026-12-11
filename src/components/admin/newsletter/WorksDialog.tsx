'use client'

import { useId, useState, type FormEvent } from 'react'
import Image from 'next/image'

import { AdminCheckbox } from '@/components/admin/ui/AdminCheckbox'
import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { MAX_WORKS } from '@/lib/newsletter/blocks'

import { PICK_WORDS, optionsFor, type PickContent } from './pick'

import styles from './Newsletter.module.scss'

/** Which works a Works block shows: an exhibition, and up to three of the works on its page. */
export function WorksDialog({
  content,
  exhibitionId,
  artworkIds,
  onPick,
  onClose,
}: {
  content: PickContent
  exhibitionId: string
  artworkIds: string[]
  onPick: (exhibitionId: string, artworkIds: string[]) => void
  onClose: () => void
}) {
  const formId = useId()
  const firstThree = (id: string) =>
    content.exhibitions
      .find((e) => e.id === id)
      ?.works.slice(0, MAX_WORKS)
      .map((work) => work.id) ?? []
  const known = content.exhibitions.some((e) => e.id === exhibitionId)
  const [from, setFrom] = useState(known ? exhibitionId : (content.exhibitions[0]?.id ?? ''))
  const [chosen, setChosen] = useState(
    known && artworkIds.length ? artworkIds : firstThree(known ? exhibitionId : from),
  )

  const works = content.exhibitions.find((e) => e.id === from)?.works ?? []
  // In the exhibition's own order; one taken off its page since is gone.
  const ready = works.filter((work) => chosen.includes(work.id)).map((work) => work.id)
  const full = ready.length >= MAX_WORKS

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (ready.length) onPick(from, ready)
  }

  return (
    <AdminConfirmModal
      title="Choose the works"
      icon={null}
      size="wide"
      message={
        <form id={formId} className={styles.form} onSubmit={submit}>
          {content.exhibitions.length === 0 ? (
            <p className={styles.hint}>{PICK_WORDS.exhibition.none}</p>
          ) : (
            <>
              <AdminSelect
                label={PICK_WORDS.exhibition.label}
                size="form"
                value={from}
                onChange={(id) => {
                  setFrom(id)
                  setChosen(firstThree(id))
                }}
              >
                {optionsFor('exhibition', content).map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </AdminSelect>
              <p className={styles.hint}>
                {works.length === 0
                  ? 'This exhibition has no works on its page.'
                  : full
                    ? `Up to ${MAX_WORKS}. Uncheck one to choose another.`
                    : `Up to ${MAX_WORKS}.`}
              </p>
              <div className={styles.works}>
                {works.map((work) => {
                  const on = ready.includes(work.id)
                  return (
                    <div key={work.id} className={styles.work}>
                      <Image
                        src={work.imageUrl}
                        alt=""
                        width={160}
                        height={160}
                        sizes="160px"
                        className={styles.workImage}
                      />
                      <AdminCheckbox
                        id={`${formId}-${work.id}`}
                        label={work.title}
                        checked={on}
                        onChange={(next) => {
                          if (!next) setChosen(ready.filter((id) => id !== work.id))
                          else if (!full) setChosen([...ready, work.id])
                        }}
                      />
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </form>
      }
      confirmLabel="Choose"
      confirmDisabled={ready.length === 0}
      form={formId}
      onCancel={onClose}
    />
  )
}
