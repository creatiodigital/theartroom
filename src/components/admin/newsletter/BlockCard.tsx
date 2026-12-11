'use client'

import { useState } from 'react'
import Image from 'next/image'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  CursorClick,
  Door,
  DotsSixVertical,
  ImageSquare,
  Images,
  Minus,
  TextAa,
  TextT,
  User,
  type Icon,
} from '@phosphor-icons/react'

import { RowMenu } from '@/components/admin/ui/RowMenu'
import { Button } from '@/components/ui/Button'
import { ImageUploader } from '@/components/ui/ImageUploader'
import Input from '@/components/ui/Input/Input'
import { RichTextEditor } from '@/components/ui/RichTextEditor'
import {
  BUTTON_LABEL_MAX,
  CAPTION_MAX,
  HEADING_MAX,
  type BlockType,
  type NewsletterBlock,
  type StartedFrom,
} from '@/lib/newsletter/blocks'

import { wordsOf } from './api'
import { PickDialog } from './PickDialog'
import { WorksDialog } from './WorksDialog'
import type { PickContent } from './pick'

import styles from './IssueEditor.module.scss'

export const BLOCKS: Record<BlockType, { label: string; icon: Icon }> = {
  heading: { label: 'Heading', icon: TextT },
  text: { label: 'Text', icon: TextAa },
  exhibition: { label: 'Exhibition', icon: Door },
  artist: { label: 'Artist', icon: User },
  works: { label: 'Works', icon: Images },
  image: { label: 'Image', icon: ImageSquare },
  button: { label: 'Button', icon: CursorClick },
  divider: { label: 'Divider', icon: Minus },
}

const TEXT_HINT: Record<StartedFrom, string> = {
  exhibition: 'One or two sentences about the exhibition.',
  artist: 'One or two sentences about the artist.',
  blank: 'Write something…',
}

const GONE = 'It isn’t on the site any more, so it won’t be sent.'

type BlockCardProps = {
  block: NewsletterBlock
  content: PickContent
  startedFrom: StartedFrom
  onChange: (block: NewsletterBlock) => void
  onRemove: () => void
  /** Uploads an Image block's picture; its address. */
  onUpload: (file: File) => Promise<string>
}

/** What a block shows, read from the site, with Change. */
function Picked({
  imageUrl,
  title,
  line,
  action,
  onChange,
}: {
  imageUrl: string | null
  title: string
  line: string
  action: string
  onChange: () => void
}) {
  return (
    <div className={styles.picked}>
      {imageUrl && (
        <Image
          src={imageUrl}
          alt=""
          width={64}
          height={40}
          sizes="64px"
          className={styles.pickedImage}
        />
      )}
      <span className={styles.pickedText}>
        <span className={styles.pickedTitle}>{title}</span>
        <span className={styles.pickedLine}>{line}</span>
      </span>
      <Button
        variant="bare"
        font="dashboard"
        className={styles.change}
        label={action}
        onClick={onChange}
      />
    </div>
  )
}

function BlockBody({ block, content, startedFrom, onChange, onUpload }: BlockCardProps) {
  const [picking, setPicking] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const done = () => setPicking(false)

  switch (block.type) {
    case 'heading':
      return (
        <Input
          size="bare"
          aria-label="Heading"
          inputClassName={styles.input}
          maxLength={HEADING_MAX}
          value={block.text}
          onChange={(event) => onChange({ ...block, text: event.target.value })}
        />
      )
    case 'text':
      return (
        <RichTextEditor
          tone="admin"
          variant="letter"
          labelledBy={`block-${block.id}`}
          placeholder={TEXT_HINT[startedFrom]}
          content={block.html}
          onChange={(html) => onChange({ ...block, html })}
        />
      )
    case 'exhibition': {
      const shown = content.exhibitions.find((e) => e.id === block.exhibitionId)
      return (
        <>
          <Picked
            imageUrl={shown?.imageUrl ?? null}
            title={shown?.title ?? 'No exhibition'}
            line={shown ? `${shown.artist} · read from the site` : block.exhibitionId ? GONE : ''}
            action={block.exhibitionId ? 'Change' : 'Choose'}
            onChange={() => setPicking(true)}
          />
          {picking && (
            <PickDialog
              kind="exhibition"
              content={content}
              picked={block.exhibitionId}
              onPick={(exhibitionId) => {
                onChange({ ...block, exhibitionId })
                done()
              }}
              onClose={done}
            />
          )}
        </>
      )
    }
    case 'artist': {
      const shown = content.artists.find((a) => a.id === block.artistId)
      return (
        <>
          <Picked
            imageUrl={shown?.imageUrl ?? null}
            title={shown?.name ?? 'No artist'}
            line={shown ? 'Read from the site' : block.artistId ? GONE : ''}
            action={block.artistId ? 'Change' : 'Choose'}
            onChange={() => setPicking(true)}
          />
          {picking && (
            <PickDialog
              kind="artist"
              content={content}
              picked={block.artistId}
              onPick={(artistId) => {
                onChange({ ...block, artistId })
                done()
              }}
              onClose={done}
            />
          )}
        </>
      )
    }
    case 'works': {
      const all = content.exhibitions.find((e) => e.id === block.exhibitionId)?.works ?? []
      const shown = block.artworkIds.flatMap((id) => all.find((work) => work.id === id) ?? [])
      return (
        <>
          <div className={styles.thumbs}>
            {shown.map((work) => (
              <Image
                key={work.id}
                src={work.imageUrl}
                alt={work.title}
                width={44}
                height={44}
                sizes="44px"
                className={styles.thumb}
              />
            ))}
            <span className={styles.pickedLine}>
              {shown.length
                ? `${shown.length} ${shown.length === 1 ? 'work' : 'works'} from the exhibition`
                : 'No works'}
            </span>
            <Button
              variant="bare"
              font="dashboard"
              className={styles.change}
              label={shown.length ? 'Change' : 'Choose'}
              onClick={() => setPicking(true)}
            />
          </div>
          {picking && (
            <WorksDialog
              content={content}
              exhibitionId={block.exhibitionId}
              artworkIds={block.artworkIds}
              onPick={(exhibitionId, artworkIds) => {
                onChange({ ...block, exhibitionId, artworkIds })
                done()
              }}
              onClose={done}
            />
          )}
        </>
      )
    }
    case 'image':
      return (
        <>
          <ImageUploader
            tone="admin"
            adminLayout="stacked"
            imageUrl={block.url || null}
            objectFit="contain"
            uploading={uploading}
            error={uploadError || null}
            note="JPG, PNG or TIFF · up to 1 MB"
            onUpload={async (file) => {
              setUploading(true)
              setUploadError('')
              try {
                onChange({ ...block, url: await onUpload(file) })
              } catch (error) {
                setUploadError(wordsOf(error))
              } finally {
                setUploading(false)
              }
            }}
            onRemove={() => onChange({ ...block, url: '' })}
          />
          <Input
            size="bare"
            aria-label="Caption"
            placeholder="Caption (optional)"
            inputClassName={styles.input}
            maxLength={CAPTION_MAX}
            value={block.caption}
            onChange={(event) => onChange({ ...block, caption: event.target.value })}
          />
        </>
      )
    case 'button':
      return (
        <div className={styles.pair}>
          <Input
            size="bare"
            aria-label="Button text"
            placeholder="Button text"
            inputClassName={styles.input}
            maxLength={BUTTON_LABEL_MAX}
            value={block.label}
            onChange={(event) => onChange({ ...block, label: event.target.value })}
          />
          <Input
            size="bare"
            inputMode="url"
            autoCapitalize="none"
            aria-label="Link"
            placeholder="Link, e.g. /prints"
            inputClassName={styles.input}
            maxLength={500}
            value={block.href}
            onChange={(event) => onChange({ ...block, href: event.target.value })}
          />
        </div>
      )
    case 'divider':
      return null
  }
}

/** One block of the editor: the handle, its kind, its fields, ⋮ Remove. */
export function BlockCard(props: BlockCardProps) {
  const { block, onRemove } = props
  const { label, icon: BlockIcon } = BLOCKS[block.type]
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: block.id,
  })

  return (
    <li
      ref={setNodeRef}
      className={styles.block}
      style={{
        // Only moved, never stretched to the size of the card it passes.
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
    >
      <div className={styles.handle} {...attributes} {...listeners} aria-label={`Reorder ${label}`}>
        <DotsSixVertical size={18} weight="bold" aria-hidden />
      </div>
      <span aria-hidden className={styles.kind}>
        <BlockIcon size={17} weight="light" />
      </span>
      <div className={styles.blockBody}>
        <span id={`block-${block.id}`} className={styles.blockLabel}>
          {label}
        </span>
        <BlockBody {...props} />
      </div>
      <RowMenu
        label={`Actions for ${label}`}
        groups={[
          { items: [{ id: 'remove', label: 'Remove', tone: 'danger', onSelect: onRemove }] },
        ]}
      />
    </li>
  )
}
