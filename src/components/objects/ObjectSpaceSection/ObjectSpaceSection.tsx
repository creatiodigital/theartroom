'use client'

import { useRef, useState } from 'react'
import { DownloadSimple, FileArrowUp, LockSimple } from '@phosphor-icons/react'
import c from 'classnames'

import { Callout } from '@/components/admin/ui/Callout'
import { ModelChecker, type UploadedModel } from '@/components/objects/ModelChecker'
import { ModelViewer } from '@/components/objects/ModelViewer'
import { Button } from '@/components/ui/Button'
import { GLB_MAX_BYTES, type BoundsCm } from '@/lib/objects/glb'
import {
  RAW_SCAN_MAX_BYTES,
  needsOptimization,
  rawScanLine,
  type RawScanInfo,
} from '@/lib/objects/rawScan'

import styles from './ObjectSpaceSection.module.scss'
import { downloadRawScan, rawScanProblem, uploadRawScan } from './uploadRawScan'

/** An Object's 3D model as the editor holds it (the artwork's model fields). */
export type ObjectModelState = {
  modelStatus: string
  modelUrl: string | null
  modelSizeBytes: number | null
  modelBoundsCm: BoundsCm | null
  modelReadyAt: string | null
  /** Who uploaded the optimized model ("optimized by Eduardo"), docs/gallerists G4. */
  modelUploadedByName: string | null
  /** The raw scan an artist or gallerist uploaded, waiting for (or past) optimization. */
  rawScan: RawScanInfo | null
}

const megabytes = (bytes: number | null) =>
  bytes === null ? '' : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
const longDate = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(
        new Date(iso),
      )
    : ''

/**
 * The editor's "In the 3D space" (docs/objects O4, objects-editor.dc.html; docs/gallerists G4,
 * objects-optimization.dc.html). The artist, or a gallerist as one of her artists, uploads the raw
 * scan (.glb, up to 500 MB, the private bucket); it shows as "Needs optimization" and is never
 * placed in the room. The admin downloads it, optimizes it on their machine and uploads the
 * result through the checker; then a preview to turn, the model's size and who optimized it. The
 * raw scan stays stored.
 */
export function ObjectSpaceSection({
  artworkId,
  isAdmin,
  model,
  onModelChange,
}: {
  artworkId: string
  isAdmin: boolean
  model: ObjectModelState
  onModelChange: (next: ObjectModelState) => void
}) {
  const [checking, setChecking] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [downloading, setDownloading] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const ready = model.modelStatus === 'ready' && !!model.modelUrl
  const scan = model.rawScan
  const waiting =
    !!scan &&
    needsOptimization({
      modelStatus: model.modelStatus,
      modelUrl: model.modelUrl,
      modelReadyAt: model.modelReadyAt,
      rawModelUploadedAt: scan.uploadedAt,
    })
  const uploading = progress !== null

  const pickScan = async (file: File | undefined) => {
    if (!file) return
    setNotice(null)
    const found = await rawScanProblem(file)
    setProblem(found)
    if (found) {
      if (fileInput.current) fileInput.current.value = ''
      return
    }
    setProgress(0)
    try {
      const uploaded = await uploadRawScan(artworkId, file, setProgress)
      onModelChange({ ...model, rawScan: uploaded })
      setNotice('The scan is stored. The Art Room optimizes it for the 3D room.')
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The scan could not be uploaded.')
    } finally {
      setProgress(null)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const download = async () => {
    setDownloading(true)
    setProblem(null)
    try {
      await downloadRawScan(artworkId)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The download could not start.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className={styles.space}>
      {notice && <Callout tone="info">{notice}</Callout>}
      {problem && <Callout tone="red">{problem}</Callout>}

      {ready && model.modelUrl && (
        <div className={styles.ready}>
          <ModelViewer url={model.modelUrl} hint="Drag to turn" className={styles.viewer} />
          <div className={styles.facts}>
            <div className={styles.kv}>
              <span>3D model</span>
              <b>GLB · {megabytes(model.modelSizeBytes)}</b>
            </div>
            {model.modelBoundsCm && (
              <div className={styles.kv}>
                <span>Model size</span>
                <b>
                  {model.modelBoundsCm.h} × {model.modelBoundsCm.w} × {model.modelBoundsCm.d} cm
                </b>
              </div>
            )}
            <div className={styles.kv}>
              <span>{model.modelUploadedByName ? 'Optimized' : 'Added'}</span>
              <b>
                by {model.modelUploadedByName ?? 'The Art Room'} · {longDate(model.modelReadyAt)}
              </b>
            </div>
          </div>
        </div>
      )}

      {scan && (
        <div className={c(styles.scan, waiting && styles.scanWaiting)}>
          <div className={styles.scanHead}>
            <span className={styles.scanName}>{scan.fileName}</span>
            {waiting ? (
              <span className={c(styles.tag, styles.tagRaw)}>
                <LockSimple size={12} aria-hidden />
                Needs optimization
              </span>
            ) : (
              <span className={c(styles.tag, styles.tagDone)}>Optimized</span>
            )}
          </div>
          <span className={styles.scanLine}>
            Raw scan · {rawScanLine(scan)}
          </span>
          {waiting && !isAdmin && (
            <span className={styles.scanText}>
              The Art Room optimizes large scans before they can go in the 3D room. Nothing to do
              on your side.
            </span>
          )}
          {isAdmin && (
            <div className={styles.scanActions}>
              <Button
                variant="secondary"
                font="dashboard"
                iconLeft={<DownloadSimple size={16} weight="light" aria-hidden />}
                disabled={downloading}
                onClick={() => void download()}
                label="Download raw scan"
              />
            </div>
          )}
        </div>
      )}

      {isAdmin && (
        <div className={styles.team}>
          <span className={styles.teamText}>
            {waiting
              ? `GLB up to ${GLB_MAX_BYTES / (1024 * 1024)} MB. Once it’s in, the object can be placed in the 3D room. The raw scan stays stored.`
              : 'Upload the cleaned .glb (textures inside, 1 unit = 1 m, base at 0). It is checked before it is sent.'}
          </span>
          <Button
            variant="secondary"
            font="dashboard"
            onClick={() => setChecking(true)}
            label={waiting ? 'Upload optimized version' : model.modelUrl ? 'Replace .glb' : 'Upload .glb'}
          />
        </div>
      )}

      {!isAdmin && (
        <div className={styles.team}>
          <span className={styles.teamText}>
            {scan
              ? `A new scan replaces this one. A .glb up to ${RAW_SCAN_MAX_BYTES / (1024 * 1024)} MB.`
              : `Have a 3D scan of the piece? Upload the .glb (up to ${RAW_SCAN_MAX_BYTES / (1024 * 1024)} MB). The Art Room optimizes it for the 3D room.`}
          </span>
          <input
            ref={fileInput}
            type="file"
            accept=".glb,model/gltf-binary"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(event) => void pickScan(event.target.files?.[0])}
          />
          <Button
            variant="secondary"
            font="dashboard"
            iconLeft={<FileArrowUp size={16} weight="light" aria-hidden />}
            disabled={uploading}
            onClick={() => fileInput.current?.click()}
            label={
              uploading
                ? `Uploading… ${Math.round((progress ?? 0) * 100)}%`
                : scan
                  ? 'Replace scan'
                  : 'Upload 3D scan'
            }
          />
        </div>
      )}

      {checking && (
        <ModelChecker
          artworkId={artworkId}
          replacing={!!model.modelUrl}
          onClose={() => setChecking(false)}
          onUploaded={(uploaded: UploadedModel) => {
            setChecking(false)
            setNotice(
              scan
                ? 'The optimized model is stored and ready for the 3D room. The raw scan stays stored.'
                : 'The 3D model is stored and ready.',
            )
            onModelChange({ ...model, ...uploaded })
          }}
        />
      )}
    </div>
  )
}
