'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { PaperPlaneTilt, WarningCircle } from '@phosphor-icons/react'

import { AdminBreadcrumb } from '@/components/admin/ui/AdminBreadcrumb'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { EmptyState } from '@/components/admin/ui/EmptyState'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { Button } from '@/components/ui/Button'
import Input from '@/components/ui/Input/Input'
import {
  MAX_BLOCKS,
  MAX_WORKS,
  PREHEADER_MAX,
  STARTED_FROM,
  SUBJECT_MAX,
  cleanHref,
  type BlockType,
  type NewsletterBlock,
  type StartedFrom,
} from '@/lib/newsletter/blocks'

import { call, wordsOf } from './api'
import { BLOCKS, BlockCard } from './BlockCard'
import { IssuePreview } from './IssuePreview'
import { SendDialog } from './SendDialog'
import type { PickContent } from './pick'

import styles from './IssueEditor.module.scss'

type Content = { subject: string; preheader: string; blocks: NewsletterBlock[] }

type IssueEditorProps = {
  id: string
  startedFrom: StartedFrom
  initial: Content
  savedAt: string
  sender: string
  html: string
  content: PickContent
  /** How many people would get it. */
  subscribers: number
}

/** The Add row's order (designs/admin-newsletter.dc.html). */
const ADD: BlockType[] = [
  'heading',
  'text',
  'exhibition',
  'artist',
  'works',
  'image',
  'button',
  'divider',
]

const SAVE_AFTER_MS = 800

const people = (n: number) => `${n} ${n === 1 ? 'subscriber' : 'subscribers'}`

const ago = (from: number, now: number) => {
  const minutes = Math.floor((now - from) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
  const days = Math.floor(hours / 24)
  return `${days} ${days === 1 ? 'day' : 'days'} ago`
}

/**
 * Admin · Newsletter › a draft (docs/newsletter N5; designs/admin-newsletter.dc.html): subject,
 * preview line and blocks on the left, the email itself on the right. It saves itself a moment
 * after each change, and each save answers with the email as it would go out.
 */
export function IssueEditor({
  id,
  startedFrom,
  initial,
  savedAt: firstSavedAt,
  sender,
  html: firstHtml,
  content,
  subscribers,
}: IssueEditorProps) {
  const router = useRouter()
  const [issue, setIssue] = useState<Content>(initial)
  const [html, setHtml] = useState(firstHtml)
  const [savedAt, setSavedAt] = useState(() => new Date(firstSavedAt).getTime())
  // The clock starts in the browser: the server's "2 minutes ago" would differ from it.
  const [now, setNow] = useState<number | null>(null)
  const [unsaved, setUnsaved] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [noSubject, setNoSubject] = useState(false)
  const [testing, setTesting] = useState(false)
  const [sending, setSending] = useState(false)

  // ── Saving ──
  const latest = useRef(issue)
  const stored = useRef(JSON.stringify(initial))
  const line = useRef<Promise<boolean>>(Promise.resolve(true))

  /** Save what is on screen, after any save still on its way. True when all of it is stored. */
  const save = useCallback((): Promise<boolean> => {
    line.current = line.current.then(async () => {
      const text = JSON.stringify(latest.current)
      if (text === stored.current) return true
      try {
        const saved = await call<{ savedAt: string; html: string }>(
          `issues/${id}`,
          'PUT',
          latest.current,
        )
        stored.current = text
        setHtml(saved.html)
        setSavedAt(new Date(saved.savedAt).getTime())
        setNow(Date.now())
        setUnsaved(JSON.stringify(latest.current) !== text)
        setError('')
        return true
      } catch (failure) {
        setError(wordsOf(failure))
        return false
      }
    })
    return line.current
  }, [id])

  useEffect(() => {
    latest.current = issue
    if (JSON.stringify(issue) === stored.current) return
    setUnsaved(true)
    const timer = setTimeout(() => void save(), SAVE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [issue, save])

  // Leaving with a change not saved yet: it goes out with the page.
  useEffect(() => {
    const flush = () => {
      const text = JSON.stringify(latest.current)
      if (text === stored.current) return
      void fetch(`/api/admin/newsletter/issues/${id}`, {
        method: 'PUT',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: text,
      }).catch(() => {})
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [id])

  useEffect(() => {
    const tick = () => setNow(Date.now())
    const first = setTimeout(tick, 0)
    const timer = setInterval(tick, 30_000)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (!success) return
    const timer = setTimeout(() => setSuccess(''), 5000)
    return () => clearTimeout(timer)
  }, [success])

  // ── Blocks ──
  const setBlocks = (change: (blocks: NewsletterBlock[]) => NewsletterBlock[]) =>
    setIssue((before) => ({ ...before, blocks: change(before.blocks) }))

  const changeBlock = (next: NewsletterBlock) =>
    setBlocks((blocks) => blocks.map((block) => (block.id === next.id ? next : block)))

  const add = (type: BlockType) => {
    const blockId = crypto.randomUUID().slice(0, 8)
    // What the issue is about already, so a new block is right the first time.
    const about = issue.blocks.find((block) => block.type === 'exhibition')?.exhibitionId
    const show =
      content.exhibitions.find((e) => e.id === about) ??
      (type === 'works' ? content.exhibitions[0] : undefined)
    const block: NewsletterBlock =
      type === 'heading'
        ? { id: blockId, type, text: '' }
        : type === 'text'
          ? { id: blockId, type, html: '<p></p>' }
          : type === 'exhibition'
            ? { id: blockId, type, exhibitionId: '' }
            : type === 'artist'
              ? { id: blockId, type, artistId: show?.artistId ?? '' }
              : type === 'works'
                ? {
                    id: blockId,
                    type,
                    exhibitionId: show?.id ?? '',
                    artworkIds: show?.works.slice(0, MAX_WORKS).map((work) => work.id) ?? [],
                  }
                : type === 'image'
                  ? { id: blockId, type, url: '', caption: '' }
                  : type === 'button'
                    ? { id: blockId, type, label: '', href: '' }
                    : { id: blockId, type }
    setBlocks((blocks) => [...blocks, block])
  }

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const drop = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    setBlocks((blocks) => {
      const from = blocks.findIndex((block) => block.id === active.id)
      const to = blocks.findIndex((block) => block.id === over.id)
      return from < 0 || to < 0 ? blocks : arrayMove(blocks, from, to)
    })
  }

  const upload = async (file: File) => {
    const form = new FormData()
    form.append('image', file)
    const res = await fetch(`/api/admin/newsletter/issues/${id}/image`, {
      method: 'POST',
      body: form,
    })
    const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
    if (!res.ok || !data.url) throw new Error(data.error ?? "Couldn't upload the image.")
    return data.url
  }

  // ── Test and send ──
  const test = async () => {
    setTesting(true)
    setError('')
    setSuccess('')
    try {
      if (!(await save())) return
      const { to } = await call<{ to: string }>(`issues/${id}/test`, 'POST')
      setSuccess(`Test sent to ${to}.`)
    } catch (failure) {
      setError(wordsOf(failure))
    } finally {
      setTesting(false)
    }
  }

  const askToSend = () => {
    setError('')
    setSuccess('')
    if (!issue.subject.trim()) {
      setNoSubject(true)
      return
    }
    const broken = issue.blocks.find(
      (block) => block.type === 'button' && (!block.label.trim() || !cleanHref(block.href)),
    )
    if (broken) {
      setError('A button needs its text and a link that works, e.g. /prints.')
      return
    }
    setSending(true)
  }

  const send = async (typed: string) => {
    if (!(await save())) throw new Error("Couldn't save the newsletter. Please try again.")
    await call(`issues/${id}/send`, 'POST', { confirm: typed })
    router.refresh()
  }

  const name = issue.subject.trim() || 'New issue'
  const when =
    unsaved && !error
      ? 'saving…'
      : unsaved
        ? 'not saved'
        : now
          ? `saved ${ago(savedAt, Math.max(now, savedAt))}`
          : 'saved'

  return (
    <div className={styles.page}>
      <AdminBreadcrumb
        items={[{ label: 'Newsletter', href: '/admin/newsletter' }, { label: name }]}
      />
      <AdminPageHeader
        eyebrow="Gallery"
        title={name}
        description={
          <>
            Draft · {when} · started from <strong>{STARTED_FROM[startedFrom]}</strong>
          </>
        }
        actions={
          <>
            <Button
              variant="secondary"
              font="dashboard"
              size="regular"
              className={styles.action}
              label={testing ? 'Sending…' : 'Send a test to me'}
              disabled={testing}
              onClick={() => void test()}
            />
            <Button
              variant="primary"
              font="dashboard"
              size="regular"
              className={styles.action}
              disabled={subscribers === 0}
              title={subscribers === 0 ? 'Nobody is subscribed yet.' : undefined}
              onClick={askToSend}
            >
              <PaperPlaneTilt size={15} aria-hidden />
              Send to {people(subscribers)}…
            </Button>
          </>
        }
      />

      {success && (
        <FeedbackBar tone="success" onDismiss={() => setSuccess('')}>
          {success}
        </FeedbackBar>
      )}
      {error && (
        <FeedbackBar tone="error" onDismiss={() => setError('')}>
          {error}
        </FeedbackBar>
      )}

      <div className={styles.columns}>
        <div className={styles.fields}>
          <div className={styles.field}>
            <label htmlFor="newsletter-subject" className={styles.label}>
              Subject
            </label>
            <Input
              id="newsletter-subject"
              size="bare"
              inputClassName={styles.input}
              maxLength={SUBJECT_MAX}
              value={issue.subject}
              invalid={noSubject}
              aria-describedby={noSubject ? 'newsletter-subject-error' : undefined}
              onChange={(event) => {
                setNoSubject(false)
                setIssue({ ...issue, subject: event.target.value })
              }}
            />
            {noSubject && (
              <p id="newsletter-subject-error" role="alert" className={styles.fieldError}>
                <WarningCircle size={16} aria-hidden />
                Add a subject first.
              </p>
            )}
          </div>
          <div className={styles.field}>
            <label htmlFor="newsletter-preheader" className={styles.label}>
              Preview line <span className={styles.aside}>· the gray line inboxes show</span>
            </label>
            <Input
              id="newsletter-preheader"
              size="bare"
              inputClassName={styles.input}
              maxLength={PREHEADER_MAX}
              value={issue.preheader}
              onChange={(event) => setIssue({ ...issue, preheader: event.target.value })}
            />
          </div>

          <section aria-labelledby="newsletter-content" className={styles.blocks}>
            <h2 id="newsletter-content" className={styles.label}>
              Content
            </h2>
            {issue.blocks.length === 0 ? (
              <div className={styles.nothing}>
                <EmptyState title="Nothing in it yet" text="Add the first block below." />
              </div>
            ) : (
              <DndContext
                id="newsletter-blocks"
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={drop}
              >
                <SortableContext
                  items={issue.blocks.map((block) => block.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <ol className={styles.list}>
                    {issue.blocks.map((block) => (
                      <BlockCard
                        key={block.id}
                        block={block}
                        content={content}
                        startedFrom={startedFrom}
                        onChange={changeBlock}
                        onRemove={() =>
                          setBlocks((blocks) => blocks.filter((other) => other.id !== block.id))
                        }
                        onUpload={upload}
                      />
                    ))}
                  </ol>
                </SortableContext>
              </DndContext>
            )}
            <div role="group" aria-label="Add" className={styles.add}>
              <span aria-hidden className={styles.addLabel}>
                Add
              </span>
              {ADD.map((type) => {
                const { label, icon: BlockIcon } = BLOCKS[type]
                return (
                  <Button
                    key={type}
                    variant="bare"
                    font="dashboard"
                    className={styles.addButton}
                    disabled={issue.blocks.length >= MAX_BLOCKS}
                    onClick={() => add(type)}
                  >
                    <BlockIcon size={14} weight="light" aria-hidden />
                    {label}
                  </Button>
                )
              })}
            </div>
          </section>
        </div>

        <IssuePreview
          inbox={{ sender, subject: issue.subject, preheader: issue.preheader }}
          html={html}
        />
      </div>

      {sending && (
        <SendDialog
          subject={issue.subject.trim()}
          subscribers={subscribers}
          onSend={send}
          onClose={() => setSending(false)}
        />
      )}
    </div>
  )
}
