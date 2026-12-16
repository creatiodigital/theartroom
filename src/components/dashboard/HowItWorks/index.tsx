import type { Icon } from '@phosphor-icons/react'
import {
  ArrowsClockwise,
  Coins,
  Diamond,
  Package,
  ShieldCheck,
} from '@phosphor-icons/react/dist/ssr'

import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'

import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'
import { StudioMessageBox } from '@/components/dashboard/StudioMessageBox'

import styles from './HowItWorks.module.scss'

/**
 * /dashboard/how-it-works (docs/artist-sales/README.md S3; designs/how-it-works.dc.html). Static:
 * the copy is the board's, checked against the code (README Built notes say where the code won).
 */

const STEPS = [
  {
    title: 'A buyer orders',
    text: 'They pay in our shop. For a limited edition, the next number is set aside.',
  },
  { title: 'We make the print', text: 'Our fine-art lab prints and, if chosen, frames it.' },
  { title: 'It ships', text: 'Packed with care and sent with tracking.' },
  { title: 'It arrives', text: 'The buyer receives it. The 14-day period starts.' },
  {
    title: 'You are paid',
    text: 'Your earnings are sent to your bank, and the sale appears in Print sales.',
  },
]

type Topic = { id: string; title: string; text: string; icon: Icon | 'No.' }

const TOPICS: Topic[] = [
  {
    id: 'earn',
    icon: Coins,
    title: 'What you earn',
    // docs/price-lock: once on sale, the price is The Art Room's to change.
    text: "A fixed amount for every print, agreed with you in advance: one amount per artwork, or per size for a limited edition. Once a work is on sale, only we can change it, so ask us any time. The paper, frame or any other choice the buyer makes never changes what you're paid.",
  },
  {
    id: 'handle',
    icon: Package,
    title: 'What we take care of',
    text: "Payment, printing at our fine-art lab, framing, packing, shipping, customs, tracking and every conversation with the buyer. You don't need to do anything when a print sells.",
  },
  {
    id: 'editions',
    icon: 'No.',
    title: 'Limited editions',
    text: "Each number is a single work and is sold only once. You'll see every number sold in Print sales, with its variant. If an order is canceled before its print is made, that number goes back on sale.",
  },
  {
    id: 'wrong',
    icon: ArrowsClockwise,
    title: 'If something goes wrong',
    text: "If a print arrives damaged, we remake the same copy (same edition number) at no cost to you. If the buyer prefers a refund, the sale is canceled, so it isn't paid or listed.",
  },
  {
    id: 'privacy',
    icon: ShieldCheck,
    title: "Buyers' privacy",
    text: "Buyers trust us with their names and addresses, so we never share them, with you or anyone else. You'll always see what sold, when and what you earned.",
  },
  {
    id: 'unique',
    icon: Diamond,
    title: 'Unique pieces',
    // docs/unique-sales: out of an original's price, on top of a print's. Never a rate here.
    text: "You set the price buyers pay, and our commission is taken out of it. For prints, it's added on top. We approve every original before it goes on sale, and you're paid about one month after it sells. Originals aren't part of Print sales.",
  },
]

export function HowItWorksPage() {
  return (
    <div className={page.page}>
      <AdminPageHeader
        title="How selling works"
        description="How we sell prints of your work, what you earn and when you're paid. Plain words, no small print."
      />

      <section aria-labelledby="how-steps" className={styles.panel}>
        <div className={styles.titles}>
          <h2 id="how-steps" className={styles.title}>
            From an order to your bank
          </h2>
          <p className={styles.text}>
            Every print follows the same path. You&apos;re paid 14 days after it reaches its buyer.
          </p>
        </div>
        <ol className={styles.steps}>
          {STEPS.map((step, i) => (
            <li key={step.title} className={styles.step}>
              <span aria-hidden className={styles.badge}>
                {i + 1}
              </span>
              <span className={styles.stepTitle}>{step.title}</span>
              <span className={styles.stepText}>{step.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <div className={styles.topics}>
        {TOPICS.map((topic) => {
          const TopicIcon = topic.icon
          return (
            <section key={topic.id} aria-labelledby={`how-${topic.id}`} className={styles.topic}>
              <span aria-hidden className={styles.icon}>
                {TopicIcon === 'No.' ? (
                  <span className={styles.no}>No.</span>
                ) : (
                  <TopicIcon size={20} weight="light" />
                )}
              </span>
              <h2 id={`how-${topic.id}`} className={styles.title}>
                {topic.title}
              </h2>
              <p className={styles.text}>{topic.text}</p>
            </section>
          )
        })}
      </div>

      {/* No agreement date or document is stored yet: the date and "Read your agreement" stay
          hidden until one is (README S3); the promise stays. */}
      <section aria-labelledby="how-agreement" className={styles.panel}>
        <div className={styles.titles}>
          <h2 id="how-agreement" className={styles.title}>
            Your agreement with The Art Room
          </h2>
          <p className={styles.text}>
            Everything on this page is part of your agreement with us. We promise never to sell your
            work behind your back: every sale is recorded and shown to you.
          </p>
        </div>
      </section>

      <StudioMessageBox />
    </div>
  )
}
