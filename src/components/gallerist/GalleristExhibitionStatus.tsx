'use client'

import Image from 'next/image'
import { useState } from 'react'
import { Check, Circle, Cube, Eye, PencilSimple } from '@phosphor-icons/react'

import { AdminBreadcrumb } from '@/components/admin/ui/AdminBreadcrumb'
import { Callout } from '@/components/admin/ui/Callout'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { Panel } from '@/components/admin/ui/Panel'
import { ProgressSteps } from '@/components/admin/ui/ProgressSteps'
import { StageChip } from '@/components/admin/ui/StageChip'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { Button } from '@/components/ui/Button'
import { isSafeImageSrc } from '@/lib/imageSafety'
import type { GalleristExhibitionDetail } from '@/lib/gallerists/overview'
import { bakeIsChecked, bakeStatusLine } from '@/lib/gallerists/production'
import { galleristStageLine, isSentBack, shortDay, stageTrail } from '@/lib/gallerists/stageLine'
import { isLockedStage } from '@/lib/gallerists/stages'

import { exhibitionLinks, openAs } from './openAs'
import { GALLERIST_EXHIBITIONS } from './shell/galleristNav'
import { StageMoveModal } from './StageMoveModal'
import { StageNote } from './StageNote'

import homeStyles from '@/components/dashboard/Home.module.scss'
import styles from './GalleristExhibitionStatus.module.scss'

const firstName = (full: string) => full.split(' ')[0] || full

/**
 * One of their exhibitions (owner, 2026-12-04): while a draft, what Mark ready to publish needs
 * (the page's texts, artworks in the room, the light baked and checked) and the button; marked
 * ready, locked, with Back to draft. Changes are made in the studio as the artist.
 */
export function GalleristExhibitionStatus({
  detail,
  openMarkReady,
}: {
  detail: GalleristExhibitionDetail
  /** Arrived from the list's "Mark ready to publish…": the dialog opens at once. */
  openMarkReady: boolean
}) {
  const locked = isLockedStage(detail.stage)
  const live = detail.display === 'published'
  const nothingNew = live && !detail.hasPendingChanges
  const lightChecked = bakeIsChecked(detail.production.bake)
  const canMarkReady = !locked && lightChecked && !nothingNew
  const [dialog, setDialog] = useState<'mark-ready' | 'back-to-draft' | null>(
    openMarkReady && canMarkReady ? 'mark-ready' : null,
  )
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const links = exhibitionLinks(detail, detail.artist.handler)
  const artistName = detail.artist.isSelf
    ? 'you'
    : `${detail.artist.name} ${detail.artist.lastName}`.trim()
  const image =
    detail.featuredImageUrl && isSafeImageSrc(detail.featuredImageUrl)
      ? detail.featuredImageUrl
      : null

  const open = async (href: string) => {
    setOpening(true)
    const ok = await openAs(detail.artist.isSelf ? null : detail.artist.id, href)
    if (!ok) {
      setOpening(false)
      setError('Couldn’t open the studio. Refresh the page and try again.')
    }
  }

  const { objects, bake } = detail.production
  const checks = [
    {
      ok: Boolean(detail.featuredImageUrl && detail.shortDescription?.trim()),
      text: 'Featured image and short description',
    },
    {
      ok: detail.placedCount > 0,
      text:
        detail.placedCount === 1
          ? '1 artwork placed in the 3D room'
          : `${detail.placedCount} artworks placed in the 3D room`,
    },
    ...(bake ? [{ ok: lightChecked, text: `Light: ${bakeStatusLine(bake)}` }] : []),
    ...(objects.waiting.length > 0
      ? [
          {
            ok: false,
            text: `3D objects: ${objects.waiting.length} ${objects.waiting.length === 1 ? 'scan waits' : 'scans wait'} for The Art Room to optimize ${objects.waiting.length === 1 ? 'it' : 'them'}`,
          },
        ]
      : []),
  ]
  const sentBack = isSentBack(detail) ? detail.lastEvent : null
  // The earlier notes of the rounds. The latest send-back is already in the Ready card above.
  const notes = detail.events.filter(
    (e) => e.note && !(sentBack && e.at === sentBack.at && e.kind === sentBack.kind),
  )
  const readyWord = live ? 'Ready to re-publish' : 'Ready to publish'
  const markLabel = live ? 'Mark ready to re-publish' : 'Mark ready to publish'

  return (
    <div className={homeStyles.page}>
      <AdminBreadcrumb
        items={[{ label: 'Exhibitions', href: GALLERIST_EXHIBITIONS }, { label: detail.mainTitle }]}
      />
      <header className={styles.header}>
        <div className={styles.titles}>
          <h1 className={styles.title}>{detail.mainTitle}</h1>
          <span className={styles.meta}>
            <span>{detail.artist.isSelf ? 'You' : artistName}</span>
            <StageChip stage={detail.display} />
            <span className={styles.line}>{galleristStageLine(detail)}</span>
            {detail.display === 'published' && detail.hasPendingChanges && (
              <StatusPill label="Pending changes" tone="amber" shape="tag" />
            )}
          </span>
        </div>
        <div className={styles.actions}>
          <Button
            variant="bare"
            font="dashboard"
            className={homeStyles.edit3d}
            disabled={opening}
            onClick={() => void open(links.bakedRoom)}
          >
            <Eye size={16} weight="light" aria-hidden />
            View baked room
          </Button>
          {!locked && (
            <Button
              variant="bare"
              font="dashboard"
              className={homeStyles.edit3d}
              disabled={opening}
              onClick={() => void open(links.edit3d)}
            >
              <Cube size={16} weight="light" aria-hidden />
              Edit 3D space
            </Button>
          )}
        </div>
      </header>

      {error && (
        <FeedbackBar tone="error" onDismiss={() => setError('')}>
          {error}
        </FeedbackBar>
      )}

      {locked ? (
        <>
          <Callout
            tone="info"
            title={`Marked ${readyWord.toLowerCase()}.`}
            action={
              <Button
                variant="bare"
                font="dashboard"
                className={homeStyles.edit3d}
                onClick={() => setDialog('back-to-draft')}
              >
                Back to draft
              </Button>
            }
          >
            The Art Room publishes it, or sends it back with a note. It’s locked until then: to
            change something, move it back to draft.
          </Callout>
          <Panel title="Status">
            <ProgressSteps label="Where this exhibition is" steps={stageTrail(detail)} />
          </Panel>
        </>
      ) : (
        <Panel
          title="Getting it ready"
          subtitle="Bake the room and check it, then hand it to The Art Room to publish."
        >
          <div className={styles.review}>
            {sentBack?.note && (
              <StageNote
                title={`Note from ${firstName(sentBack.byName)}`}
                when={shortDay(sentBack.at)}
                byName={sentBack.byName}
                byRole={sentBack.byRole}
                note={sentBack.note}
              />
            )}
            <p className={styles.para}>
              {live
                ? 'Live on the site. Your changes stay with you until The Art Room publishes them: mark them ready to re-publish when they’re done.'
                : `Draft: only ${detail.artist.isSelf ? 'you' : `you, ${firstName(artistName)}`} and The Art Room can see it. When it looks right, mark it ready to publish: The Art Room publishes it.`}
            </p>
            <ul className={styles.checks}>
              {checks.map((check) => (
                <li key={check.text} className={styles.check}>
                  {check.ok ? (
                    <Check size={16} weight="bold" aria-hidden className={styles.ok} />
                  ) : (
                    <Circle size={16} weight="light" aria-hidden className={styles.todo} />
                  )}
                  <span>
                    {check.text}
                    <span className="sr-only">{check.ok ? ', done' : ', not yet'}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className={styles.reviewActions}>
              <Button
                variant="bare"
                font="dashboard"
                className={homeStyles.add}
                disabled={!canMarkReady}
                onClick={() => setDialog('mark-ready')}
              >
                {markLabel}
              </Button>
            </div>
            {!canMarkReady && (
              <p className={styles.para}>
                {nothingNew
                  ? 'No changes since it was published.'
                  : 'Bake the room in Edit 3D space, then open the baked room to check it.'}
              </p>
            )}
          </div>
        </Panel>
      )}

      {notes.length > 0 && (
        <Panel title="Notes">
          <ul className={styles.notes}>
            {notes.map((event) => (
              <li key={`${event.at}-${event.kind}`}>
                <StageNote
                  title={
                    event.kind === 'mark-ready' || event.kind === 'submit'
                      ? event.byRole === 'admin'
                        ? `Message from ${firstName(event.byName)}`
                        : 'Your message'
                      : `Note from ${firstName(event.byName)}`
                  }
                  when={shortDay(event.at)}
                  byName={event.byName}
                  byRole={event.byRole}
                  note={event.note as string}
                />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel
        title="Name and address"
        action={
          locked ? (
            <StatusPill label="Locked" tone="gray" shape="tag" />
          ) : (
            <Button
              variant="bare"
              font="dashboard"
              className={homeStyles.edit3d}
              disabled={opening}
              onClick={() => void open(links.settings)}
            >
              <PencilSimple size={16} weight="light" aria-hidden />
              Exhibition settings
            </Button>
          )
        }
      >
        <dl className={styles.summary}>
          <div>
            <dt>Exhibition name</dt>
            <dd>{detail.mainTitle}</dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd className={styles.address}>{links.page}</dd>
          </div>
          <div>
            <dt>Featured image</dt>
            <dd>
              {image ? (
                <span className={styles.featured}>
                  <Image
                    src={image}
                    alt=""
                    fill
                    sizes="160px"
                    unoptimized
                    className={styles.fill}
                  />
                </span>
              ) : (
                <span className={styles.missing}>None yet</span>
              )}
            </dd>
          </div>
          <div>
            <dt>Short description</dt>
            <dd>
              {detail.shortDescription?.trim() || <span className={styles.missing}>None yet</span>}
            </dd>
          </div>
        </dl>
      </Panel>

      {dialog === 'mark-ready' && (
        <StageMoveModal
          exhibitionId={detail.id}
          move="mark-ready"
          title={`${markLabel}: ${detail.mainTitle}?`}
          confirmLabel={markLabel}
          message={
            <p className={styles.para}>
              The Art Room publishes it as it is now, with this bake, or sends it back with a note.{' '}
              <strong>
                Until then it’s locked for{' '}
                {detail.artist.isSelf ? 'you' : `you and ${firstName(artistName)}`}
              </strong>
              : move it back to draft if you need to change something.
            </p>
          }
          noteLabel="Message for The Art Room (optional)"
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'back-to-draft' && (
        <StageMoveModal
          exhibitionId={detail.id}
          move="back-to-draft"
          title="Move it back to draft?"
          message={
            <p className={styles.para}>
              It leaves The Art Room’s list to publish and you can edit it again. Mark it ready
              again when it’s done.
            </p>
          }
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}
