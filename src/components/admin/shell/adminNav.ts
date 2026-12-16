import {
  Article,
  ChartLine,
  ChatCircle,
  ChatsCircle,
  ClockCounterClockwise,
  Code,
  Door,
  EnvelopeSimple,
  Gift,
  ImageSquare,
  Invoice,
  ListNumbers,
  PaintBrush,
  PaperPlaneTilt,
  Percent,
  ShoppingBag,
  SquaresFour,
  Users,
  UsersThree,
  Wallet,
  type Icon,
} from '@phosphor-icons/react'

import type { AttentionMetric } from '@/lib/orders/orderBuckets'

/**
 * Orders: the attention badge (sum of the dashboard's five counts). Exhibitions: to publish
 * (docs/gallerists G2). Unique pieces: to approve; Inquiries: to answer (docs/unique-sales).
 */
export type NavBadge = 'orders' | 'exhibitions' | 'originals' | 'inquiries'

export type AdminNavItemDef = {
  label: string
  href: string
  icon: Icon
  /** What waits there, as a count (`useNavBadges`). */
  badge?: NavBadge
  /** A quieter item: 13 px with a smaller icon (the Developer group, api-reference.dc.html). */
  compact?: boolean
}

export type AdminNavSection = {
  label: 'Sales' | 'Gallery' | 'Team' | 'Developer'
  items: AdminNavItemDef[]
}

export const ADMIN_HOME = '/admin/dashboard'

export const ADMIN_DASHBOARD_ITEM: AdminNavItemDef = {
  label: 'Dashboard',
  href: ADMIN_HOME,
  icon: SquaresFour,
}

export const ADMIN_NAV_SECTIONS: AdminNavSection[] = [
  {
    label: 'Sales',
    items: [
      // GA4: visitors, the way to an order, the 3D room (owner, 2026-11-18; questions.md Q-AN1).
      { label: 'Analytics', href: '/admin/analytics', icon: ChartLine },
      { label: 'Orders', href: '/admin/orders', icon: ShoppingBag, badge: 'orders' },
      // docs/unique-sales: the originals waiting for approval, and their sales.
      {
        label: 'Unique pieces',
        href: '/admin/unique-pieces',
        icon: PaintBrush,
        badge: 'originals',
      },
      { label: 'Inquiries', href: '/admin/inquiries', icon: ChatsCircle, badge: 'inquiries' },
      { label: 'Edition sales', href: '/admin/edition-sales', icon: ListNumbers },
      { label: 'Gift orders', href: '/admin/gift-orders', icon: Gift },
      { label: 'Invoices', href: '/admin/invoices', icon: Invoice },
      { label: 'Payouts', href: '/admin/payouts', icon: Wallet },
      // The gallery's commission, set by the owner (pricing.md, 2026-11-18).
      { label: 'Pricing', href: '/admin/pricing', icon: Percent },
    ],
  },
  {
    label: 'Gallery',
    items: [
      // Users first (owner, 2026-11-26).
      { label: 'Users', href: '/admin/users', icon: Users },
      { label: 'Exhibitions', href: '/admin/exhibitions', icon: Door, badge: 'exhibitions' },
      { label: 'Print presentations', href: '/admin/print-presentations', icon: ImageSquare },
      { label: 'Content', href: '/admin/content', icon: Article },
      // docs/newsletter N5.
      { label: 'Subscribers', href: '/admin/subscribers', icon: EnvelopeSimple },
      { label: 'Newsletter', href: '/admin/newsletter', icon: PaperPlaneTilt },
      // F1 (feedback-list.md): every visitor feedback, each deletable. No badge.
      { label: 'Feedback', href: '/admin/feedback', icon: ChatCircle },
    ],
  },
  {
    // docs/gallerists (decision 6): gallerists (G6) and the audit log (G1).
    label: 'Team',
    items: [
      { label: 'Gallerists', href: '/admin/gallerists', icon: UsersThree },
      { label: 'Audit log', href: '/admin/audit-log', icon: ClockCounterClockwise },
    ],
  },
]

/**
 * The Developer group (developer.md): at the foot of the menu, above the user
 * card. Only for admins and up (`showsDeveloperSection`).
 */
export const ADMIN_DEVELOPER_SECTION: AdminNavSection = {
  label: 'Developer',
  items: [{ label: 'API reference', href: '/admin/api-reference', icon: Code, compact: true }],
}

/**
 * Who sees the Developer group: the roles the API reference page's own gate
 * lets in (`isAdminOrAbove`, lib/authUtils.ts). That module imports `@/auth`
 * and stays out of client code, so the two roles are spelled out here.
 */
export function showsDeveloperSection(userType: string | undefined): boolean {
  return userType === 'admin' || userType === 'superAdmin'
}

/** An item is lit for its own page and everything under it (/admin/orders/123 → Orders). */
export function isNavItemActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`)
}

export type OrdersBadge = { count: number; tone: 'red' | 'amber'; label: string }

/**
 * The Orders badge: the sum of the five attention counts. Hidden (null) at 0
 * and while the counts are unknown, so a failed read never shows as "nothing
 * to do". Red as soon as money is owed or an order is flagged, amber otherwise.
 */
export function ordersBadge(metrics: Record<AttentionMetric, number> | null): OrdersBadge | null {
  if (!metrics) return null
  const count =
    metrics.refundOwed + metrics.attention + metrics.new + metrics.toPlace + metrics.deliveredUnpaid
  if (count === 0) return null
  return {
    count,
    tone: metrics.refundOwed + metrics.attention > 0 ? 'red' : 'amber',
    label: count === 1 ? '1 order needs attention' : `${count} orders need attention`,
  }
}
