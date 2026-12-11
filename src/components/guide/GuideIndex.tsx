'use client'

import { useState, type ReactNode } from 'react'

import { SearchField } from '@/components/admin/ui/SearchField'

import styles from './Guide.module.scss'

export type GuideIndexCard = {
  slug: string
  group: string
  /** What the search looks in: the title, the summary, the steps' and sections' titles. */
  haystack: string
  /** The card, rendered on the server. */
  card: ReactNode
}

/**
 * The guide's home under its title (designs/guide-home.dc.html): the search box, then either the
 * whole page (`children` and the article cards by group) or the cards the search finds. Searches
 * titles and headings in the browser: no request, nothing stored.
 */
export function GuideIndex({
  groups,
  cards,
  children,
}: {
  groups: readonly { id: string; title: string }[]
  cards: GuideIndexCard[]
  children: ReactNode
}) {
  const [query, setQuery] = useState('')
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = words.length
    ? cards.filter((card) => words.every((word) => card.haystack.includes(word)))
    : null

  return (
    <>
      <header className={styles.homeHead}>
        <div className={styles.homeTitles}>
          <h1 className={styles.pageTitle}>Guide</h1>
          <p className={styles.lead}>Build, light and bake an exhibition on your own.</p>
        </div>
        <div className={styles.search}>
          <SearchField
            label="Search the guide"
            placeholder="Search the guide"
            value={query}
            onChange={setQuery}
          />
        </div>
      </header>

      {found ? (
        <section aria-label="Search results" className={styles.group}>
          <p role="status" className={styles.meta}>
            {found.length === 0
              ? 'Nothing found. Try another word.'
              : found.length === 1
                ? '1 article'
                : `${found.length} articles`}
          </p>
          <div className={styles.cards}>
            {found.map((c) => (
              <div key={c.slug}>{c.card}</div>
            ))}
          </div>
        </section>
      ) : (
        <>
          {children}
          {groups.map((group) => {
            const inGroup = cards.filter((c) => c.group === group.id)
            if (inGroup.length === 0) return null
            return (
              <section
                key={group.id}
                aria-labelledby={`guide-${group.id}`}
                className={styles.group}
              >
                <h2 id={`guide-${group.id}`} className={styles.sectionTitle}>
                  {group.title}
                </h2>
                <div className={styles.cards}>
                  {inGroup.map((c) => (
                    <div key={c.slug}>{c.card}</div>
                  ))}
                </div>
              </section>
            )
          })}
        </>
      )}
    </>
  )
}
