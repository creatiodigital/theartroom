'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useDispatch, useSelector, useStore } from 'react-redux'
import { ArrowsClockwise, Trash, Warning, Waveform } from '@phosphor-icons/react'

import {
  InfoLine,
  PanelCard,
  SliderRow,
  SwitchRow,
  ToolPanel,
  useSaveTracking,
  useSavedMoment,
} from '@/components/editorChrome'
import { Button } from '@/components/ui/Button'
import { ConfirmModal } from '@/components/ui/ConfirmModal'
import {
  SOUND_CREDIT_MAX,
  SOUND_CREDIT_NEEDED,
  SOUND_FADE_IN_MAX,
  SOUND_TRANSCRIPT_MAX,
  soundSettingsOf,
  type ExhibitionSound,
  type SoundRefusal,
  type SoundSettings,
} from '@/lib/exhibitionSound'
import { hideSoundPanel } from '@/redux/slices/dashboardSlice'
import { setExhibitionField } from '@/redux/slices/exhibitionSlice'
import type { RootState } from '@/redux/store'

import { SoundPreview } from './SoundPreview'
import { SoundUpload } from './SoundUpload'
import { SoundRefused, uploadSound } from './uploadSound'

import styles from './SoundPanel.module.scss'

const ACCEPT = '.mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a'

/**
 * Exhibition sound (docs/background-sound BS2): one file for the whole room. Not a sound work.
 * The file is kept as soon as it's uploaded or removed; its settings with Save.
 */
const SoundPanel = () => {
  const dispatch = useDispatch()
  const store = useStore<RootState>()
  const creditId = useId()
  const transcriptId = useId()

  const exhibitionId = useSelector((state: RootState) => state.exhibition.id)
  // The editor has the whole record (types/exhibition.ts).
  const sound = useSelector(
    (state: RootState) => state.exhibition.exhibitionSound as ExhibitionSound | null | undefined,
  )

  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useSavedMoment()
  const saveTrack = useSaveTracking(exhibitionId ? `${exhibitionId}:sound` : null)

  // The next file's, first or another one: each needs its own (SoundUpload).
  const [rights, setRights] = useState(false)
  const [newCredit, setNewCredit] = useState('')
  const [replacing, setReplacing] = useState(false)
  // Said only once Save is pressed, and until a credit is written.
  const [creditMissing, setCreditMissing] = useState(false)
  const [upload, setUpload] = useState<{ name: string; share: number } | null>(null)
  const [refusal, setRefusal] = useState<SoundRefusal | null>(null)
  const [confirmingRemove, setConfirmingRemove] = useState(false)
  const [removing, setRemoving] = useState(false)

  const fileRef = useRef<HTMLInputElement>(null)
  const creditRef = useRef<HTMLInputElement>(null)
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])

  const keep = (value: ExhibitionSound | null) =>
    dispatch(setExhibitionField({ field: 'exhibitionSound', value }))

  const set = (change: Partial<SoundSettings>) => {
    if (!sound) return
    keep({ ...sound, ...change })
    setSaved(false)
    saveTrack.edited()
  }

  const choose = () => fileRef.current?.click()

  const handleFile = async (file: File) => {
    if (!exhibitionId) return
    const controller = new AbortController()
    running.current = controller
    setRefusal(null)
    setUpload({ name: file.name, share: 0 })
    try {
      const uploaded = await uploadSound(exhibitionId, file, {
        rights,
        credit: newCredit,
        signal: controller.signal,
        onProgress: (share) => setUpload({ name: file.name, share }),
      })
      // Finished after the panel closed, or over settings not saved yet: those stay, but its credit
      // is the file's own.
      const { exhibition } = store.getState()
      if (exhibition.id !== exhibitionId) return
      keep(
        exhibition.exhibitionSound
          ? {
              ...uploaded,
              ...soundSettingsOf(exhibition.exhibitionSound),
              credit: uploaded.credit,
            }
          : uploaded,
      )
      setReplacing(false)
      setRights(false)
      setNewCredit('')
      setCreditMissing(false)
    } catch (error) {
      if (error instanceof SoundRefused) setRefusal(error.refusal)
    } finally {
      if (running.current === controller) {
        running.current = null
        setUpload(null)
      }
    }
  }

  const startReplacing = () => {
    setRefusal(null)
    setRights(false)
    setNewCredit(sound?.credit ?? '')
    setReplacing(true)
  }

  const keepCurrent = () => {
    setRefusal(null)
    setReplacing(false)
  }

  const handleRemove = async () => {
    if (!exhibitionId) return
    setRemoving(true)
    setRefusal(null)
    try {
      const response = await fetch(`/api/exhibitions/${exhibitionId}/background-sound`, {
        method: 'DELETE',
      })
      if (!response.ok) throw new Error(`Remove refused (${response.status})`)
      keep(null)
      setNewCredit('')
      // Its settings went with it: nothing left to save.
      saveTrack.finished(saveTrack.started(), true)
    } catch (error) {
      console.error('Failed to remove the exhibition sound:', error)
      setRefusal({ error: 'The sound could not be removed.', help: 'Please try again.' })
    } finally {
      setRemoving(false)
      setConfirmingRemove(false)
    }
  }

  const handleSave = async () => {
    if (!exhibitionId || !sound) return
    if (!sound.credit?.trim()) {
      setCreditMissing(true)
      creditRef.current?.focus()
      return
    }
    setSaving(true)
    const sentAt = saveTrack.started()
    try {
      const response = await fetch(`/api/exhibitions/${exhibitionId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ exhibitionSound: soundSettingsOf(sound) }),
      })
      if (response.ok) setSaved(true)
      saveTrack.finished(sentAt, response.ok)
    } catch (error) {
      console.error('Failed to save the exhibition sound:', error)
      saveTrack.finished(sentAt, false)
    } finally {
      setSaving(false)
    }
  }

  const refused = refusal && !upload && (
    <div role="alert" className={styles.refused}>
      <Warning size={18} aria-hidden className={styles.refusedIcon} />
      <span className={styles.refusedText}>
        <b>{refusal.error}</b>
        {refusal.help && <span>{refusal.help}</span>}
      </span>
    </div>
  )

  return (
    <>
      <ToolPanel
        title="Exhibition sound"
        description="Music, a voice, ambient sound: heard everywhere in the room."
        icon={Waveform}
        tint="sound"
        help="sound"
        onClose={() => dispatch(hideSoundPanel())}
        save={
          sound && !upload && !replacing
            ? { saving, saved, onSave: handleSave, status: saveTrack.status }
            : undefined
        }
      >
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT}
          aria-label="Sound file"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            // So the same file can be chosen again after a refusal.
            event.target.value = ''
            if (file) void handleFile(file)
          }}
        />

        {upload ? (
          <PanelCard level="card">
            <div className={styles.uploading}>
              <span className={styles.uploadHead}>
                <span className={styles.fileName}>{upload.name}</span>
                <span className={styles.percent}>{Math.floor(upload.share * 100)}%</span>
              </span>
              <span
                className={styles.bar}
                role="progressbar"
                aria-label="Upload"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.floor(upload.share * 100)}
              >
                <span className={styles.barFill} style={{ width: `${upload.share * 100}%` }} />
              </span>
              <span className={styles.note}>
                {upload.share < 1 ? 'Uploading…' : 'Checking the file…'}
              </span>
            </div>
            {upload.share < 1 && (
              <Button
                variant="bare"
                font="dashboard"
                className={styles.outline}
                onClick={() => running.current?.abort()}
              >
                Cancel
              </Button>
            )}
          </PanelCard>
        ) : sound && !replacing ? (
          <>
            <PanelCard level="card">
              {refused}
              <SoundPreview key={sound.url} sound={sound} />
              <div className={styles.buttons}>
                <Button
                  variant="bare"
                  font="dashboard"
                  className={styles.outline}
                  onClick={startReplacing}
                >
                  <ArrowsClockwise size={16} aria-hidden />
                  Replace
                </Button>
                <Button
                  variant="bare"
                  font="dashboard"
                  className={styles.remove}
                  onClick={() => setConfirmingRemove(true)}
                >
                  <Trash size={16} aria-hidden />
                  Remove…
                </Button>
              </div>
            </PanelCard>

            <PanelCard level="card">
              <SliderRow
                label="Volume"
                value={`${Math.round(sound.volume * 100)}%`}
                sliderValue={Math.round(sound.volume * 100)}
                min={0}
                max={100}
                step={1}
                onChange={(value) => set({ volume: value / 100 })}
                ends={['Quiet', 'Loud']}
              />
              <SwitchRow
                title="Loop"
                line={sound.loop ? 'Starts again when it ends' : 'Plays once'}
                checked={sound.loop}
                onChange={(event) => set({ loop: event.target.checked })}
              />
              <SliderRow
                label="Fade in"
                value={`${sound.fadeInSec} s`}
                sliderValue={sound.fadeInSec}
                min={0}
                max={SOUND_FADE_IN_MAX}
                step={1}
                onChange={(value) => set({ fadeInSec: value })}
              />
              <SwitchRow
                title="Quieter during works"
                line="Lowers to a quarter while a work’s sound or video plays"
                checked={sound.duckDuringWorks}
                onChange={(event) => set({ duckDuringWorks: event.target.checked })}
              />
            </PanelCard>

            <PanelCard level="card">
              <div className={styles.field}>
                <label htmlFor={creditId} className={styles.label}>
                  Credit
                </label>
                <input
                  ref={creditRef}
                  id={creditId}
                  type="text"
                  className={styles.input}
                  value={sound.credit ?? ''}
                  maxLength={SOUND_CREDIT_MAX}
                  aria-invalid={creditMissing}
                  aria-describedby={`${creditId}-note`}
                  onChange={(event) => {
                    if (event.target.value.trim()) setCreditMissing(false)
                    set({ credit: event.target.value })
                  }}
                />
                <span
                  id={`${creditId}-note`}
                  className={creditMissing ? styles.fieldError : styles.note}
                  role={creditMissing ? 'alert' : undefined}
                >
                  {creditMissing ? SOUND_CREDIT_NEEDED.error : 'Shown to visitors with the sound.'}
                </span>
              </div>
              <div className={styles.field}>
                <label htmlFor={transcriptId} className={styles.label}>
                  Transcript <span className={styles.optional}>(optional, for a voice)</span>
                </label>
                <textarea
                  id={transcriptId}
                  className={styles.textarea}
                  value={sound.transcript ?? ''}
                  maxLength={SOUND_TRANSCRIPT_MAX}
                  placeholder="What the voice says, for visitors who can’t listen."
                  aria-describedby={`${transcriptId}-note`}
                  onChange={(event) => set({ transcript: event.target.value })}
                />
                <span id={`${transcriptId}-note`} className={styles.note}>
                  Shown in About this exhibition.
                </span>
              </div>
            </PanelCard>

            <InfoLine>Visitors start with it off and turn it on themselves.</InfoLine>
          </>
        ) : (
          <>
            <SoundUpload
              rights={rights}
              onRights={setRights}
              credit={newCredit}
              onCredit={setNewCredit}
              onChoose={choose}
              refused={refused}
              onKeep={sound ? keepCurrent : undefined}
            />

            <InfoLine>Music or ambient sound: made to loop. A voice: turn Loop off.</InfoLine>
            <InfoLine>Visitors start with it off and turn it on themselves.</InfoLine>
          </>
        )}
      </ToolPanel>

      {confirmingRemove && (
        <ConfirmModal
          title="Remove the exhibition sound?"
          message="Visitors won’t hear it once you publish."
          confirmLabel="Remove"
          destructive
          busy={removing}
          onConfirm={handleRemove}
          onCancel={() => setConfirmingRemove(false)}
        />
      )}
    </>
  )
}

export default SoundPanel
