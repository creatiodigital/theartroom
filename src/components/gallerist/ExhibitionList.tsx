'use client'

import Image from 'next/image'
import { useState } from 'react'
import { Cube, Plus } from '@phosphor-icons/react'

import { EmptyState } from '@/components/admin/ui/EmptyState'
import { PublishState } from '@/components/admin/ui/PublishState'
import { RowMenu } from '@/components/admin/ui/RowMenu'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { Button } from '@/components/ui/Button'
import { isSafeImageSrc } from '@/lib/imageSafety'
import type { GalleristExhibitionRow } from '@/lib/gallerists/overview'

import { exhibitionLinks, openAs } from './openAs'

import homeStyles from '@/components/dashboard/Home.module.scss'
import styles from './Gallerist.module.scss'

const exhibitionsCount = (n: number) => (n === 1 ? '1 exhibition' : `${n} exhibitions`)

/**
 * Her artists' exhibitions (gallerist-home.dc.html, exhibitions-gallerist.dc.html), newest
 * change first. Every action opens the studio or the 3D room as the exhibition's artist: her
 * menu is exactly Exhibition settings, Edit 3D space, Preview 3D room (decision 3). No publish,
 * no preview link, no delete: those are the admin's.
 */
export function ExhibitionList({
  exhibitions,
  title = 'Exhibitions',
  onNew,
  onError,
  emptyText,
}: {
  exhibitions: GalleristExhibitionRow[]
  title?: string
  /** "New exhibition", or none (no artist to make one for). */
  onNew?: () => void
  onError: (message: string) => void
  emptyText: string
}) {
  const [opening, setOpening] = useState<string | null>(null)

  const open = async (row: GalleristExhibitionRow, href: string) => {
    setOpening(row.id)
    const ok = await openAs(row.artist.isSelf ? null : row.artist.id, href)
    if (!ok) {
      setOpening(null)
      onError(`Couldn’t open ${row.mainTitle}. Refresh the page and try again.`)
    }
  }

  return (
    <section aria-labelledby="gallerist-exhibitions" className={homeStyles.panel}>
      <div className={homeStyles.panelHead}>
        <div className={homeStyles.panelTitles}>
          <h2 id="gallerist-exhibitions" className={homeStyles.panelTitle}>
            {title}
          </h2>
          {exhibitions.length > 0 && (
            <span className={homeStyles.count}>{exhibitionsCount(exhibitions.length)}</span>
          )}
        </div>
        {onNew && (
          <Button variant="bare" font="dashboard" className={homeStyles.add} onClick={onNew}>
            <Plus size={16} weight="light" aria-hidden />
            New exhibition
          </Button>
        )}
      </div>

      {exhibitions.length === 0 ? (
        <EmptyState title="No exhibitions yet." text={emptyText} />
      ) : (
        <ul className={homeStyles.rows}>
          {exhibitions.map((row) => {
            const links = exhibitionLinks(row, row.artist.handler)
            const image =
              row.featuredImageUrl && isSafeImageSrc(row.featuredImageUrl)
                ? row.featuredImageUrl
                : null
            const artistName = row.artist.isSelf
              ? 'You'
              : `${row.artist.name} ${row.artist.lastName}`.trim()
            return (
              <li key={row.id} className={homeStyles.row}>
                <span className={homeStyles.image}>
                  {image && (
                    <Image
                      src={image}
                      alt=""
                      fill
                      sizes="96px"
                      unoptimized
                      className={homeStyles.imageFill}
                    />
                  )}
                </span>
                <div className={homeStyles.text}>
                  <span className={homeStyles.name}>{row.mainTitle}</span>
                  <span className={styles.artistLine}>{artistName}</span>
                  <span className={homeStyles.meta}>
                    <PublishState published={row.published} />
                    {row.published && row.hasPendingChanges && (
                      <StatusPill label="Pending changes" tone="amber" shape="tag" />
                    )}
                  </span>
                </div>
                <div className={homeStyles.actions}>
                  <Button
                    variant="bare"
                    font="dashboard"
                    className={homeStyles.edit3d}
                    disabled={opening !== null}
                    onClick={() => void open(row, links.edit3d)}
                  >
                    <Cube size={16} weight="light" aria-hidden />
                    {opening === row.id ? 'Opening…' : 'Edit 3D space'}
                  </Button>
                  <RowMenu
                    label={`Actions for ${row.mainTitle}`}
                    width={230}
                    disabled={opening !== null}
                    groups={[
                      {
                        items: [
                          {
                            id: 'settings',
                            label: 'Exhibition settings',
                            onSelect: () => void open(row, links.settings),
                          },
                          {
                            id: 'edit-3d',
                            label: 'Edit 3D space',
                            onSelect: () => void open(row, links.edit3d),
                          },
                          {
                            id: 'preview',
                            label: 'Preview 3D room',
                            hint: 'Only you, the artist and The Art Room, signed in',
                            onSelect: () => void open(row, links.preview),
                          },
                        ],
                      },
                    ]}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
