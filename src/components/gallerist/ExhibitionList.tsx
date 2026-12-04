'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { PencilSimple, Plus } from '@phosphor-icons/react'

import { EmptyState } from '@/components/admin/ui/EmptyState'
import { RowMenu } from '@/components/admin/ui/RowMenu'
import { StageChip } from '@/components/admin/ui/StageChip'
import { EditingBadge, useEditingBadges } from '@/components/gallerist/locks'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { Button } from '@/components/ui/Button'
import { isSafeImageSrc } from '@/lib/imageSafety'
import type { GalleristExhibitionRow } from '@/lib/gallerists/overview'
import { galleristStageLine, isSentBack, shortDay } from '@/lib/gallerists/stageLine'
import { isLockedStage } from '@/lib/gallerists/stages'

import { exhibitionLinks, openAs } from './openAs'
import { StageNote } from './StageNote'
import { GALLERIST_EXHIBITIONS } from './shell/galleristNav'

import homeStyles from '@/components/dashboard/Home.module.scss'
import styles from './Gallerist.module.scss'

const exhibitionsCount = (n: number) => (n === 1 ? '1 exhibition' : `${n} exhibitions`)

/**
 * Their artists' exhibitions (gallerist-home.dc.html, exhibitions-gallerist.dc.html), newest
 * change first, each with its stage. Every action opens the studio or the 3D room as the
 * exhibition's artist: Exhibition settings, Edit 3D space, View baked room, Mark ready to publish
 * (owner, 2026-12-04). No publish, no preview link, no delete: those are the admin's. Marked
 * ready, there is only View (its page has Back to draft).
 */
export function ExhibitionList({
  exhibitions,
  title = 'Exhibitions',
  onNew,
  onError,
  emptyText,
  toolbar,
}: {
  exhibitions: GalleristExhibitionRow[]
  /** Above the rows (the Exhibitions page's tabs). */
  toolbar?: ReactNode
  title?: string
  /** "New exhibition", or none (no artist to make one for). */
  onNew?: () => void
  onError: (message: string) => void
  emptyText: string
}) {
  const [opening, setOpening] = useState<string | null>(null)
  const needsChanges = exhibitions.filter(isSentBack).length
  // docs/gallerists G3: "Eduardo is editing" on an exhibition someone else has open.
  const editing = useEditingBadges(
    'exhibition',
    exhibitions.map((e) => e.id),
  )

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
            <span className={homeStyles.count}>
              {exhibitionsCount(exhibitions.length)}
              {needsChanges > 0 &&
                ` · ${needsChanges} ${needsChanges === 1 ? 'needs' : 'need'} your changes`}
            </span>
          )}
        </div>
        {onNew && (
          <Button variant="bare" font="dashboard" className={homeStyles.add} onClick={onNew}>
            <Plus size={16} weight="light" aria-hidden />
            New exhibition
          </Button>
        )}
      </div>

      {toolbar && <div className={homeStyles.panelBody}>{toolbar}</div>}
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
            const statusHref = `${GALLERIST_EXHIBITIONS}/${row.id}`
            const locked = isLockedStage(row.stage)
            const sentBack = isSentBack(row)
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
                  <Link href={statusHref} prefetch={false} className={homeStyles.name}>
                    {row.mainTitle}
                  </Link>
                  <span className={styles.artistLine}>{artistName}</span>
                  <span className={homeStyles.meta}>
                    <StageChip stage={row.display} />
                    <span className={styles.stageLine}>{galleristStageLine(row)}</span>
                    {row.display === 'published' && row.hasPendingChanges && (
                      <StatusPill label="Pending changes" tone="amber" shape="tag" />
                    )}
                    <EditingBadge holder={editing[row.id]} />
                  </span>
                </div>
                <div className={homeStyles.actions}>
                  {locked ? (
                    <Link href={statusHref} prefetch={false} className={homeStyles.edit3d}>
                      View
                    </Link>
                  ) : (
                    <>
                      <Button
                        variant="bare"
                        font="dashboard"
                        className={homeStyles.edit3d}
                        disabled={opening !== null}
                        onClick={() => void open(row, links.settings)}
                      >
                        <PencilSimple size={16} weight="light" aria-hidden />
                        {opening === row.id ? 'Opening…' : 'Edit'}
                      </Button>
                      <RowMenu
                        label={`Actions for ${row.mainTitle}`}
                        width={240}
                        disabled={opening !== null}
                        groups={[
                          {
                            label: 'Exhibition',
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
                                id: 'baked-room',
                                label: 'View baked room',
                                hint: 'Bake it in Edit 3D space first',
                                onSelect: () => void open(row, links.bakedRoom),
                              },
                            ],
                          },
                          {
                            items: [
                              {
                                id: 'mark-ready',
                                label:
                                  row.display === 'published'
                                    ? 'Mark ready to re-publish…'
                                    : 'Mark ready to publish…',
                                disabled: row.display === 'published' && !row.hasPendingChanges,
                                hint:
                                  row.display === 'published' && !row.hasPendingChanges
                                    ? 'No changes since it was published'
                                    : undefined,
                                onSelect: () => window.location.assign(`${statusHref}?ready=1`),
                              },
                            ],
                          },
                        ]}
                      />
                    </>
                  )}
                </div>
                {sentBack && row.lastEvent?.note && (
                  <div className={styles.rowNote}>
                    <StageNote
                      title={`Note from ${row.lastEvent.byName.split(' ')[0]}`}
                      when={shortDay(row.lastEvent.at)}
                      byName={row.lastEvent.byName}
                      byRole={row.lastEvent.byRole}
                      note={row.lastEvent.note}
                    />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
