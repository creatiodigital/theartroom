'use client'

import { useId } from 'react'
import Image from 'next/image'
import type { DragEndEvent } from '@dnd-kit/core'
import { arrayMove } from '@dnd-kit/sortable'
import { Star, Warning, X } from '@phosphor-icons/react'

import { SortableList } from '@/components/admin/ui/SortableList'
import { Button } from '@/components/ui/Button'

import styles from './Exhibitions.module.scss'

export type FeaturedRow = {
  id: string
  title: string
  /** "Beatriz Salvatierra · Vienna". */
  line: string
  imageUrl: string | null
}

/** Past this many, the home page's six places leave the shuffled ones no room (EO2). */
const PLENTY = 4

/**
 * Admin · Exhibitions › Featured on the site (docs/exhibition-order EO2,
 * designs/admin-exhibitions-featured.dc.html): the exhibitions the site shows first, in this
 * order. Each change saves at once; the page keeps the list and sends it.
 */
export function FeaturedExhibitions({
  rows,
  onReorder,
  onRemove,
}: {
  rows: FeaturedRow[]
  onReorder: (ids: string[]) => void
  onRemove: (id: string) => void
}) {
  const titleId = useId()

  const drop = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const ids = rows.map((row) => row.id)
    onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
  }

  return (
    <section aria-labelledby={titleId} className={styles.featured}>
      <div className={styles.featuredHead}>
        <span aria-hidden className={styles.featuredIcon}>
          <Star size={18} weight="fill" />
        </span>
        <div>
          <h2 id={titleId} className={styles.featuredTitle}>
            Featured on the site
          </h2>
          <p className={styles.featuredLine}>
            Shown first, in this order, on the home page and the Exhibitions page. The others take
            turns, shuffled once a day.
          </p>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className={styles.featuredNone}>
          Nothing featured. Exhibitions are shuffled once a day.
        </p>
      ) : (
        <SortableList
          onDragEnd={drop}
          rows={rows.map(({ id, title, line, imageUrl }) => ({
            id,
            title,
            sub: line,
            marker: 'data-featured-row',
            className: styles.featuredRow,
            thumb: imageUrl ? (
              <Image src={imageUrl} alt="" width={72} height={48} className={styles.cover} />
            ) : (
              <span className={styles.cover} />
            ),
            actions: (
              <Button
                variant="bare"
                font="dashboard"
                className={styles.unfeature}
                aria-label={`Stop featuring ${title}`}
                onClick={() => onRemove(id)}
              >
                <X size={16} weight="light" aria-hidden />
              </Button>
            ),
          }))}
        />
      )}

      {rows.length > PLENTY && (
        <p className={styles.featuredMany}>
          <Warning size={16} weight="fill" aria-hidden />
          More than {PLENTY} featured: on the home page the shuffled ones barely show.
        </p>
      )}
      <p className={styles.featuredHint}>
        {rows.length > 1 && 'Drag to reorder, or use the arrow keys. '}Add one from its ⋮ menu
        below.
      </p>
    </section>
  )
}
