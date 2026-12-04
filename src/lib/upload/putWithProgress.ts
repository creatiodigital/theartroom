/**
 * A presigned PUT straight to storage that reports its progress (docs/gallerists Q-G17): fetch
 * can't tell how much of a body has gone, XMLHttpRequest can. Client only.
 *
 * - `onProgress(loaded, total)` while the file travels.
 * - `onStall(true)` after `stallMs` with no new bytes (storage blocked by the network, say), and
 *   `onStall(false)` if bytes move again; the upload itself keeps trying until it's stopped.
 * - `signal`: the page stops it (Cancel upload, Try again); the promise then rejects with
 *   `UploadStopped`, whose `reason` is the one given to `abort()`.
 *
 * Resolves with storage's answer as a fetch `Response` (status and body), so a refusal reads like
 * any other (`describeUploadFailure(response, 'storage')`); a network failure rejects with a
 * `TypeError`, as fetch does.
 */

export const UPLOAD_STALL_MS = 30_000

export class UploadStopped extends Error {
  constructor(readonly reason: unknown) {
    super('The upload was stopped.')
    this.name = 'UploadStopped'
  }
}

type Options = {
  contentType: string
  signal?: AbortSignal
  onProgress?: (loaded: number, total: number) => void
  stallMs?: number
  onStall?: (stalled: boolean) => void
}

export function putWithProgress(
  url: string,
  file: Blob,
  { contentType, signal, onProgress, stallMs = UPLOAD_STALL_MS, onStall }: Options,
): Promise<Response> {
  return new Promise<Response>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new UploadStopped(signal.reason))
      return
    }
    const xhr = new XMLHttpRequest()
    let loaded = 0
    let stalled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const watch = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        stalled = true
        onStall?.(true)
      }, stallMs)
    }
    const finish = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
    }
    const stop = () => xhr.abort()

    xhr.open('PUT', url)
    xhr.setRequestHeader('Content-Type', contentType)
    xhr.upload.onprogress = (event) => {
      const total = event.lengthComputable ? event.total : file.size
      if (event.loaded > loaded) {
        loaded = event.loaded
        if (stalled) {
          stalled = false
          onStall?.(false)
        }
        // Everything is sent: what's left is storage's answer, not bytes to wait for.
        if (loaded >= total) clearTimeout(timer)
        else watch()
      }
      onProgress?.(event.loaded, total)
    }
    xhr.onload = () => {
      finish()
      if (xhr.status < 200) {
        reject(new TypeError('The file could not reach storage.'))
        return
      }
      resolve(
        new Response(xhr.responseText || null, {
          status: xhr.status,
          headers: { 'Content-Type': xhr.getResponseHeader('Content-Type') ?? 'text/plain' },
        }),
      )
    }
    xhr.onerror = () => {
      finish()
      reject(new TypeError('The file could not reach storage.'))
    }
    xhr.onabort = () => {
      finish()
      reject(new UploadStopped(signal?.reason))
    }
    signal?.addEventListener('abort', stop)
    watch()
    xhr.send(file)
  })
}
