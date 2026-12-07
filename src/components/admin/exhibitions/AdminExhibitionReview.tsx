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
import { StageMoveModal } from '@/components/gallerist/StageMoveModal'
import { StageNote } from '@/components/gallerist/StageNote'
import { Button } from '@/components/ui/Button'
import { BAKE_GATE_MESSAGES, isBakeGateError } from '@/lib/bake/publishGate'
import { bakeIsChecked, bakeStatusLine } from '@/lib/gallerists/production'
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

/**
 * Admin · one exhibition's review (owner, 2026-12-04;
 * docs/superpowers/specs/2026-12-04-studio-bake-ready-to-publish-design.md). Marked ready to
 * publish by the artist or their gallerist: who and when, their message, the light and the 3D
 * objects, then Publish (as it is), the 3D editor or the baked room to adjust or re-bake it first,
 * or Send back to draft with a note. Only admins publish (decision 3); publishing ends the round at
 * draft.
 */
export function AdminExhibitionReview({ review }: { review: ExhibitionReview }) {
  const [sendingBack, setSendingBack] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const artist = `${review.artist.name} ${review.artist.lastName}`.trim()
  const gallerist = review.gallerist
    ? `${review.gallerist.name} ${review.gallerist.lastName}`.trim()
    : null
  const editorHref = `/exhibitions/${review.artist.handler}/${review.url}/edit`
  const bakedRoomHref = `/exhibitions/${review.artist.handler}/${review.url}/visit?review=1`
  const ready = review.display === 'ready' || review.display === 'republish'
  // The latest Mark ready (the first flow's Submit for review on an older round).
  const marked = [...review.events]
    .reverse()
    .find((e) => e.kind === 'mark-ready' || e.kind === 'submit')
  // While it's ready, its message is in the Ready card: the earlier notes only.
  const inReadyCard = ready ? marked : undefined
  const notes = review.events.filter((e) => e.note && e !== inReadyCard)
  const who = gallerist ? firstName(gallerist) : firstName(artist)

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
  const contents = [
    kindsText(review.kinds) ||
      (review.artworkCount === 0
        ? 'No artworks on the page yet'
        : `${review.artworkCount} artworks`),
    `${review.placedCount} placed in the 3D room`,
    `${review.hasIntro ? 'Intro' : 'No intro'}${
      review.sectionCount > 0
        ? ` and ${review.sectionCount} section${review.sectionCount === 1 ? '' : 's'}`
        : ''
    }`,
  ].join(' · ')
  const checks = [
    {
      key: 'light',
      done: bakeIsChecked(review.bake),
      title: 'Light',
      text: bakeStatusLine(review.bake),
    },
    ...(review.objects.total > 0
      ? [
          {
            key: 'objects',
            done: review.objects.total === review.objects.ready,
            title: '3D objects',
            text: [
              `${review.objects.ready} of ${review.objects.total} in the 3D room`,
              review.objects.waiting.length > 0 &&
                `${review.objects.waiting.length} raw ${review.objects.waiting.length === 1 ? 'scan' : 'scans'} to optimize`,
            ]
              .filter(Boolean)
              .join(' · '),
          },
        ]
      : []),
    { key: 'contents', done: true, title: 'Contents', text: contents },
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

      {ready && (
        <Panel
          title={review.display === 'republish' ? 'Ready to re-publish' : 'Ready to publish'}
          subtitle={marked ? `Marked by ${marked.byName} · ${shortDay(marked.at)}` : undefined}
        >
          <div className={styles.body}>
            {marked?.note && (
              <StageNote
                title={`Message from ${firstName(marked.byName)}`}
                when={shortDay(marked.at)}
                byName={marked.byName}
                byRole={marked.byRole}
                note={marked.note}
              />
            )}
            <ol className={styles.checklist}>
              {checks.map((item) => (
                <li key={item.key} className={styles.checkItem}>
                  {item.done ? (
                    <Check size={16} weight="bold" aria-hidden className={styles.ok} />
                  ) : (
                    <Circle size={16} weight="light" aria-hidden className={styles.todo} />
                  )}
                  <span className={styles.checkText}>
                    <strong>{item.title}</strong>
                    <span>{item.text}</span>
                    {item.key === 'objects' &&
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
                  {item.key === 'light' && review.bake?.baked && (
                    <Button
                      variant="secondary"
                      font="dashboard"
                      href={bakedRoomHref}
                      iconLeft={<Eye size={16} weight="light" aria-hidden />}
                      label="View baked room"
                    />
                  )}
                  {item.key === 'contents' && (
                    <Button
                      variant="secondary"
                      font="dashboard"
                      href={editorHref}
                      iconLeft={<Cube size={16} weight="light" aria-hidden />}
                      label="Open 3D editor"
                    />
                  )}
                </li>
              ))}
            </ol>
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
                label="Send back to draft"
                onClick={() => setSendingBack(true)}
              />
            </div>
            <p className={styles.hint}>
              Publishing ships the room as it is now, with this bake. You can still change it in the
              3D editor first; if the light changes, bake it again. {who} can’t edit it while it’s
              marked ready.
            </p>
          </div>
        </Panel>
      )}

      {!ready && (
        <Callout tone="plain">
          {review.display === 'published'
            ? 'Live on the site. Changes made since stay pending until you publish them.'
            : `A draft: ${gallerist ? `${firstName(gallerist)} and ${firstName(artist)} are` : `${firstName(artist)} is`} working on it. They mark it ready to publish when it’s done.`}
        </Callout>
      )}

      {publishDisabled && ready && (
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
                    event.kind === 'mark-ready' || event.kind === 'submit'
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

      {sendingBack && (
        <StageMoveModal
          exhibitionId={review.id}
          move="send-back"
          title="Send back to draft"
          message={
            <p className={styles.para}>
              {who} sees this note on their dashboard and the exhibition becomes editable again.
            </p>
          }
          noteLabel={`Note for ${who} (required)`}
          noteHelp="Write a note so they know what to change."
          onClose={() => setSendingBack(false)}
        />
      )}
    </div>
  )
}
