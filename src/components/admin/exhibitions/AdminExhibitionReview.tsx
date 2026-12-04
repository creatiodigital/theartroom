'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Check, Circle, Cube, Eye, UserSwitch } from '@phosphor-icons/react'

import { AdminBreadcrumb } from '@/components/admin/ui/AdminBreadcrumb'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { Callout } from '@/components/admin/ui/Callout'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { Panel } from '@/components/admin/ui/Panel'
import { ProgressSteps } from '@/components/admin/ui/ProgressSteps'
import { StageChip } from '@/components/admin/ui/StageChip'
import { StageMoveModal, postStageMove } from '@/components/gallerist/StageMoveModal'
import { StageNote } from '@/components/gallerist/StageNote'
import { Button } from '@/components/ui/Button'
import { BAKE_GATE_MESSAGES, isBakeGateError } from '@/lib/bake/publishGate'
import { adminStageLine, shortDay, stageTrail } from '@/lib/gallerists/stageLine'
import type { ExhibitionReview } from '@/lib/gallerists/review'
import { megabytes } from '@/lib/objects/rawScan'

import styles from './AdminExhibitionReview.module.scss'

const KIND_WORDS: Record<string, [string, string]> = {
  image: ['image', 'images'],
  text: ['text', 'texts'],
  sound: ['sound', 'sounds'],
  video: ['video', 'videos'],
  object: ['3D object', '3D objects'],
  shape: ['shape', 'shapes'],
}

const kindsText = (kinds: Record<string, number>) =>
  Object.entries(kinds)
    .map(([kind, n]) => {
      const [one, many] = KIND_WORDS[kind] ?? [kind, `${kind}s`]
      return `${n} ${n === 1 ? one : many}`
    })
    .join(', ')

const firstName = (full: string) => full.split(' ')[0] || full

type Dialog = 'approve' | 'send-back' | null

/**
 * Admin · one exhibition's review and production (docs/gallerists G2; review-admin and
 * production-admin.dc.html). Submitted: Approve for production or Send back to draft (a note).
 * In production: the checklist, Mark ready, Publish. Ready: Publish or Back to production. Only
 * admins publish (decision 3); publishing ends the round at draft.
 */
export function AdminExhibitionReview({ review }: { review: ExhibitionReview }) {
  const [dialog, setDialog] = useState<Dialog>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const artist = `${review.artist.name} ${review.artist.lastName}`.trim()
  const gallerist = review.gallerist
    ? `${review.gallerist.name} ${review.gallerist.lastName}`.trim()
    : null
  const editorHref = `/exhibitions/${review.artist.handler}/${review.url}/edit`
  const previewHref = `/exhibitions/${review.artist.handler}/${review.url}/visit`
  const submitted = [...review.events].reverse().find((e) => e.kind === 'submit')
  const approved = [...review.events].reverse().find((e) => e.kind === 'approve')
  // While it waits for review, its message is in the Review card: the earlier notes only.
  const inReviewCard = review.stage === 'submitted' ? submitted : undefined
  const notes = review.events.filter((e) => e.note && e !== inReviewCard)

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true)
    setError('')
    const problem = await action()
    if (problem) {
      setBusy(false)
      setError(problem)
      return
    }
    window.location.reload()
  }

  const move = (to: 'ready' | 'back-to-production') => run(() => postStageMove(review.id, to, ''))

  // The same request as the Exhibitions list's Publish / Update exhibition.
  const publish = () =>
    run(async () => {
      const body = review.published ? { hasPendingChanges: false } : { published: true }
      const res = await fetch(`/api/exhibitions/${review.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (res.ok) return null
      const data: unknown = await res.json().catch(() => null)
      const code = data && typeof data === 'object' && 'error' in data ? data.error : undefined
      if (isBakeGateError(code)) return BAKE_GATE_MESSAGES[code]
      return typeof code === 'string' ? code : 'Couldn’t publish. Please try again.'
    })

  const impersonateGallerist = () =>
    run(async () => {
      if (!review.gallerist) return null
      const res = await fetch('/api/admin/impersonation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: review.gallerist.id }),
      })
      if (!res.ok) return 'Couldn’t start viewing as the gallerist.'
      window.location.assign('/gallerist')
      return null
    })

  const publishLabel = review.published ? 'Publish the changes' : 'Publish exhibition'
  const publishDisabled = !review.published && !review.artist.published
  const checklist = [
    {
      done: true,
      title: 'Approved for production',
      text: approved ? `By ${firstName(approved.byName)} · ${shortDay(approved.at)}` : '',
    },
    {
      done: review.objects.total === review.objects.ready,
      title: 'Optimize 3D objects',
      text:
        review.objects.total === 0
          ? 'No 3D objects'
          : [
              `${review.objects.ready} of ${review.objects.total} in the 3D room`,
              review.objects.waiting.length > 0 &&
                `${review.objects.waiting.length} raw ${review.objects.waiting.length === 1 ? 'scan' : 'scans'} to optimize`,
            ]
              .filter(Boolean)
              .join(' · '),
    },
    {
      done: review.bake ? review.bake.baked && review.bake.reviewed : true,
      title: 'Bake lights',
      text: !review.bake
        ? 'This space isn’t baked'
        : !review.bake.baked
          ? 'Not baked yet'
          : review.bake.reviewed
            ? 'Baked and reviewed'
            : 'Baked, not reviewed yet',
    },
    { done: false, title: 'Final check', text: 'Walk the room, check labels and sound levels' },
  ]

  return (
    <div className={styles.page}>
      <AdminBreadcrumb
        items={[{ label: 'Exhibitions', href: '/admin/exhibitions' }, { label: review.mainTitle }]}
      />
      <AdminPageHeader
        title={review.mainTitle}
        description={
          <span className={styles.who}>
            {artist}
            {gallerist ? ` · managed by ${gallerist}` : ''}
          </span>
        }
        actions={
          <div className={styles.headerActions}>
            <Button variant="secondary" font="dashboard" href={editorHref} label="Open 3D editor" />
            {review.gallerist && (
              <Button
                variant="secondary"
                font="dashboard"
                disabled={busy}
                iconLeft={<UserSwitch size={16} weight="light" aria-hidden />}
                label={`Impersonate ${firstName(gallerist ?? '')}`}
                onClick={() => void impersonateGallerist()}
              />
            )}
          </div>
        }
      />

      <div className={styles.stageRow}>
        <StageChip stage={review.display} />
        <span className={styles.stageLine}>{adminStageLine(review)}</span>
      </div>

      {error && (
        <FeedbackBar tone="error" onDismiss={() => setError('')}>
          {error}
        </FeedbackBar>
      )}

      {review.stage === 'submitted' && (
        <Panel
          title="Review"
          subtitle="Approve it to start production, or send it back with a note."
        >
          <div className={styles.body}>
            {submitted && (
              <p className={styles.para}>
                Submitted by {submitted.byName} · {shortDay(submitted.at)}
              </p>
            )}
            {submitted?.note && (
              <StageNote
                title={`Message from ${firstName(submitted.byName)}`}
                when={shortDay(submitted.at)}
                byName={submitted.byName}
                byRole={submitted.byRole}
                note={submitted.note}
              />
            )}
            <dl className={styles.facts}>
              <div>
                <dt>
                  {review.artworkCount === 1 ? '1 artwork' : `${review.artworkCount} artworks`}
                </dt>
                <dd>{kindsText(review.kinds) || 'None on the page yet'}</dd>
              </div>
              <div>
                <dt>In the 3D room</dt>
                <dd>{review.placedCount} placed</dd>
              </div>
              <div>
                <dt>Texts</dt>
                <dd>
                  {review.hasIntro ? 'Intro' : 'No intro'}
                  {review.sectionCount > 0 &&
                    ` and ${review.sectionCount} section${review.sectionCount === 1 ? '' : 's'}`}
                </dd>
              </div>
              <div>
                <dt>Lighting</dt>
                <dd>{checklist[2].text}</dd>
              </div>
            </dl>
            <div className={styles.actions}>
              <Button
                variant="primary"
                font="dashboard"
                disabled={busy}
                label="Approve for production"
                onClick={() => setDialog('approve')}
              />
              <Button
                variant="secondary"
                font="dashboard"
                disabled={busy}
                label="Send back to draft"
                onClick={() => setDialog('send-back')}
              />
            </div>
            <p className={styles.hint}>
              {gallerist ? firstName(gallerist) : firstName(artist)} can’t edit while it’s in
              review.
            </p>
          </div>
        </Panel>
      )}

      {review.stage === 'in_production' && (
        <Panel
          title="Production"
          subtitle={`${checklist.filter((c) => c.done).length} of ${checklist.length} done`}
        >
          <div className={styles.body}>
            <ol className={styles.checklist}>
              {checklist.map((item) => (
                <li key={item.title} className={styles.checkItem}>
                  {item.done ? (
                    <Check size={16} weight="bold" aria-hidden className={styles.ok} />
                  ) : (
                    <Circle size={16} weight="light" aria-hidden className={styles.todo} />
                  )}
                  <span className={styles.checkText}>
                    <strong>{item.title}</strong>
                    {item.text && <span>{item.text}</span>}
                    {item.title === 'Optimize 3D objects' &&
                      review.objects.waiting.map((object) => (
                        <Link
                          key={object.id}
                          href={`/dashboard/artworks/${object.id}/edit`}
                          className={styles.waitingObject}
                        >
                          {object.title}
                          {object.fileName &&
                            ` · ${object.fileName}${object.sizeBytes ? `, ${megabytes(object.sizeBytes)}` : ''}`}
                        </Link>
                      ))}
                  </span>
                  {item.title === 'Bake lights' && review.bake && (
                    <Button
                      variant="secondary"
                      font="dashboard"
                      href={editorHref}
                      iconLeft={<Cube size={16} weight="light" aria-hidden />}
                      label="Open 3D editor"
                    />
                  )}
                  {item.title === 'Final check' && (
                    <Button
                      variant="secondary"
                      font="dashboard"
                      href={previewHref}
                      iconLeft={<Eye size={16} weight="light" aria-hidden />}
                      label="Preview room"
                    />
                  )}
                </li>
              ))}
            </ol>
            <div className={styles.actions}>
              <Button
                variant="secondary"
                font="dashboard"
                disabled={busy}
                label="Mark ready"
                onClick={() => void move('ready')}
              />
              <Button
                variant="primary"
                font="dashboard"
                disabled={busy || publishDisabled}
                label={publishLabel}
                onClick={() => void publish()}
              />
              <Button
                variant="secondary"
                font="dashboard"
                disabled={busy}
                label="Send back to draft"
                onClick={() => setDialog('send-back')}
              />
            </div>
            <p className={styles.hint}>
              Only admins can publish. {gallerist ? firstName(gallerist) : firstName(artist)} sees
              “Waiting for production”.
            </p>
          </div>
        </Panel>
      )}

      {review.stage === 'ready' && (
        <Panel title="Ready" subtitle="All steps done.">
          <div className={styles.body}>
            <p className={styles.para}>
              {gallerist ? firstName(gallerist) : firstName(artist)} sees “Ready. The Art Room will
              publish it soon”.
            </p>
            <div className={styles.actions}>
              <Button
                variant="primary"
                font="dashboard"
                disabled={busy || publishDisabled}
                label={publishLabel}
                onClick={() => void publish()}
              />
              <Button
                variant="secondary"
                font="dashboard"
                disabled={busy}
                label="Back to production"
                onClick={() => void move('back-to-production')}
              />
              <Button
                variant="secondary"
                font="dashboard"
                disabled={busy}
                label="Send back to draft"
                onClick={() => setDialog('send-back')}
              />
            </div>
          </div>
        </Panel>
      )}

      {review.stage === 'draft' && (
        <Callout tone="plain">
          {review.display === 'published'
            ? 'Live on the site. Changes made since stay pending until you publish them.'
            : `A draft: ${gallerist ? `${firstName(gallerist)} and ${firstName(artist)} are` : `${firstName(artist)} is`} working on it. Publish it from the Exhibitions list when it’s ready.`}
        </Callout>
      )}

      {publishDisabled && review.stage !== 'draft' && (
        <Callout tone="amber">
          {artist}’s profile isn’t published yet: publish the artist in Users first.
        </Callout>
      )}

      <Panel title="Status">
        <ProgressSteps label="Where this exhibition is" steps={stageTrail(review)} />
      </Panel>

      {notes.length > 0 && (
        <Panel title="Notes">
          <ul className={styles.notes}>
            {notes.map((event) => (
              <li key={`${event.at}-${event.kind}`}>
                <StageNote
                  title={
                    event.kind === 'submit'
                      ? `Message from ${firstName(event.byName)}`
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

      {dialog === 'approve' && (
        <StageMoveModal
          exhibitionId={review.id}
          move="approve"
          title={`Approve ${review.mainTitle} for production?`}
          message={
            <p className={styles.para}>
              It stays locked for {gallerist ? firstName(gallerist) : firstName(artist)} while you
              optimize the 3D objects and bake the light.
            </p>
          }
          noteLabel={`Note for ${gallerist ? firstName(gallerist) : firstName(artist)} (optional)`}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'send-back' && (
        <StageMoveModal
          exhibitionId={review.id}
          move="send-back"
          title="Send back to draft"
          message={
            <p className={styles.para}>
              {gallerist ? firstName(gallerist) : firstName(artist)} sees this note on their
              dashboard and the exhibition becomes editable again.
            </p>
          }
          noteLabel={`Note for ${gallerist ? firstName(gallerist) : firstName(artist)} (required)`}
          noteHelp="Write a note so they know what to change."
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}
