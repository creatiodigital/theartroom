import type { ReactNode } from 'react'
import c from 'classnames'

import { PageLayout } from '@/components/ui/PageLayout'

import styles from './ContentPage.module.scss'

type ContentFrameProps = {
  /** Sentence case. */
  title: string
  subtitle?: ReactNode
  /** Beside "On this page" (ContentPage, How to buy). */
  withList?: boolean
  children: ReactNode
}

/**
 * The content pages' template without their text (docs/public-redesign/legal.md): the header and
 * footer, the title and its line, a hairline, then whatever goes under it.
 */
export const ContentFrame = ({ title, subtitle, withList, children }: ContentFrameProps) => (
  <PageLayout>
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </header>
      <div className={c(styles.body, withList && styles.withList)}>{children}</div>
    </div>
  </PageLayout>
)
