'use client'

import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { DotsSixVertical, Play, Plus } from '@phosphor-icons/react'
import c from 'classnames'

import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { Callout } from '@/components/admin/ui/Callout'
import { SORTABLE_KEYBOARD_HINT } from '@/components/admin/ui/SortableList'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import Modal from '@/components/ui/Modal/Modal'
import { mediaLimitsFor, type ArtworkMediaItem } from '@/lib/artwork/artworkMediaTypes'
import {
  countObjectMedia,
  isObjectMediaRole,
  OBJECT_MEDIA_ROLE_LABEL,
  OBJECT_MEDIA_ROLES,
  objectMediaSummary,
} from '@/lib/artwork/objectArtwork'

import type { TObjectMediaRole } from '@/types/artwork'

import styles from './ObjectMediaManager.module.scss'
import { measureMedia, uploadArtworkMediaFile } from './uploadArtworkMedia'

/**
 * An Object's Photos & reels (docs/objects, objects-editor.dc.html): the ordered gallery that
 * shows the piece from every side. Each item has a label (Front, Back, Side, Detail, In a room,
 * Process, Reel) and a caption, set in a small window; drag the handle to reorder. Uploads are
 * immediate, like the image artworks' supplementary media, with the Object limits
 * (`mediaLimitsFor`): 40 photos and 6 videos; a reel (vertical) up to 60 s, a landscape video
 * up to 3 min.
 *
 * Also the photos of a piece sold as unique (docs/unique-sales UQ4), an image's too, with that
 * type's limits: `views` adds a dashed tile for each one still missing. Every dashed tile takes a
 * click or files dropped on it, and a view's tile gives them its label (owner, 2026-12-14).
 */
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const VIDEO_TYPES = ['video/mp4', 'video/webm']
const ACCEPTED_TYPES = [...PHOTO_TYPES, ...VIDEO_TYPES]
const MAX_REEL_SECONDS = 60
const MAX_VIDEO_SECONDS = 180
const EDIT_TITLE_ID = 'object-media-edit-title'

const isVertical = (item: { width?: number | null; height?: number | null }) =>
  !!item.width && !!item.height && item.height > item.width

const labelOf = (item: ArtworkMediaItem) =>
  isObjectMediaRole(item.role) ? OBJECT_MEDIA_ROLE_LABEL[item.role] : null

/** "0:24" */
const formatDuration = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`

function MediaTile({
  item,
  position,
  onEdit,
}: {
  item: ArtworkMediaItem
  position: number
  onEdit: (item: ArtworkMediaItem) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  })
  const [duration, setDuration] = useState<number | null>(null)
  const label = labelOf(item)
  const name = `${label ?? (item.kind === 'video' ? 'Video' : 'Photo')} ${position}`
  const reel = item.kind === 'video' && (item.role === 'reel' || isVertical(item))

  return (
    <li
      ref={setNodeRef}
      className={styles.item}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
    >
      <figure className={styles.figure}>
        <span className={c(styles.tile, reel && styles.reel)}>
          <Button
            variant="bare"
            font="dashboard"
            className={styles.open}
            aria-label={`Edit ${name}`}
            onClick={() => onEdit(item)}
          >
            {item.kind === 'video' ? (
              <video
                src={item.url}
                className={styles.media}
                muted
                playsInline
                preload="metadata"
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
              />
            ) : (
              <img src={item.url} alt="" className={styles.media} />
            )}
          </Button>
          {label && <span className={styles.role}>{label}</span>}
          {item.kind === 'video' && (
            <>
              <span aria-hidden className={styles.play}>
                <Play size={12} weight="fill" />
              </span>
              {duration !== null && Number.isFinite(duration) && (
                <span className={styles.duration}>{formatDuration(duration)}</span>
              )}
            </>
          )}
          {/* dnd-kit's own handle (role="button", tabIndex 0): Space picks it up. */}
          <span
            className={styles.handle}
            {...attributes}
            {...listeners}
            aria-label={`Reorder ${name}`}
          >
            <DotsSixVertical size={16} weight="bold" aria-hidden />
          </span>
        </span>
        {item.caption && <figcaption className={styles.caption}>{item.caption}</figcaption>}
      </figure>
    </li>
  )
}

/** A photo to ask for. `video`: any video. */
export type MediaView = {
  role: TObjectMediaRole | 'video'
  label: string
  /** What it should show, in a few words. */
  hint: string
  required: boolean
}

/** What a tile takes, and how a refusal says it. The last tile (no view) takes anything. */
const takenBy = (view: MediaView | null) => {
  if (!view) return { types: ACCEPTED_TYPES, formats: 'JPG, PNG, WebP, MP4 or WebM only' }
  return view.role === 'video'
    ? { types: VIDEO_TYPES, formats: `${view.label} takes a video: MP4 or WebM` }
    : { types: PHOTO_TYPES, formats: `${view.label} takes a photo: JPG, PNG or WebP` }
}

/** A dashed tile to add files with: click it to pick them, or drop them on it. */
function AddTile({
  label,
  hint,
  note,
  dropHint,
  required = false,
  uploading,
  disabled,
  onPick,
  onFiles,
}: {
  label: string
  hint?: string
  /** "Required", "Limit reached". */
  note?: string
  dropHint?: string
  required?: boolean
  uploading: boolean
  disabled: boolean
  onPick: () => void
  onFiles: (files: File[]) => void
}) {
  const [dragging, setDragging] = useState(false)

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (disabled || !event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDragging(true)
  }
  const onDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
  }
  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    setDragging(false)
    if (!disabled) onFiles(Array.from(event.dataTransfer.files))
  }

  return (
    <li className={styles.item} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
      <Button
        variant="bare"
        font="dashboard"
        className={c(styles.add, required && styles.addRequired, dragging && styles.addActive)}
        disabled={disabled}
        onClick={onPick}
      >
        <Plus size={22} weight="light" aria-hidden />
        <strong>{uploading ? 'Uploading…' : label}</strong>
        {hint && <span>{hint}</span>}
        {note && <span className={styles.addNote}>{note}</span>}
        {dropHint && <span className={styles.dropHint}>{dropHint}</span>}
      </Button>
    </li>
  )
}

type ObjectMediaManagerProps = {
  artworkId: string
  artworkType?: string
  views?: readonly MediaView[]
  /** Every photo keeps a label (the server's rule for an artist's photos of an image). */
  labelRequired?: boolean
  /** What is stored, after each load. Keep its identity: a new one loads again. */
  onMediaChange?: (media: ArtworkMediaItem[]) => void
}

export const ObjectMediaManager = ({
  artworkId,
  artworkType = 'object',
  views = [],
  labelRequired = false,
  onMediaChange,
}: ObjectMediaManagerProps) => {
  const LIMITS = mediaLimitsFor(artworkType)
  const [media, setMedia] = useState<ArtworkMediaItem[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** The tile its files are being sent from: a view's role, or 'any' for the last one. */
  const [sendingTo, setSendingTo] = useState<MediaView['role'] | 'any' | null>(null)
  const [editing, setEditing] = useState<ArtworkMediaItem | null>(null)
  const [editRole, setEditRole] = useState('')
  const [editCaption, setEditCaption] = useState('')
  const [editError, setEditError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  /** The tile the file picker was opened from; null: the last one, for anything. */
  const pickingRef = useRef<MediaView | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const load = useCallback(async () => {
    const res = await fetch(`/api/artwork-media?artworkId=${artworkId}`)
    if (!res.ok) return
    const stored: ArtworkMediaItem[] = (await res.json()).media
    setMedia(stored)
    onMediaChange?.(stored)
  }, [artworkId, onMediaChange])

  useEffect(() => {
    void load()
  }, [load])

  // Let go beside a tile, the browser would open the file in this tab and lose what isn't saved.
  useEffect(() => {
    const keepPage = (event: globalThis.DragEvent) => {
      if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', keepPage)
    window.addEventListener('drop', keepPage)
    return () => {
      window.removeEventListener('dragover', keepPage)
      window.removeEventListener('drop', keepPage)
    }
  }, [])

  const counts = countObjectMedia(media)
  const videoCount = counts.videos + counts.reels
  const full = counts.photos >= LIMITS.maxImages && videoCount >= LIMITS.maxVideos

  const missing = views.filter(
    ({ role }) =>
      !media.some((item) =>
        role === 'video' ? item.kind === 'video' : item.kind === 'image' && item.role === role,
      ),
  )
  const pick = (view: MediaView | null) => {
    const input = inputRef.current
    if (!input) return
    pickingRef.current = view
    input.accept = takenBy(view).types.join(',')
    input.click()
  }

  /** Files picked or dropped on a tile: what it takes is sent, the rest is named. */
  const add = async (files: File[], view: MediaView | null) => {
    const { types, formats } = takenBy(view)
    const taken = files.filter((file) => types.includes(file.type))
    const other = files.filter((file) => !types.includes(file.type))
    setError(null)
    const refused = taken.length > 0 ? await upload(taken, view) : []
    const lines = [
      refused.length > 0 && `Not added: ${refused.join('; ')}.`,
      other.length > 0 && `Not added: ${other.map(({ name }) => name).join(', ')} (${formats}).`,
    ].filter(Boolean)
    if (lines.length > 0) setError(lines.join(' '))
    if (inputRef.current) inputRef.current.value = ''
  }

  /** Sends them one by one. What was refused, and why. */
  const upload = async (files: File[], view: MediaView | null): Promise<string[]> => {
    const photoRole = view && view.role !== 'video' ? view.role : null
    setBusy(true)
    setSendingTo(view?.role ?? 'any')
    let photos = counts.photos
    let videos = videoCount
    const refused: string[] = []

    for (const file of files) {
      const isVideo = file.type.startsWith('video/')
      if (isVideo ? videos >= LIMITS.maxVideos : photos >= LIMITS.maxImages) {
        refused.push(
          `${file.name}: at most ${isVideo ? `${LIMITS.maxVideos} videos` : `${LIMITS.maxImages} photos`}`,
        )
        continue
      }
      const { width, height, duration } = await measureMedia(file)
      const vertical = isVertical({ width, height })
      if (isVideo && duration !== undefined) {
        const max = vertical ? MAX_REEL_SECONDS : MAX_VIDEO_SECONDS
        if (duration > max + 0.5) {
          refused.push(
            `${file.name}: ${vertical ? 'a reel can be up to 60 s' : 'a landscape video can be up to 3 min'}`,
          )
          continue
        }
      }
      try {
        // A vertical video is a reel; the artist labels the rest.
        await uploadArtworkMediaFile({
          artworkId,
          file,
          width,
          height,
          role: isVideo ? (vertical ? 'reel' : null) : photoRole,
        })
        if (isVideo) videos += 1
        else photos += 1
      } catch (e) {
        refused.push(`${file.name}: ${e instanceof Error ? e.message : 'upload failed'}`)
      }
    }

    await load()
    setBusy(false)
    setSendingTo(null)
    return refused
  }

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = media.findIndex((m) => m.id === active.id)
    const to = media.findIndex((m) => m.id === over.id)
    if (from === -1 || to === -1) return
    const next = arrayMove(media, from, to)
    setMedia(next)
    const res = await fetch('/api/artwork-media', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artworkId, order: next.map((m) => m.id) }),
    })
    if (!res.ok) {
      setError("Couldn't save the new order. Please try again.")
      await load()
    }
  }

  const openEditor = (item: ArtworkMediaItem) => {
    setEditing(item)
    setEditRole(isObjectMediaRole(item.role) ? item.role : '')
    setEditCaption(item.caption ?? '')
    setEditError(null)
  }

  const saveEdit = async () => {
    if (!editing) return
    setBusy(true)
    const res = await fetch('/api/artwork-media', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: editing.id, role: editRole || null, caption: editCaption }),
    })
    setBusy(false)
    if (!res.ok) {
      setEditError((await res.json().catch(() => ({}))).error ?? 'Could not save that change')
      return
    }
    setEditing(null)
    await load()
  }

  const removeEditing = async () => {
    if (!editing) return
    setBusy(true)
    // The row id, never a key or a URL: the server resolves the object from its own row.
    const res = await fetch('/api/artwork-media', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: editing.id }),
    })
    setBusy(false)
    if (!res.ok) {
      setEditError((await res.json().catch(() => ({}))).error ?? 'Could not remove that file')
      return
    }
    setEditing(null)
    await load()
  }

  const summary = objectMediaSummary(counts)
  const roleOptions = OBJECT_MEDIA_ROLES.filter(
    (role) => role !== 'reel' || editing?.kind === 'video',
  )

  return (
    <div className={styles.manager}>
      <p className={styles.count}>
        {summary ? `${summary} · up` : 'Up'} to {LIMITS.maxImages} photos and {LIMITS.maxVideos}{' '}
        videos
      </p>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(',')}
        multiple
        className={styles.input}
        tabIndex={-1}
        onChange={(e) =>
          e.target.files?.length && add(Array.from(e.target.files), pickingRef.current)
        }
      />

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={media.map((m) => m.id)} strategy={rectSortingStrategy}>
          <ul className={styles.grid}>
            {media.map((item, i) => (
              <MediaTile key={item.id} item={item} position={i + 1} onEdit={openEditor} />
            ))}
            {missing.map((view) => (
              <AddTile
                key={view.role}
                label={view.label}
                hint={view.hint}
                note={view.required ? 'Required' : 'Recommended'}
                dropHint="or drop it here"
                required={view.required}
                uploading={sendingTo === view.role}
                disabled={busy || full}
                onPick={() => pick(view)}
                onFiles={(files) => add(files, view)}
              />
            ))}
            <AddTile
              label="Add photos or videos"
              note={full ? 'Limit reached' : undefined}
              dropHint={full ? undefined : 'or drop them here'}
              uploading={sendingTo === 'any'}
              disabled={busy || full}
              onPick={() => pick(null)}
              onFiles={(files) => add(files, null)}
            />
          </ul>
        </SortableContext>
      </DndContext>
      {media.length > 1 && <p className={styles.hint}>{SORTABLE_KEYBOARD_HINT}</p>}

      <div className={styles.note}>
        <span>
          <strong>Label each one</strong> (Front, Back, Side, Detail, Marks or flaws, In a room,
          Signature, Process). Labels help visitors and screen readers.
        </span>
        <span>
          <strong>Reels</strong>: vertical 9:16 videos up to 60 s play silently as they scroll by.
          Landscape videos up to 3 min.
        </span>
      </div>

      {error && (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      )}

      {editing && (
        <Modal tone="admin" titleId={EDIT_TITLE_ID} onClose={() => setEditing(null)} showClose>
          <div className={styles.dialog}>
            <h2 id={EDIT_TITLE_ID} className={styles.dialogTitle}>
              {editing.kind === 'video' ? 'Video' : 'Photo'}
            </h2>
            <span
              className={c(
                styles.dialogPreview,
                editing.kind === 'video' && isVertical(editing) && styles.reel,
              )}
            >
              {editing.kind === 'video' ? (
                <video src={editing.url} className={styles.media} controls playsInline />
              ) : (
                <img src={editing.url} alt="" className={styles.media} />
              )}
            </span>
            <AdminSelect
              id="object-media-role"
              label="Label"
              size="form"
              value={editRole}
              onChange={setEditRole}
            >
              {(!labelRequired || !editing.role) && <option value="">No label</option>}
              {roleOptions.map((role) => (
                <option key={role} value={role}>
                  {OBJECT_MEDIA_ROLE_LABEL[role]}
                </option>
              ))}
            </AdminSelect>
            <div className={styles.field}>
              <label htmlFor="object-media-caption" className={styles.label}>
                Caption
              </label>
              <Input
                id="object-media-caption"
                type="text"
                size="bare"
                inputClassName={styles.textInput}
                value={editCaption}
                maxLength={300}
                onChange={(e) => setEditCaption(e.target.value)}
              />
              <span className={styles.help}>One line under it on the artwork page.</span>
            </div>
            {editError && (
              <Callout tone="red" role="alert">
                {editError}
              </Callout>
            )}
            <div className={styles.dialogActions}>
              {/* The admin's own dialog buttons (ConfirmModal's): centered text, one look. */}
              <Button
                variant="danger"
                font="dashboard"
                className={styles.remove}
                disabled={busy}
                onClick={removeEditing}
                label="Remove"
              />
              <Button
                variant="secondary"
                font="dashboard"
                onClick={() => setEditing(null)}
                label="Cancel"
              />
              <Button
                variant="primary"
                font="dashboard"
                disabled={busy}
                onClick={saveEdit}
                label="Save"
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
