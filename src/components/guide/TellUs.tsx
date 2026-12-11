'use client'

import { useState } from 'react'
import { ChatCircleText } from '@phosphor-icons/react'

import { useStudioMessageSender } from '@/components/dashboard/StudioMessageBox'
import { AskUsDialog } from '@/components/dashboard/StudioMessageBox/AskUsDialog'
import { Button } from '@/components/ui/Button'

import styles from './Guide.module.scss'

/**
 * "Something missing or out of date? Tell us" (docs/artist-guide GU5): opens the studio's message
 * box in a window (as "Ask us" does), prefilled with the article's name, so it reaches The Art Room
 * as a studio message, with a reply by email. Nothing for whoever can't send one (an admin on their
 * own account). `bar`: the guide home's last line; `card`: beside an article's Next.
 */
export function TellUs({
  question,
  message,
  look,
}: {
  question: string
  /** The message's first words; the cursor waits after them. */
  message: string
  look: 'bar' | 'card'
}) {
  const sender = useStudioMessageSender()
  const [open, setOpen] = useState(false)
  if (!sender) return null

  return (
    <div className={look === 'bar' ? styles.tellBar : styles.tellCard}>
      <span className={styles.tellQuestion}>
        {look === 'bar' && <ChatCircleText size={18} weight="light" aria-hidden />}
        {question}
      </span>
      <Button
        variant="bare"
        font="dashboard"
        className={styles.outlineButton}
        onClick={() => setOpen(true)}
      >
        Tell us
      </Button>
      {open && <AskUsDialog message={message} onClose={() => setOpen(false)} />}
    </div>
  )
}
