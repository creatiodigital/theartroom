import type { ReactNode } from 'react'
import Link from 'next/link'
import c from 'classnames'

import styles from './OrderPrintButton.module.scss'

/**
 * The button of a work's card, on its caption's right, level with the title: "Order print", and on
 * Originals "Buy original", "Inquire" or "Sold out" (owner, 2026-12-14: "as we do for prints"). It
 * opens the work's page.
 */
export const CardButton = ({
  href,
  className,
  children,
}: {
  href: string
  className?: string
  children: ReactNode
}) => (
  <Link href={href} className={c(styles.button, className)}>
    {children}
  </Link>
)

/**
 * The one "Order print" button under every printable work (docs/public-redesign/README.md "Order
 * print"): outlined, 38px, ORDER PRINT, no icon (owner, 2026-11-12: the bag removed everywhere).
 * Same link as today's (the artwork page, never straight to the wizard). Not rendered by callers
 * when the work has no print.
 */
export const OrderPrintButton = (props: { href: string; className?: string }) => (
  <CardButton {...props}>Order print</CardButton>
)
