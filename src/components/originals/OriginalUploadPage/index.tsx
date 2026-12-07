'use client'

import { useRef, useState, type DragEvent } from 'react'
import { CheckCircle } from '@phosphor-icons/react'
import c from 'classnames'

import { Button } from '@/components/ui/Button'
import { PageLayout } from '@/components/ui/PageLayout'

import styles from './OriginalUploadPage.module.scss'

const TYPES = ['image/jpeg', 'image/png', 'image/tiff']
const MB = 1024 * 1024

const longDay = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' }).format(new Date(iso))
const shortDay = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(iso))

type OpenProps = {
  state: 'open'
  token: string
  artistFirstName: string
  artwork: { title: string; line: string }
  fromName: string
  message: string | null
  sentAt: string
  expiresAt: string
  maxBytes: number
  contactEmail: string
}

type GoneProps = { state: 'gone'; askName: string | null; contactEmail: string }

type Done = { name: string; width: number; height: number; sizeBytes: number }

/**
 * "Upload your original" (docs/gallerists G5, originals-upload-page.dc.html): what an artist's
 * upload link opens, no login. The artwork, the message, one file straight to private storage
 * (with progress), then "Thank you, we have it". Visitor-facing: square corners.
 */
export function OriginalUploadPage(props: OpenProps | GoneProps) {
  return (
    <PageLayout>
      <div className={styles.page}>
        {props.state === 'gone' ? <Gone {...props} /> : <Open {...props} />}
      </div>
    </PageLayout>
  )
}

function Gone({ askName, contactEmail }: GoneProps) {
  return (
    <>
      <h1 className={styles.title}>This upload link doesn’t work anymore</h1>
      <p className={styles.lead}>
        It was already used, or it expired. Ask {askName ?? 'The Art Room'} or write to{' '}
        <a href={`mailto:${contactEmail}`}>{contactEmail}</a> for a new one.
      </p>
    </>
  )
}

function Open(props: OpenProps) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const [gone, setGone] = useState(false)

  const route = `/api/original-upload/${encodeURIComponent(props.token)}`
  const post = (body: object) =>
    fetch(route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  const reason = async (response: Response, fallback: string) => {
    if (response.status === 410) setGone(true)
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null
    return typeof body?.error === 'string' ? body.error : fallback
  }

  const upload = async (file: File | undefined) => {
    if (!file || progress) return
    setError(null)
    if (!TYPES.includes(file.type)) {
      setError('Choose a TIFF, PNG or JPEG file.')
      return
    }
    if (file.size > props.maxBytes) {
      setError(`The file is too large: at most ${Math.round(props.maxBytes / MB)} MB.`)
      return
    }
    setProgress({ loaded: 0, total: file.size })
    try {
      const started = await post({
        type: 'request-upload',
        contentType: file.type,
        fileSize: file.size,
      })
      if (!started.ok) throw new Error(await reason(started, 'The upload could not start.'))
      const { presignedUrl, originalKey } = (await started.json()) as {
        presignedUrl: string
        originalKey: string
      }

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open('PUT', presignedUrl)
        xhr.setRequestHeader('Content-Type', file.type)
        xhr.upload.onprogress = (event) =>
          setProgress({ loaded: event.loaded, total: event.total || file.size })
        xhr.onload = () =>
          xhr.status >= 200 && xhr.status < 300
            ? resolve()
            : reject(new Error('The upload failed. Please try again.'))
        xhr.onerror = () =>
          reject(new Error('The upload failed. Check the connection and try again.'))
        xhr.send(file)
      })

      const completed = await post({ type: 'complete', originalKey, fileName: file.name })
      if (!completed.ok) throw new Error(await reason(completed, 'The upload failed.'))
      const facts = (await completed.json()) as {
        originalFileName: string
        originalWidth: number
        originalHeight: number
        originalSizeBytes: number
      }
      setDone({
        name: facts.originalFileName,
        width: facts.originalWidth,
        height: facts.originalHeight,
        sizeBytes: facts.originalSizeBytes,
      })
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The upload failed.')
    } finally {
      setProgress(null)
      if (input.current) input.current.value = ''
    }
  }

  if (gone && !done) {
    return <Gone state="gone" askName={props.fromName} contactEmail={props.contactEmail} />
  }

  if (done) {
    return (
      <>
        <CheckCircle size={32} weight="light" aria-hidden className={styles.doneIcon} />
        <h1 className={styles.title}>Thank you, we have it</h1>
        <p className={styles.lead}>
          {done.name} · {done.width} × {done.height} px · {(done.sizeBytes / MB).toFixed(1)} MB.
          You can close this page. This link no longer works.
        </p>
      </>
    )
  }

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    void upload(event.dataTransfer.files?.[0])
  }

  return (
    <>
      <h1 className={styles.title}>Upload your original</h1>
      <p className={styles.lead}>
        Hi {props.artistFirstName}, {props.fromName} asked for the full-size image of this work.
      </p>

      <div className={styles.artwork}>
        <strong>{props.artwork.title}</strong>
        <span>{props.artwork.line}</span>
      </div>

      {props.message && (
        <div className={styles.message}>
          <span className={styles.messageHead}>
            Message from {props.fromName} · {shortDay(props.sentAt)}
          </span>
          <p>{props.message}</p>
        </div>
      )}

      <h2 className={styles.label}>Your file</h2>
      {progress ? (
        <div className={styles.progress}>
          <div
            role="progressbar"
            aria-label="Upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((progress.loaded / progress.total) * 100)}
            className={styles.bar}
          >
            <span style={{ width: `${(progress.loaded / progress.total) * 100}%` }} />
          </div>
          <span className={styles.progressText}>
            {Math.round(progress.loaded / MB)} of {Math.round(progress.total / MB)} MB. Keep this
            page open. Then we make the visitors’ image and the print sizes.
          </span>
        </div>
      ) : (
        <div
          className={c(styles.drop, dragging && styles.dragging)}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <span>
            Drop the full-size image here, or{' '}
            <Button
              variant="bare"
              className={styles.choose}
              onClick={() => input.current?.click()}
            >
              choose a file
            </Button>
          </span>
          <span className={styles.dropHint}>
            The largest file you have: TIFF, PNG or JPEG · up to {Math.round(props.maxBytes / MB)}{' '}
            MB
          </span>
          <input
            ref={input}
            type="file"
            accept="image/tiff,image/png,image/jpeg"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(event) => void upload(event.target.files?.[0])}
          />
        </div>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      <ul className={styles.notes}>
        <li>The largest file you have: TIFF, PNG or high-quality JPEG.</li>
        <li>Not resized or cropped, no watermark.</li>
        <li>
          It goes straight to The Art Room’s private storage. We make the smaller image visitors
          see from it; the original itself is only used for printing your editions.
        </li>
      </ul>
      <p className={styles.small}>
        This link works once, until {longDay(props.expiresAt)}. Questions? Write to{' '}
        <a href={`mailto:${props.contactEmail}`}>{props.contactEmail}</a>
      </p>
    </>
  )
}
