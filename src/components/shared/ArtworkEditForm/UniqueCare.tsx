'use client'

import { Input } from '@/components/ui/Input'
import {
  CARE_NOTE,
  NOTE_LIMIT,
  questionsFor,
  toggleAnswer,
  unanswered,
} from '@/lib/uniqueSales/piece'

import formStyles from './ArtworkEditForm.module.scss'
import { OptionChips } from './OptionChips'
import { RequiredMark } from './RequiredMark'
import type { UniqueSectionProps } from './UniquePieceSection'
import { UniqueRow } from './UniqueRow'

const CARE_TITLE = 'How to care for it'

/** Display and care: plain questions with ready-made answers, only those this kind of work is asked. */
export function UniqueCare({
  form,
  artworkType,
  onChange,
}: Pick<UniqueSectionProps, 'form' | 'onChange'> & { artworkType: string }) {
  const { answers, packingType } = form
  const questions = questionsFor({ artworkType, packingType, chosen: answers.chosen })
  const open = unanswered({ artworkType, packingType, answers })
  const openTitles = [
    ...questions.filter(({ id }) => open.includes(id)).map(({ title }) => title),
    ...(open.includes(CARE_NOTE) ? [CARE_TITLE] : []),
  ]

  const setNote = (id: string, note: string) =>
    onChange((current) => ({
      ...current,
      answers: { ...current.answers, notes: { ...current.answers.notes, [id]: note } },
    }))

  return (
    <UniqueRow step="care" title="Display and care">
      <p className={formStyles.help}>
        Buyers read these answers on the piece’s page.
        {openTitles.length > 0 && ` Still to answer: ${openTitles.join(' · ')}`}
      </p>
      {questions.map((question) => (
        <div key={question.id} className={formStyles.field}>
          <OptionChips
            title={question.title}
            options={question.options.map(({ id, label }) => ({
              id,
              label,
              pressed: answers.chosen.includes(id),
            }))}
            onToggle={(id) =>
              onChange((current) => ({
                ...current,
                answers: {
                  ...current.answers,
                  chosen: toggleAnswer(current.answers.chosen, id),
                },
              }))
            }
          />
          {question.options.map(
            ({ id, note }) =>
              note &&
              answers.chosen.includes(id) && (
                <NoteField
                  key={id}
                  id={`unique-note-${id}`}
                  label={note}
                  value={answers.notes[id] ?? ''}
                  onChange={(value) => setNote(id, value)}
                />
              ),
          )}
        </div>
      ))}
      <NoteField
        id="unique-note-care"
        label={CARE_TITLE}
        placeholder="e.g. Dust with a dry, soft brush. No water or cleaning products."
        value={answers.notes[CARE_NOTE] ?? ''}
        onChange={(value) => setNote(CARE_NOTE, value)}
      />
    </UniqueRow>
  )
}

export function NoteField({
  id,
  label,
  value,
  placeholder,
  required = false,
  onChange,
}: {
  id: string
  label: string
  value: string
  placeholder?: string
  /** Says so beside the label while it's empty. */
  required?: boolean
  onChange: (value: string) => void
}) {
  return (
    <div className={formStyles.field}>
      <div className={formStyles.labelRow}>
        <label htmlFor={id} className={formStyles.label}>
          {label}
        </label>
        {required && !value.trim() && <RequiredMark />}
      </div>
      <Input
        id={id}
        type="text"
        size="bare"
        inputClassName={formStyles.input}
        value={value}
        required={required}
        maxLength={NOTE_LIMIT}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
