import {
  SOUND_WRONG_TYPE,
  soundTooBig,
  EXHIBITION_SOUND_MAX_BYTES,
  type ExhibitionSound,
  type SoundRefusal,
} from '@/lib/exhibitionSound'
import { sniffSound } from '@/lib/exhibitionSound/soundFile'
import { UploadStopped, putWithProgress } from '@/lib/upload/putWithProgress'

/** Why the file wasn't taken, and what to do about it, as the panel shows it. */
export class SoundRefused extends Error {
  constructor(readonly refusal: SoundRefusal) {
    super(refusal.error)
    this.name = 'SoundRefused'
  }
}

const NOT_UPLOADED: SoundRefusal = {
  error: 'The file could not be uploaded.',
  help: 'Check your connection and try again.',
}

/** Enough to tell an MP3 or an M4A by its first bytes. */
const HEAD_BYTES = 4096

type Options = {
  /** "I own this sound…" is ticked. */
  rights: boolean
  /** Whose sound it is, for visitors. */
  credit: string
  signal: AbortSignal
  /** 0–1. */
  onProgress: (share: number) => void
}

/**
 * A sound file, from the artist's device to the exhibition's draft (docs/background-sound BS1):
 * checked here first, so a wrong one is refused at once, then by the server, which has the last
 * word. Rejects with `SoundRefused`, or `UploadStopped` when the page stops it.
 */
export async function uploadSound(
  exhibitionId: string,
  file: File,
  { rights, credit, signal, onProgress }: Options,
): Promise<ExhibitionSound> {
  if (file.size > EXHIBITION_SOUND_MAX_BYTES) throw new SoundRefused(soundTooBig(file.size))
  const format = sniffSound(new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer()))
  if (!format) throw new SoundRefused(SOUND_WRONG_TYPE)

  const ask = async <T>(body: Record<string, unknown>): Promise<T> => {
    const response = await fetch(`/api/exhibitions/${exhibitionId}/background-sound`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, rights, credit }),
    })
    const answer = await response.json().catch(() => null)
    if (!response.ok) {
      throw new SoundRefused({
        error: answer?.error ?? NOT_UPLOADED.error,
        help: answer?.help ?? (answer?.error ? '' : NOT_UPLOADED.help),
      })
    }
    return answer as T
  }

  try {
    const { presignedUrl, key, contentType } = await ask<{
      presignedUrl: string
      key: string
      contentType: string
    }>({ type: 'request-upload', format, fileSize: file.size })

    const stored = await putWithProgress(presignedUrl, file, {
      contentType,
      signal,
      onProgress: (loaded, total) => onProgress(total > 0 ? loaded / total : 0),
    })
    if (!stored.ok) throw new SoundRefused(NOT_UPLOADED)
    if (signal.aborted) throw new UploadStopped(signal.reason)

    const { sound } = await ask<{ sound: ExhibitionSound }>({
      type: 'complete',
      key,
      fileName: file.name,
    })
    return sound
  } catch (error) {
    if (error instanceof SoundRefused || error instanceof UploadStopped) throw error
    // The network, not the file.
    throw new SoundRefused(NOT_UPLOADED)
  }
}
