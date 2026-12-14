'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { can, sessionRole, sessionSeesOwnerView } from '@/lib/gallerists/permissions'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'

import { AdminBreadcrumb } from '@/components/admin/ui/AdminBreadcrumb'
import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { Callout } from '@/components/admin/ui/Callout'
import { SaveBar, type SaveBarUpload } from '@/components/admin/ui/SaveBar'
import { SegmentedControl } from '@/components/admin/ui/SegmentedControl'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { ReadOnlyScope, useGuardedEditor, type GuardedEditor } from '@/components/gallerist/locks'
import { ObjectSpaceChip } from '@/components/dashboard/artworks/ObjectSpaceChip'
import {
  ARTWORK_EDIT_FORM_ID,
  ArtworkEditForm,
  getInitialFormData,
  populateFormData,
} from '@/components/shared/ArtworkEditForm'
import { stepsNow, uniquePayload } from '@/components/shared/ArtworkEditForm/uniqueForm'
import {
  artworkDraftFields,
  richTextChanged as richTextChangedFrom,
  withDraft,
} from '@/components/shared/ArtworkEditForm/draft'
import type {
  Artwork,
  ArtworkFormData,
  ArtworkFormValue,
} from '@/components/shared/ArtworkEditForm'
import type { LimitedVariantDraft } from '@/lib/editions/types'
import type { PrintRecommendations, PrintRestrictions } from '@/lib/print-providers'
import type { Unit } from '@/lib/units/format'
import { useStudioUnits } from '@/lib/units/useStudioUnits'
import { uniqueStatusOf } from '@/lib/uniqueSales/piece'
import type { UniquePieceView } from '@/lib/uniqueSales/pieceView'
import { describeUploadFailure } from '@/lib/upload/describeUploadFailure'
import { UploadStopped, putWithProgress } from '@/lib/upload/putWithProgress'

import styles from './ArtworkEditPage.module.scss'
import { StartSellingDialog } from './StartSellingDialog'

/** One of the artist's exhibitions as the Exhibitions picker needs it. */
type ExhibitionOption = {
  id: string
  mainTitle: string
  published: boolean
  sections: { id: string; title: string }[]
}

type ArtworkEditPageProps = {
  artworkId: string
}

/** The type under the title (the library's labels). */
const TYPE_LABEL: Record<string, string> = {
  image: 'Image',
  text: 'Text',
  sound: 'Sound',
  video: 'Video',
  object: 'Object',
}

/** The types with sizes to type: their page has the cm | in switch. */
const TYPES_WITH_SIZES = ['image', 'object']
const UNIT_OPTIONS: { id: Unit; label: string }[] = [
  { id: 'cm', label: 'cm' },
  { id: 'in', label: 'in' },
]

/**
 * Display only: the library's "Selling prints" rule (`api/artworks/route.ts`,
 * `sellingNow`), on the loaded record. Print sales on, and a live priced variant
 * (limited) or an artwork price (open); only images print.
 */
const isSellingNow = (artwork: Artwork): boolean =>
  artwork.artworkType === 'image' &&
  artwork.printEnabled === true &&
  (artwork.editionType === 'limited'
    ? (artwork.limitedVariants ?? []).some(
        (v) => v.published === true && v.blocked === true && v.priceCents != null,
      )
    : Boolean(artwork.printPriceCents))

/** The original's own state beside the prints': "Original · 3 of 8 steps left" while it's a draft. */
function OriginalStatusPill({
  view,
  formData,
}: {
  view: UniquePieceView
  formData: ArtworkFormData
}) {
  const { label, tone } = uniqueStatusOf(view)
  if (view.status === 'available' && view.review === 'changes_requested') {
    return <StatusPill tone={tone} shape="tag" label="Original · Changes requested" />
  }
  if (view.status !== 'available' || view.review !== 'draft') {
    return <StatusPill tone={tone} shape="tag" label={`Original · ${label}`} />
  }
  const steps = stepsNow(formData.unique, view, formData)
  const left = steps.filter(({ done }) => !done).length
  return (
    <StatusPill
      tone="amber"
      shape="tag"
      label={
        left === 0 ? 'Original · ready to send' : `Original · ${left} of ${steps.length} steps left`
      }
    />
  )
}

/**
 * Display only (the save bar's "Unsaved changes"; never sent): the artwork fields
 * a Save sends, in a form that compares equal when nothing that would be saved
 * changed. The price as the cents saveArtwork computes, the exhibitions as the
 * ticked set with their sections (as saveArtwork sends them), id lists sorted.
 * Left out: the variants (the variants editor counts its own unsaved ones),
 * `editionLocked` (the server moves it: Ready to sell, Unblock, variant actions)
 * and the two rich-text fields (compared on their own, see `richTextChanged`).
 */
const savedFieldsKey = (data: ArtworkFormData): string => {
  const {
    limitedVariants: _limitedVariants,
    editionLocked: _editionLocked,
    technique: _technique,
    description: _description,
    printPriceEuros,
    exhibitionIds,
    exhibitionSections,
    printOptions,
    printRecommendations,
    unique,
    ...rest
  } = data
  const parsed = Number(printPriceEuros)
  const printPriceCents =
    printPriceEuros.trim() === '' || !Number.isFinite(parsed) || parsed < 0
      ? null
      : Math.round(parsed * 100)
  const ticked = [...exhibitionIds].sort()
  const { displayCare, ...piece } = uniquePayload(unique)
  return JSON.stringify({
    ...rest,
    // As it would be sent: the answers in any order are the same answers.
    unique: { ...piece, displayCare: displayCare && [...displayCare].sort() },
    printPriceCents,
    exhibitionIds: ticked,
    exhibitionSections: Object.fromEntries(
      ticked.map((id) => [id, exhibitionSections[id] ?? null]),
    ),
    printOptions: printOptions?.allowed
      ? Object.fromEntries(
          Object.entries(printOptions.allowed)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([dimension, ids]) => [dimension, [...ids].sort()]),
        )
      : null,
    fixedLongCm: printOptions?.fixedLongCm ?? null,
    printRecommendations: printRecommendations?.paper
      ? [...printRecommendations.paper].sort()
      : null,
  })
}

/** Display only: what a refused save sent, to tell "nothing changed since" (SaveBar `failed`). */
const comparableKey = (data: ArtworkFormData): string =>
  JSON.stringify([savedFieldsKey(data), data.technique, data.description])

export const ArtworkEditPage = ({ artworkId }: ArtworkEditPageProps) => {
  const { data: session } = useSession()
  const router = useRouter()
  const { unit, setUnit } = useStudioUnits()
  const backLink = '/dashboard/artworks'

  const [artwork, setArtwork] = useState<Artwork | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  // "Ready to Sell" confirmation modal + in-flight publish guard.
  // `showReadyModal` is the artwork-level publish (open editions);
  // `readyVariantIndex` is the per-variant publish (limited editions).
  const [showReadyModal, setShowReadyModal] = useState(false)
  const [readyVariantIndex, setReadyVariantIndex] = useState<number | null>(null)
  // docs/price-lock P1: the admin's unblock of a limited work or size asks first (emergencies).
  const [emergencyUnblock, setEmergencyUnblock] = useState<
    { kind: 'work' } | { kind: 'size'; variantId: string } | null
  >(null)
  const [publishing, setPublishing] = useState(false)
  const [formData, setFormData] = useState<ArtworkFormData>(getInitialFormData())
  // The artist's own exhibitions, for the Exhibitions checkbox section. Fetched
  // once the artwork loads (its ownerId decides whose exhibitions to list —
  // matters for an admin editing another artist's work).
  const [exhibitions, setExhibitions] = useState<ExhibitionOption[]>([])

  // Original image URL from server
  const [originalImageUrl, setOriginalImageUrl] = useState<string | null>(null)
  // Pending file to upload (not yet saved)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  // Local preview URL for pending file
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  // Track if user wants to remove the original image (only delete on save)
  const [pendingImageRemoval, setPendingImageRemoval] = useState(false)

  // Original image info from server
  const [imageDpi, setImageDpi] = useState<number | null>(null)
  const [originalInfo, setOriginalInfo] = useState<{
    width: number | null
    height: number | null
    originalImageUrl: string | null
    format: string | null
    sizeBytes: number | null
    /** docs/gallerists G5: the Original received card, only when the file itself is there. */
    received: boolean
    fileName: string | null
    uploadedAt: string | null
    uploadedByName: string | null
  }>({
    width: null,
    height: null,
    originalImageUrl: null,
    format: null,
    sizeBytes: null,
    received: false,
    fileName: null,
    uploadedAt: null,
    uploadedByName: null,
  })

  // Sound state (sound uploads are immediate, not deferred)
  const [soundUrl, setSoundUrl] = useState<string | null>(null)
  const [soundUploading, setSoundUploading] = useState(false)

  // Video state (video uploads are immediate, not deferred)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [videoUploading, setVideoUploading] = useState(false)

  // The save bar (artist.md §3), display only: nothing here is sent. `baseline` is
  // the form as last loaded or reloaded; `editorForm` each rich-text editor's own
  // HTML for the text it loaded with; `variantsDirty` the variants editor's unsaved
  // count; `failedSave` what a refused save sent, and whether it had a new image.
  const [baseline, setBaseline] = useState<ArtworkFormData | null>(null)
  const [editorForm, setEditorForm] = useState<{
    technique: string | null
    description: string | null
  }>({ technique: null, description: null })
  const [variantsDirty, setVariantsDirty] = useState(0)
  // docs/gallerists G3: the lock, the draft and the version check; the save reaches it here. A
  // reload (after a takeover, Start editing, Open latest version) remounts the form.
  const guardRef = useRef<GuardedEditor | null>(null)
  const [loadCount, setLoadCount] = useState(0)
  const [failedSave, setFailedSave] = useState<{ key: string; withFile: boolean } | null>(null)
  // docs/gallerists Q-G17: the image on its way while Save runs (the save bar's progress row),
  // and how to stop it (Cancel upload, or Try again, which starts it over).
  const [upload, setUpload] = useState<{
    stage: 'sending' | 'stalled' | 'processing'
    fileName: string
    loaded: number
    total: number
    secondsLeft: number | null
  } | null>(null)
  const uploadStop = useRef<AbortController | null>(null)

  // Cleanup preview URL when component unmounts or file changes
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  // Only the latest load fills the form: an older one answering late would reset it while someone
  // is already working in it.
  const latestLoad = useRef(0)

  // Fetch artwork
  const fetchArtwork = useCallback(async () => {
    const load = ++latestLoad.current
    const outdated = () => load !== latestLoad.current
    try {
      const response = await fetch(`/api/artworks/${artworkId}`)
      if (outdated()) return
      if (!response.ok) {
        setError('Artwork not found')
        return
      }
      const data = await response.json()
      if (outdated()) return

      // Verify ownership: the owner, whoever views as them, or an admin (lib/gallerists).
      if (!sessionSeesOwnerView(session, data.userId)) {
        router.push(backLink)
        return
      }

      setArtwork(data)
      setOriginalImageUrl(data.imageUrl)
      setImageDpi(data.originalDpi ?? null)
      setOriginalInfo({
        width: data.originalWidth ?? null,
        height: data.originalHeight ?? null,
        originalImageUrl: data.originalImageUrl ?? null,
        format: data.originalFormat ?? null,
        sizeBytes: data.originalSizeBytes ?? null,
        received: data.hasOriginal === true,
        fileName: data.originalFileName ?? null,
        uploadedAt: data.originalUploadedAt ?? null,
        uploadedByName: data.originalUploadedByName ?? null,
      })
      setSoundUrl(data.soundUrl || null)
      setVideoUrl(data.videoUrl || null)
      setFormData(populateFormData(data))
      setBaseline(populateFormData(data))
      setEditorForm({ technique: null, description: null })
      setFailedSave(null)
      setError('')
      setLoadCount((count) => count + 1)

      // The artwork's OWN artist's exhibitions, not necessarily the viewer's
      // — an admin editing someone else's work must see that artist's shows.
      if (data.userId) {
        try {
          const exhibitionsRes = await fetch(`/api/exhibitions?userId=${data.userId}`)
          if (exhibitionsRes.ok) {
            const exhibitionsData: ExhibitionOption[] = await exhibitionsRes.json()
            setExhibitions(
              exhibitionsData.map((ex) => ({
                id: ex.id,
                mainTitle: ex.mainTitle,
                published: ex.published,
                sections: ex.sections ?? [],
              })),
            )
          }
        } catch {
          // Non-fatal: the picker just renders empty. The artwork itself
          // still loaded, so the artist can still save everything else.
        }
      }
    } catch {
      if (!outdated()) setError('Failed to load artwork')
    } finally {
      if (!outdated()) setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as before: the session's id and role
  }, [artworkId, session?.user?.id, session?.user?.userType, router, backLink])

  useEffect(() => {
    if (session?.user?.id) void fetchArtwork()
  }, [session?.user?.id, fetchArtwork])

  const handleChange = (field: string, value: ArtworkFormValue) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const handleUniqueChange = useCallback(
    (update: (form: ArtworkFormData['unique']) => ArtworkFormData['unique']) =>
      setFormData((prev) => ({ ...prev, unique: update(prev.unique) })),
    [],
  )
  // What its own routes stored already (the terms, its photos): nothing to save here.
  const handleUniqueViewChange = useCallback(
    (patch: Partial<UniquePieceView>) =>
      setArtwork((prev) =>
        prev?.uniquePiece ? { ...prev, uniquePiece: { ...prev.uniquePiece, ...patch } } : prev,
      ),
    [],
  )

  const handlePrintOptionsChange = (next: PrintRestrictions | null) => {
    setFormData((prev) => {
      // If a paper just got vetoed, drop it from the recommendations
      // so the two stay consistent (the wizard ignores recommendations
      // outside the allowed set anyway, but better to fix at the source).
      const allowedPapers = next?.allowed?.paper
      const currentRecs = prev.printRecommendations?.paper ?? []
      const filteredRecs =
        allowedPapers && currentRecs.length > 0
          ? currentRecs.filter((id) => allowedPapers.includes(id))
          : currentRecs
      const printRecommendations =
        filteredRecs.length === currentRecs.length
          ? prev.printRecommendations
          : filteredRecs.length === 0
            ? null
            : { paper: filteredRecs }
      return { ...prev, printOptions: next, printRecommendations }
    })
  }

  const handlePrintRecommendationsChange = (next: PrintRecommendations | null) => {
    setFormData((prev) => ({ ...prev, printRecommendations: next }))
  }

  const handleEditionTypeChange = (next: 'open' | 'limited') => {
    setFormData((prev) => ({ ...prev, editionType: next }))
  }

  const handleVariantsChange = (next: LimitedVariantDraft[]) => {
    setFormData((prev) => ({ ...prev, limitedVariants: next }))
  }

  // Inline role check — don't import @/lib/authUtils here; it pulls in the
  // server-only auth + prisma chain and breaks this client component.
  const userType = session?.user?.userType
  const isAdmin = userType === 'admin' || userType === 'superAdmin'
  // docs/price-lock: the real person's role, never the account viewed as (the API decides too).
  const viewerRole = sessionRole(session) ?? 'artist'

  // "Ready to Sell" — artist confirms the artwork is good to sell. Opens a
  // confirm modal; the publish (which locks the edition config and publishes
  // limited variants) only fires once they confirm.
  const handleReadyToSell = useCallback(() => {
    setShowReadyModal(true)
  }, [])

  const confirmReadyToSell = async () => {
    setPublishing(true)
    setError('')
    // docs/price-lock: save first, so the price on sale is the one the dialog showed (once on sale,
    // the artist can no longer save another one).
    const sent = { key: comparableKey(formData), withFile: pendingFile !== null }
    const outcome = await saveArtwork()
    if (outcome !== 'saved') {
      setPublishing(false)
      setShowReadyModal(false)
      if (outcome === 'failed') setFailedSave(sent)
      return
    }
    setFailedSave(null)
    try {
      const res = await fetch(`/api/artworks/${artworkId}/publish-edition`, { method: 'POST' })
      if (res.ok) {
        // Fresh from the server, as the per-variant flow does: the save above moved the edit
        // version, and a later Save with the old one would be refused as stale.
        const after = await fetch(`/api/artworks/${artworkId}`).then((r) => r.json())
        setArtwork(after)
        setFormData(populateFormData(after))
        setBaseline(populateFormData(after))
      } else {
        const data = await res.json().catch(() => ({}))
        setError(data.error || 'Failed to mark ready to sell.')
      }
    } catch {
      setError('Failed to mark ready to sell.')
    } finally {
      setPublishing(false)
      setShowReadyModal(false)
    }
  }

  // Unblock a work on sale (docs/price-lock P1): an open edition, the admin or a gallerist; a
  // limited one, the admin, after the emergency confirm.
  const handleUnblock = () => {
    if (formData.editionType === 'limited') {
      setEmergencyUnblock({ kind: 'work' })
      return
    }
    void unblockWork()
  }

  const unblockWork = async () => {
    try {
      const res = await fetch(`/api/artworks/${artworkId}/unblock-edition`, { method: 'POST' })
      if (res.ok) {
        setFormData((prev) => ({ ...prev, editionLocked: false }))
      } else {
        const data = await res.json().catch(() => ({}))
        setError(data.error || 'Failed to unblock artwork.')
      }
    } catch {
      setError('Failed to unblock artwork.')
    }
  }

  // Admin-only: take a live variant off sale (`blocked: false`) so its fields
  // reopen for editing. Resuming sale is the artist's "Ready to Sell" again.
  // docs/price-lock P1: an emergency, so the editor asks first.
  const handleUnblockVariant = useCallback((variantId: string) => {
    setEmergencyUnblock({ kind: 'size', variantId })
  }, [])

  const unblockVariant = useCallback(
    async (variantId: string) => {
      try {
        const res = await fetch(`/api/artworks/${artworkId}/variants/${variantId}/unblock`, {
          method: 'POST',
        })
        if (res.ok) {
          setFormData((prev) => {
            const limitedVariants = prev.limitedVariants.map((v) =>
              v.id === variantId ? { ...v, blocked: false } : v,
            )
            // Keep editionLocked in sync with the server's recompute: the
            // artwork is locked only while a variant is still live. Without
            // this the stale flag would make a later switch to Open edition
            // look "on sale + locked".
            const stillLive = limitedVariants.some(
              (v) => v.published === true && v.blocked !== false,
            )
            return { ...prev, limitedVariants, editionLocked: stillLive }
          })
        } else {
          const data = await res.json().catch(() => ({}))
          setError(data.error || 'Failed to unblock variant.')
        }
      } catch {
        setError('Failed to unblock variant.')
      }
    },
    [artworkId],
  )

  // Delete ONE saved variant, immediately. Deleting used to be a local edit
  // that only reached the database if the artist went on to save the whole
  // artwork — so a delete followed by a reload silently came back. The editor
  // owns the confirm modal and removes the row once this resolves ok; here we
  // only talk to the server and report refusals back for the modal to show.
  const handleDeleteVariant = useCallback(
    async (variantId: string): Promise<{ ok: boolean; error?: string }> => {
      setError('')
      try {
        const res = await fetch(`/api/artworks/${artworkId}/variants/${variantId}`, {
          method: 'DELETE',
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          return { ok: false, error: data.error || 'Failed to delete variant.' }
        }
        // Mirror the server's editionLocked recompute, exactly as unblocking
        // does: the series type is frozen only while a LIVE variant remains.
        // The editor drops the row straight after this resolves and
        // handleVariantsChange merges onto `prev`, so this flag survives.
        setFormData((prev) => {
          const remaining = prev.limitedVariants.filter((v) => v.id !== variantId)
          const stillLive = remaining.some((v) => v.published === true && v.blocked !== false)
          return { ...prev, editionLocked: stillLive }
        })
        return { ok: true }
      } catch {
        return { ok: false, error: 'Failed to delete variant.' }
      }
    },
    [artworkId],
  )

  // Save ONE variant on its own — create it when it has no id yet, update it
  // when it does. Deliberately independent of the artwork save, which
  // re-validates EVERY variant and so can be blocked by an unrelated row whose
  // geometry has drifted (a replaced image, say). What may actually change is
  // decided server-side: a live variant accepts only its name and price.
  const handleSaveVariant = useCallback(
    async (
      variantId: string | null,
      values: LimitedVariantDraft,
    ): Promise<{ ok: boolean; error?: string; variantId?: string }> => {
      setError('')
      const url = variantId
        ? `/api/artworks/${artworkId}/variants/${variantId}`
        : `/api/artworks/${artworkId}/variants`
      try {
        const res = await fetch(url, {
          method: variantId ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(values),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) return { ok: false, error: data.error || 'Failed to save variant.' }
        return { ok: true, variantId: data.variantId }
      } catch {
        return { ok: false, error: 'Failed to save variant.' }
      }
    },
    [artworkId],
  )

  // Persist the whole form (pending image + metadata + limited variants).
  // 'saved', 'failed' (the error says why) or 'canceled' (Cancel upload: the form
  // stays as it is, unsaved, with no error). Used by both the Save button and the
  // per-variant "Ready to Sell" flow (which saves before it publishes). Does not
  // navigate or manage the busy spinner — callers own that.
  const saveArtwork = async (): Promise<'saved' | 'failed' | 'canceled'> => {
    setError('')

    try {
      // Step 1: If there's a pending file, upload via presigned URL
      if (pendingFile) {
        const file = pendingFile
        let originalKey: string
        // 1a + 1b, from the start again after Try again (Q-G17): a fresh link to storage.
        for (;;) {
          // 1a. Get presigned URL for the original
          const requestRes = await fetch('/api/upload/image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'request-upload',
              artworkId,
              contentType: file.type,
              fileSize: file.size,
            }),
          })

          if (!requestRes.ok) {
            setError(await describeUploadFailure(requestRes, 'prepare'))
            return 'failed'
          }

          const requested: { presignedUrl: string; originalKey: string } = await requestRes.json()

          // 1b. Upload original directly to R2, with its progress in the save bar
          // (docs/gallerists Q-G17): bytes, time left, stalled after 30 s with none.
          const stop = new AbortController()
          uploadStop.current = stop
          const startedAt = Date.now()
          let shownAt = 0
          setUpload({
            stage: 'sending',
            fileName: file.name,
            loaded: 0,
            total: file.size,
            secondsLeft: null,
          })
          try {
            const uploadRes = await putWithProgress(requested.presignedUrl, file, {
              contentType: file.type,
              signal: stop.signal,
              onProgress: (loaded, total) => {
                const now = Date.now()
                if (now - shownAt < 500 && loaded < total) return
                shownAt = now
                const elapsed = now - startedAt
                const secondsLeft =
                  loaded > 0 && elapsed > 2000 ? (total - loaded) / (loaded / elapsed) / 1000 : null
                setUpload((prev) => prev && { ...prev, loaded, total, secondsLeft })
              },
              onStall: (stalled) =>
                setUpload((prev) => prev && { ...prev, stage: stalled ? 'stalled' : 'sending' }),
            })
            if (!uploadRes.ok) {
              setError(await describeUploadFailure(uploadRes, 'storage'))
              return 'failed'
            }
            originalKey = requested.originalKey
            break
          } catch (stopped) {
            if (!(stopped instanceof UploadStopped)) throw stopped
            if (stopped.reason === 'retry') continue
            return 'canceled'
          } finally {
            uploadStop.current = null
          }
        }
        setUpload((prev) => prev && { ...prev, stage: 'processing' })

        // 1c. Finalize — server rebuilds the public URL from the key it
        // already issued in step 1a, then generates the web-optimized
        // version. We deliberately send the opaque key (not a URL) so
        // the complete step can never be pointed at an external host.
        const completeRes = await fetch('/api/upload/image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'complete',
            artworkId,
            originalKey,
            fileName: file.name,
          }),
        })

        // Check `ok` BEFORE parsing. A 504 from the platform is text/plain, so
        // parsing first threw a SyntaxError that reached the bare catch below
        // and replaced every useful detail with "Something went wrong".
        if (!completeRes.ok) {
          setError(await describeUploadFailure(completeRes, 'process'))
          return 'failed'
        }
        setUpload(null)

        const result = await completeRes.json()

        // Update local state with server-processed original metadata
        setOriginalImageUrl(result.imageUrl)
        setImageDpi(result.originalDpi ?? null)
        setOriginalInfo({
          width: result.originalWidth ?? null,
          height: result.originalHeight ?? null,
          originalImageUrl: result.originalImageUrl ?? null,
          format: result.originalFormat ?? null,
          sizeBytes: result.originalSizeBytes ?? null,
          received: true,
          fileName: result.originalFileName ?? null,
          uploadedAt: result.originalUploadedAt ?? null,
          uploadedByName: result.originalUploadedByName ?? null,
        })
        setPendingFile(null)
        if (previewUrl) {
          URL.revokeObjectURL(previewUrl)
          setPreviewUrl(null)
        }
      }
      // Step 2: If image was marked for removal (and no new file), delete it
      else if (pendingImageRemoval && originalImageUrl) {
        const deleteResponse = await fetch(`/api/artworks/${artworkId}/image`, {
          method: 'DELETE',
        })
        if (!deleteResponse.ok) {
          const data = await deleteResponse.json()
          setError(data.error || 'Failed to remove image')
          return 'failed'
        }
        // The master went with it (docs/gallerists G5): no Original received card.
        setOriginalInfo((prev) => ({
          ...prev,
          width: null,
          height: null,
          originalImageUrl: null,
          sizeBytes: null,
          received: false,
          fileName: null,
          uploadedAt: null,
          uploadedByName: null,
        }))
      }

      // Step 3: Update artwork metadata. Transform the euros-string the UI
      // tracks back into the cents-integer the DB uses.
      const { printPriceEuros, unique, ...rest } = formData
      const parsed = Number(printPriceEuros)
      const printPriceCents =
        printPriceEuros.trim() === '' || !Number.isFinite(parsed) || parsed < 0
          ? null
          : Math.round(parsed * 100)
      // An explicit section for every ticked show, so the server saves what the
      // dropdown shows. Without it, re-ticking a show this work still hangs in
      // would silently restore the section it had before it was unticked.
      const exhibitionSections = Object.fromEntries(
        rest.exhibitionIds.map((id) => [id, rest.exhibitionSections[id] ?? null]),
      )
      const payload = {
        ...rest,
        exhibitionSections,
        printPriceCents,
        // Never on and still off: nothing to say about it.
        ...((unique.enabled || artwork?.uniquePiece?.enabled) && {
          unique: uniquePayload(unique),
        }),
        // G3: the version this form loaded; refused if someone saved since.
        editVersion: artwork?.editVersion,
      }

      const response = await fetch(`/api/artworks/${artworkId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        const data = await response.json()
        // G3: someone else's lock or a newer version; the notices at the top say it.
        if (!guardRef.current?.refused(data)) setError(data.error || 'Failed to update artwork')
        return 'failed'
      }

      guardRef.current?.saved()
      return 'saved'
    } catch {
      setError('Something went wrong')
      return 'failed'
    } finally {
      setUpload(null)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (guardRef.current?.saveBlocked) return
    setSaving(true)
    const sent = { key: comparableKey(formData), withFile: pendingFile !== null }
    const outcome = await saveArtwork()
    if (outcome === 'saved') {
      router.push(backLink)
    } else {
      setSaving(false)
      if (outcome === 'failed') setFailedSave(sent)
    }
  }

  /**
   * Saves and stays on the page, showing what is stored (docs/unique-sales UQ4: its photos need the
   * switch saved; Send for approval reads the database). `then`, once saved, says what was refused.
   */
  const saveAndStay = async (then?: () => Promise<string | null>): Promise<string | null> => {
    if (guardRef.current?.saveBlocked) return null
    setSaving(true)
    const sent = { key: comparableKey(formData), withFile: pendingFile !== null }
    const outcome = await saveArtwork()
    if (outcome !== 'saved') {
      setSaving(false)
      if (outcome === 'failed') setFailedSave(sent)
      return null
    }
    setFailedSave(null)
    try {
      const refused = then ? await then() : null
      const after: Artwork = await fetch(`/api/artworks/${artworkId}`).then((r) => r.json())
      setArtwork(after)
      setOriginalImageUrl(after.imageUrl)
      setPendingImageRemoval(false)
      setFormData(populateFormData(after))
      setBaseline(populateFormData(after))
      return refused
    } catch {
      return 'Your changes were saved, but something went wrong after. Please reload the page.'
    } finally {
      setSaving(false)
    }
  }

  const submitOriginal = async (): Promise<string | null> => {
    const res = await fetch(`/api/artworks/${artworkId}/submit-original`, { method: 'POST' })
    if (res.ok) return null
    const { error: refused } = await res.json().catch(() => ({ error: null }))
    return refused || 'It could not be sent. Please try again.'
  }

  // Per-variant "Ready to Sell" (limited editions). Opens the confirm modal
  // for the variant at `index`; the publish only fires on confirm.
  const handleReadyToSellVariant = (index: number) => {
    setReadyVariantIndex(index)
  }

  // Save the whole form, then put the target variant on sale. We save first
  // because the variant may be a brand-new unsaved draft (no id yet) and the
  // save also validates every variant — an invalid form blocks the action.
  // A never-published draft is published (materializes its edition); a
  // previously-unblocked published variant is simply resumed (re-blocked).
  const confirmReadyToSellVariant = async () => {
    if (readyVariantIndex === null) return
    const index = readyVariantIndex
    const wasPublished = formData.limitedVariants[index]?.published === true
    setPublishing(true)
    setError('')

    const sent = { key: comparableKey(formData), withFile: pendingFile !== null }
    const outcome = await saveArtwork()
    if (outcome !== 'saved') {
      setPublishing(false)
      setReadyVariantIndex(null)
      if (outcome === 'failed') setFailedSave(sent)
      return
    }
    setFailedSave(null)

    try {
      // Resolve the just-saved variant's id by position: saveLimitedVariants
      // writes `order = array index`, and the GET returns variants ordered by
      // `order`, so index lines up with the editor's row.
      const res = await fetch(`/api/artworks/${artworkId}`)
      const fresh = await res.json()
      const variant = (fresh.limitedVariants ?? [])[index]
      if (!variant?.id) {
        setError('Could not find the saved variant to put on sale.')
        return
      }

      // Draft → publish (materialize edition). Unblocked published → block
      // (resume sale). Both freeze the variant + lock the series type.
      const action = wasPublished ? 'block' : 'publish'
      const put = await fetch(`/api/artworks/${artworkId}/variants/${variant.id}/${action}`, {
        method: 'POST',
      })
      const data = await put.json().catch(() => ({}))
      if (!put.ok) {
        setError(data.error || 'Failed to put variant on sale.')
        return
      }

      // Refresh so the variant shows live + the series type locks. The publish
      // route returns the fresh artwork; the block route doesn't, so refetch.
      const after =
        data.artwork ?? (await fetch(`/api/artworks/${artworkId}`).then((r) => r.json()))
      setArtwork(after)
      setFormData(populateFormData(after))
      setBaseline(populateFormData(after))
    } catch {
      setError('Failed to put variant on sale.')
    } finally {
      setPublishing(false)
      setReadyVariantIndex(null)
    }
  }

  // Store file locally and create preview (actual upload happens on save).
  // For TIFFs the uploader supplies a pre-decoded JPEG preview URL since
  // the browser can't render TIFF in <img>; we use that instead of the
  // raw blob URL so the user actually sees the artwork before saving.
  const handleImageUpload = useCallback(
    async (file: File, externalPreviewUrl?: string) => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      const newPreviewUrl = externalPreviewUrl ?? URL.createObjectURL(file)
      setPreviewUrl(newPreviewUrl)
      setPendingFile(file)
      setPendingImageRemoval(false)
    },
    [previewUrl],
  )

  // Mark image for removal (actual deletion happens on save)
  const handleRemoveImage = useCallback(() => {
    // If there's a pending file, just clear it
    if (pendingFile) {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
      setPendingFile(null)
      setPreviewUrl(null)
    } else {
      // Mark original image for removal
      setPendingImageRemoval(true)
    }
  }, [pendingFile, previewUrl])

  // Determine what image URL to display
  const displayImageUrl = pendingFile ? previewUrl : pendingImageRemoval ? null : originalImageUrl

  // Sound upload (immediate - no deferred save needed)
  const handleSoundUpload = useCallback(
    async (file: File) => {
      setSoundUploading(true)
      try {
        const uploadFormData = new FormData()
        uploadFormData.append('sound', file)

        const response = await fetch(`/api/artworks/${artworkId}/sound`, {
          method: 'POST',
          body: uploadFormData,
        })

        if (!response.ok) {
          const data = await response.json()
          setError(data.error || 'Failed to upload sound')
          return
        }

        const data = await response.json()
        setSoundUrl(data.url)
      } catch {
        setError('Failed to upload sound')
      } finally {
        setSoundUploading(false)
      }
    },
    [artworkId],
  )

  const handleSoundRemove = useCallback(async () => {
    try {
      const response = await fetch(`/api/artworks/${artworkId}/sound`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        const data = await response.json()
        setError(data.error || 'Failed to remove sound')
        return
      }

      setSoundUrl(null)
    } catch {
      setError('Failed to remove sound')
    }
  }, [artworkId])

  // Video upload (client-side direct upload to R2 via presigned URL)
  const handleVideoUpload = useCallback(
    async (file: File) => {
      setVideoUploading(true)
      try {
        // Step 1: Get presigned upload URL from the server
        const response = await fetch('/api/upload/video', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'request-upload',
            artworkId,
            contentType: file.type,
            fileSize: file.size,
          }),
        })

        if (!response.ok) {
          const data = await response.json()
          throw new Error(data.error || 'Failed to get upload URL')
        }

        const { presignedUrl, key } = await response.json()

        // Step 2: Upload file directly to R2
        const uploadResponse = await fetch(presignedUrl, {
          method: 'PUT',
          body: file,
          headers: { 'Content-Type': file.type },
        })

        if (!uploadResponse.ok) {
          throw new Error('Failed to upload video to storage')
        }

        // Step 3: Finalize — send the server-minted key (not a URL); the
        // server validates it and rebuilds the public URL itself.
        const finalizeResponse = await fetch('/api/upload/video', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'complete',
            artworkId,
            key,
          }),
        })

        if (!finalizeResponse.ok) {
          const data = await finalizeResponse.json()
          throw new Error(data.error || 'Failed to finalize upload')
        }

        // The stored one: the server puts a cleaned copy in the place of the file we sent.
        const { url } = await finalizeResponse.json()
        setVideoUrl(url)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload video')
      } finally {
        setVideoUploading(false)
      }
    },
    [artworkId],
  )

  const handleVideoRemove = useCallback(async () => {
    try {
      const response = await fetch(`/api/artworks/${artworkId}/video`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        const data = await response.json()
        setError(data.error || 'Failed to remove video')
        return
      }

      setVideoUrl(null)
    } catch {
      setError('Failed to remove video')
    }
  }, [artworkId])

  const handleRichTextReady = useCallback(
    (field: 'technique' | 'description', html: string) =>
      // The first one: the Materials editor starts again when Sell as unique piece takes it over,
      // with what was typed meanwhile.
      setEditorForm((prev) => ({ ...prev, [field]: prev[field] ?? html })),
    [],
  )

  // The save bar's state (display only); rich text compared as in ArtworkEditForm/draft.
  const richTextChanged = (field: 'technique' | 'description') =>
    richTextChangedFrom(field, formData, baseline, editorForm)
  const dirty =
    baseline !== null &&
    (pendingFile !== null ||
      Boolean(pendingImageRemoval && originalImageUrl) ||
      savedFieldsKey(formData) !== savedFieldsKey(baseline) ||
      richTextChanged('technique') ||
      richTextChanged('description') ||
      variantsDirty > 0)
  const failed = failedSave !== null && failedSave.key === comparableKey(formData)
  // saveArtwork clears the pending file only once its upload has completed, so a
  // refused save that started with one and no longer has it stored the image only.
  const halfSaved = failed && failedSave.withFile && pendingFile === null

  // docs/gallerists G3: one person edits at a time (read-only for everyone else, Take over for an
  // admin); what isn't saved when that changes is kept on this device.
  const guard = useGuardedEditor({
    recordType: 'artwork',
    recordId: artwork?.id ?? null,
    recordLabel: artwork?.title || 'this artwork',
    reload: () => void fetchArtwork(),
    draftFields: () => artworkDraftFields(formData, baseline, editorForm),
    applyDraft: (fields) => setFormData((prev) => withDraft(prev, fields)),
  })
  guardRef.current = guard
  const lockState = guard.lock.state
  const readOnlyMessage =
    lockState.status === 'held'
      ? `Read-only while ${lockState.holder.firstName} is editing`
      : lockState.status === 'free'
        ? 'Read-only until you start editing'
        : undefined

  // Q-G17: the save bar's progress row while the image travels (originals-states §3).
  const saveBarUpload: SaveBarUpload | undefined =
    upload === null
      ? undefined
      : upload.stage === 'processing'
        ? { stage: 'processing' }
        : upload.stage === 'stalled'
          ? {
              stage: 'stalled',
              loaded: upload.loaded,
              total: upload.total,
              onCancel: () => uploadStop.current?.abort('cancel'),
              onRetry: () => uploadStop.current?.abort('retry'),
            }
          : {
              stage: 'sending',
              fileName: upload.fileName,
              loaded: upload.loaded,
              total: upload.total,
              secondsLeft: upload.secondsLeft,
              onCancel: () => uploadStop.current?.abort('cancel'),
            }

  // With unsaved changes, reloading, closing the tab or typing a URL asks the
  // browser's own "Leave site?" (as the page editor, Q81). In-app links (the
  // menu, the breadcrumb, Cancel) are not caught.
  useEffect(() => {
    if (!dirty) return
    const askFirst = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Older Chrome asks only when returnValue is set.
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', askFirst)
    return () => window.removeEventListener('beforeunload', askFirst)
  }, [dirty])

  // The saved title (it doesn't follow the Title field while typing), with the
  // library's fallback.
  const title = artwork?.title || 'Artwork'
  const artworkType = artwork?.artworkType ?? formData.artworkType
  const breadcrumb = (
    <AdminBreadcrumb items={[{ label: 'Artworks', href: backLink }, { label: title }]} />
  )

  if (loading) {
    return (
      <div className={styles.page}>
        {breadcrumb}
        <p className={styles.status}>Loading artwork…</p>
      </div>
    )
  }

  if (error && !artwork) {
    return (
      <div className={styles.page}>
        {breadcrumb}
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      {breadcrumb}
      <AdminPageHeader
        title={title}
        description={
          <span className={styles.meta}>
            <span>{TYPE_LABEL[artworkType] ?? artworkType}</span>
            {artwork && isSellingNow(artwork) && (
              <StatusPill tone="green" shape="tag" dot label="Selling prints" />
            )}
            {artwork?.uniquePiece?.enabled && (
              <OriginalStatusPill view={artwork.uniquePiece} formData={formData} />
            )}
            {artworkType === 'object' && (
              <ObjectSpaceChip
                modelStatus={artwork?.modelStatus}
                hasRawScan={!!artwork?.rawModelUploadedAt}
              />
            )}
          </span>
        }
        actions={
          TYPES_WITH_SIZES.includes(artworkType) && (
            <SegmentedControl
              label="Units for sizes"
              options={UNIT_OPTIONS}
              value={unit}
              onChange={setUnit}
            />
          )
        }
      />
      {/* G3: who else is editing, Take over, the stale-save notice, the on-device draft. */}
      {guard.notices}
      <ReadOnlyScope readOnly={guard.readOnly}>
        <ArtworkEditForm
          key={loadCount}
          readOnly={guard.readOnly}
          variant="page"
          formData={formData}
          artworkId={artworkId}
          imageUrl={displayImageUrl}
          imageDpi={imageDpi}
          originalWidth={originalInfo.width}
          originalHeight={originalInfo.height}
          originalImageUrl={originalInfo.originalImageUrl}
          originalFormat={originalInfo.format}
          originalSizeBytes={originalInfo.sizeBytes}
          original={
            originalInfo.received && originalInfo.width && originalInfo.height
              ? {
                  fileName: originalInfo.fileName,
                  width: originalInfo.width,
                  height: originalInfo.height,
                  sizeBytes: originalInfo.sizeBytes,
                  uploadedAt: originalInfo.uploadedAt,
                  uploadedByName: originalInfo.uploadedByName,
                }
              : null
          }
          artistFirstName={artwork?.user?.name ?? undefined}
          canSendUploadLink={
            !!session &&
            can(sessionRole(session) ?? 'artist', 'original.upload-link') &&
            (isAdmin || !!session.impersonating)
          }
          soundUrl={soundUrl}
          videoUrl={videoUrl}
          exhibitions={exhibitions}
          textRooms={artwork?.textRooms}
          uploading={soundUploading || videoUploading}
          loadingText={videoUploading ? 'Uploading video…' : 'Uploading sound…'}
          saving={saving}
          error={error}
          onFormChange={handleChange}
          onPrintOptionsChange={handlePrintOptionsChange}
          onPrintRecommendationsChange={handlePrintRecommendationsChange}
          onEditionTypeChange={handleEditionTypeChange}
          onVariantsChange={handleVariantsChange}
          isAdmin={isAdmin}
          viewerRole={viewerRole}
          onReadyToSell={handleReadyToSell}
          onUnblock={handleUnblock}
          onUnblockVariant={handleUnblockVariant}
          onReadyToSellVariant={handleReadyToSellVariant}
          onDeleteVariant={handleDeleteVariant}
          onSaveVariant={handleSaveVariant}
          onImageUpload={handleImageUpload}
          onImageRemove={handleRemoveImage}
          onSoundUpload={handleSoundUpload}
          onSoundRemove={handleSoundRemove}
          onVideoUpload={handleVideoUpload}
          onVideoRemove={handleVideoRemove}
          onSubmit={handleSubmit}
          onCancel={() => router.push(backLink)}
          onRichTextReady={handleRichTextReady}
          onVariantsDirtyChange={setVariantsDirty}
          unique={
            artwork?.uniquePiece
              ? {
                  artistId: artwork.userId,
                  view: artwork.uniquePiece,
                  onChange: handleUniqueChange,
                  onViewChange: handleUniqueViewChange,
                  onSave: () => void saveAndStay(),
                  onSend: () => saveAndStay(submitOriginal),
                }
              : undefined
          }
          objectModel={
            artwork?.artworkType === 'object'
              ? {
                  modelStatus: artwork.modelStatus ?? 'none',
                  modelUrl: artwork.modelUrl ?? null,
                  modelSizeBytes: artwork.modelSizeBytes ?? null,
                  modelBoundsCm: artwork.modelBoundsCm ?? null,
                  modelReadyAt: artwork.modelReadyAt ?? null,
                  modelUploadedByName: artwork.modelUploadedByName ?? null,
                  rawScan:
                    artwork.rawModelUploadedAt && artwork.rawModelFileName
                      ? {
                          fileName: artwork.rawModelFileName,
                          sizeBytes: artwork.rawModelSizeBytes ?? 0,
                          triangles: artwork.rawModelTriangles ?? null,
                          uploadedAt: artwork.rawModelUploadedAt,
                          uploadedByName: artwork.rawModelUploadedByName ?? '',
                        }
                      : null,
                }
              : undefined
          }
          onObjectModelChange={({ rawScan, ...model }) =>
            setArtwork((prev) =>
              prev
                ? {
                    ...prev,
                    ...model,
                    ...(rawScan && {
                      rawModelFileName: rawScan.fileName,
                      rawModelSizeBytes: rawScan.sizeBytes,
                      rawModelTriangles: rawScan.triangles,
                      rawModelUploadedAt: rawScan.uploadedAt,
                      rawModelUploadedByName: rawScan.uploadedByName,
                    }),
                  }
                : prev,
            )
          }
        />
      </ReadOnlyScope>
      {artwork && (
        <SaveBar
          form={ARTWORK_EDIT_FORM_ID}
          width="list"
          readOnlyMessage={readOnlyMessage}
          dirty={dirty}
          failed={failed}
          failedMessage={
            halfSaved
              ? 'Not saved: the new image was uploaded, the details were not. Please try again.'
              : undefined
          }
          saving={saving}
          upload={saveBarUpload}
          onCancel={() => router.push(backLink)}
        />
      )}
      {showReadyModal && viewerRole === 'artist' && (
        <StartSellingDialog
          title={formData.title}
          edition={{ kind: 'open', priceEuros: Number(formData.printPriceEuros) || 0 }}
          busy={publishing}
          onConfirm={confirmReadyToSell}
          onCancel={() => setShowReadyModal(false)}
        />
      )}
      {showReadyModal && viewerRole !== 'artist' && (
        <AdminConfirmModal
          title="Mark this artwork as ready to sell?"
          message="Once confirmed, the edition type and variants are locked and the artwork goes on sale. You can’t change the edition type unless an admin unblocks it. Save any pending changes first."
          confirmLabel="Yes, start selling"
          busyLabel="Working…"
          busy={publishing}
          onConfirm={confirmReadyToSell}
          onCancel={() => setShowReadyModal(false)}
        />
      )}
      {readyVariantIndex !== null &&
        viewerRole === 'artist' &&
        formData.limitedVariants[readyVariantIndex] && (
          <StartSellingDialog
            title={formData.title}
            edition={{
              kind: 'limited',
              name: formData.limitedVariants[readyVariantIndex].name,
              widthCm: formData.limitedVariants[readyVariantIndex].widthCm,
              heightCm: formData.limitedVariants[readyVariantIndex].heightCm,
              copies: formData.limitedVariants[readyVariantIndex].editionSize,
              priceEuros: Number(formData.limitedVariants[readyVariantIndex].priceEuros) || 0,
            }}
            busy={publishing}
            onConfirm={confirmReadyToSellVariant}
            onCancel={() => setReadyVariantIndex(null)}
          />
        )}
      {emergencyUnblock && (
        <AdminConfirmModal
          title="Unblock a limited edition?"
          message="Buyers may already own numbered copies of this edition. Change it only in an emergency, and tell the artist."
          cancelLabel="Cancel"
          confirmLabel="Unblock"
          destructive
          focusCancel
          onConfirm={() => {
            const target = emergencyUnblock
            setEmergencyUnblock(null)
            if (target.kind === 'work') void unblockWork()
            else void unblockVariant(target.variantId)
          }}
          onCancel={() => setEmergencyUnblock(null)}
        />
      )}
      {readyVariantIndex !== null && viewerRole !== 'artist' && (
        <AdminConfirmModal
          title="Put this variant on sale?"
          message={`This saves your changes and puts ${
            formData.limitedVariants[readyVariantIndex]?.name?.trim() || 'this variant'
          } on sale as a numbered edition. Its size and edition count are then frozen — only an admin can take it off sale to edit it again.`}
          confirmLabel="Yes, put on sale"
          busyLabel="Working…"
          busy={publishing}
          onConfirm={confirmReadyToSellVariant}
          onCancel={() => setReadyVariantIndex(null)}
        />
      )}
    </div>
  )
}
