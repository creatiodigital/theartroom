'use client'

import { Question } from '@phosphor-icons/react'
import c from 'classnames'

import { useHelpTopic } from '@/components/guide/EditorHelpContext'
import { Tooltip } from '@/components/ui/Tooltip'
import type { GuideHelpTopic } from '@/content/guide/types'

import styles from './HelpLink.module.scss'

/**
 * The **?** in a panel's header (docs/artist-guide GU3): its article in the guide, at the right
 * step, in a new tab so nothing in the editor is lost. Nothing while no article covers it.
 */
export function HelpLink({ topic, className }: { topic: GuideHelpTopic; className?: string }) {
  const guide = useHelpTopic(topic)
  if (!guide) return null
  return (
    <Tooltip label={`${guide.article}, in the guide`} placement="bottom">
      <a
        className={c(styles.link, className)}
        href={guide.href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${guide.article}, in the guide (opens in a new tab)`}
      >
        <Question size={18} weight="light" aria-hidden />
      </a>
    </Tooltip>
  )
}
