'use client'

import Image from 'next/image'
import { useState } from 'react'
import { Check, Circle, Cube, Eye, PencilSimple } from '@phosphor-icons/react'
import c from 'classnames'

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
import type { ProductionFacts } from '@/lib/gallerists/review'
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
 * In production, the admin's finishing as status only (docs/gallerists G4, production-gallerist):
 * the 3D objects, the light, the final check. Nothing for her to do.
 */
function productionChecks({ objects, bake }: ProductionFacts): { ok: boolean; text: string }[] {
  const checks: { ok: boolean; text: string }[] = []
  if (objects.total > 0) {
    const done = objects.ready === objects.total
    checks.push({
      ok: done,
      text: done
        ? '3D objects optimized'
        : objects.waiting.length > 0
          ? `3D objects: ${objects.waiting.length} ${objects.waiting.length === 1 ? 'scan' : 'scans'} being optimized`
          : `3D objects: ${objects.ready} of ${objects.total} in the 3D room`,
    })
  }
  if (bake) {
    const done = bake.baked && bake.reviewed
    checks.push({ ok: done, text: done ? 'Light baked' : 'Light baking: in progress' })
  }
  checks.push({ ok: false, text: 'Final check' })
  return checks
}

/** What the locked stages tell her (review-submitted, production-gallerist, exhibition-status-phone). */
function lockedText(detail: GalleristExhibitionDetail) {
  const sent = [...detail.events].reverse().find((e) => e.kind === 'submit')
  switch (detail.stage) {
    case 'submitted':
      return {
        title: 'Submitted, waiting for review.',
        text: `${sent ? `Sent on ${shortDay(sent.at)}. ` : ''}It’s read-only until The Art Room approves it or sends it back to you.`,
      }
    case 'in_production':
      return {
        title: 'Waiting for production.',
        text: 'The Art Room is optimizing the 3D scans and baking the light. Nothing to do on your side; you’ll see it here when it’s ready.',
      }
    default:
      return {
        title: 'Ready.',
        text: 'The Art Room will publish it soon.',
      }
  }
}

/**
 * One of her exhibitions (docs/gallerists G2): review-submit.dc.html while a draft (the checks
 * and Submit for review), review-submitted / production-gallerist.dc.html once it's with the
 * admin (read-only: the trail and the notes). Changes are made in the studio as the artist.
 */
export function GalleristExhibitionStatus({
  detail,
  openSubmit,
}: {
  detail: GalleristExhibitionDetail
  /** Arrived from the list's "Submit for review…": the dialog opens at once. */
  openSubmit: boolean
}) {
  const [submitting, setSubmitting] = useState(openSubmit && !isLockedStage(detail.stage))
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const links = exhibitionLinks(detail, detail.artist.handler)
  const locked = isLockedStage(detail.stage)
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
  ]
  const sentBack = isSentBack(detail) ? detail.lastEvent : null
  // The earlier notes of the rounds. The latest send-back is already in the Review card above.
  const notes = detail.events.filter(
    (e) => e.note && !(sentBack && e.at === sentBack.at && e.kind === sentBack.kind),
  )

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
            onClick={() => void open(links.preview)}
          >
            <Eye size={16} weight="light" aria-hidden />
            View 3D room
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
          <Callout tone="info" title={lockedText(detail).title}>
            {lockedText(detail).text}
          </Callout>
          <Panel title="Status">
            <ProgressSteps label="Where this exhibition is" steps={stageTrail(detail)} />
            {detail.stage === 'in_production' && (
              <ul aria-label="Production" className={c(styles.checks, styles.production)}>
                {productionChecks(detail.production).map((check) => (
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
            )}
          </Panel>
        </>
      ) : (
        <Panel title="Review" subtitle="When everything’s in place, send it to The Art Room.">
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
              {detail.display === 'published'
                ? 'Live on the site. Your changes stay with you until The Art Room publishes them: submit them for review when they’re ready.'
                : `Draft: only ${detail.artist.isSelf ? 'you' : `you, ${firstName(artistName)}`} and The Art Room can see it. The Art Room reviews it, finishes the 3D room and publishes it.`}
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
                onClick={() => setSubmitting(true)}
              >
                Submit for review
              </Button>
            </div>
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
                    event.kind === 'submit'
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

      {submitting && (
        <StageMoveModal
          exhibitionId={detail.id}
          move="submit"
          title={`Submit ${detail.mainTitle} for review?`}
          message={
            <p className={styles.para}>
              The Art Room will check it and prepare the 3D room.{' '}
              <strong>After you submit, you can’t edit it</strong>: artworks, texts and layout are
              locked until it’s approved or sent back with a note.
            </p>
          }
          noteLabel="Message for The Art Room (optional)"
          onClose={() => setSubmitting(false)}
        />
      )}
    </div>
  )
}
