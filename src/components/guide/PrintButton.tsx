'use client'

import { Printer } from '@phosphor-icons/react'

import { Button } from '@/components/ui/Button'

import styles from './Guide.module.scss'

/** "Print or save as PDF": the browser's print, with the guide's print stylesheet. */
export function PrintButton() {
  return (
    <Button
      variant="bare"
      font="dashboard"
      className={styles.outlineButton}
      onClick={() => window.print()}
    >
      <Printer size={16} weight="light" aria-hidden />
      Print or save as PDF
    </Button>
  )
}
