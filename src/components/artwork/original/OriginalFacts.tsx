import { useId } from 'react'

import { formatWeight } from '@/lib/units/format'
import type { PublicOriginal } from '@/lib/uniqueSales/publicOriginal'

import styles from './Original.module.scss'

type Fact = { title: string; text: string | null }

const Facts = ({ title, facts }: { title: string; facts: Fact[] }) => {
  const headingId = useId()
  const known = facts.filter(({ text }) => text)
  if (known.length === 0) return null
  return (
    <section aria-labelledby={headingId} className={styles.facts}>
      <h2 id={headingId} className={styles.heading}>
        {title}
      </h2>
      <dl className={styles.factList}>
        {known.map((fact) => (
          <div key={fact.title} className={styles.fact}>
            <dt>{fact.title}</dt>
            <dd>{fact.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/**
 * Display and care, and Condition and details, under the two columns (board Main): what the artist
 * answered, so nothing is a surprise on arrival.
 */
export const OriginalFacts = ({ original }: { original: PublicOriginal }) => (
  <div className={styles.factColumns}>
    <Facts title="Display and care" facts={original.care} />
    <Facts
      title="Condition and details"
      facts={[
        { title: 'Condition', text: original.condition },
        { title: 'Condition note', text: original.conditionNote },
        { title: 'Signature', text: original.signature },
        {
          title: 'Weight',
          text: original.weightKg ? formatWeight(original.weightKg) : null,
        },
        {
          title: 'Certificate',
          text: 'A certificate of authenticity, signed by the artist, travels with the piece',
        },
      ]}
    />
  </div>
)
