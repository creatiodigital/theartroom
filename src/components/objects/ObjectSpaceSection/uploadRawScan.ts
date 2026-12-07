import { readGlbHeader, GLB_HEADER_BYTES } from '@/lib/objects/glb'
import { RAW_SCAN_MAX_BYTES, rawScanFileName, type RawScanInfo } from '@/lib/objects/rawScan'

const NOT_GLB = 'This isn’t a binary glTF (.glb) file.'

/** What the browser can tell before anything is sent; null = looks fine. */
export async function rawScanProblem(file: File): Promise<string | null> {
  if (!rawScanFileName(file.name)) return 'Choose a .glb file.'
  if (file.size > RAW_SCAN_MAX_BYTES) {
    return `The scan is too large: at most ${RAW_SCAN_MAX_BYTES / (1024 * 1024)} MB.`
  }
  const header = readGlbHeader(
    new Uint8Array(await file.slice(0, GLB_HEADER_BYTES).arrayBuffer()),
  )
  return header && header.length === file.size ? null : NOT_GLB
}

const errorOf = async (response: Response, fallback: string) => {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null
  return new Error(typeof body?.error === 'string' ? body.error : fallback)
}

/**
 * A raw 3D scan (docs/gallerists G4): straight to the private bucket with a presigned PUT (a scan
 * is far beyond a serverless body), then the server reads what arrived and stores its facts.
 * `onProgress` gets 0–1 while the file travels.
 */
export async function uploadRawScan(
  artworkId: string,
  file: File,
  onProgress: (share: number) => void,
): Promise<RawScanInfo> {
  const route = `/api/artworks/${artworkId}/raw-model`
  const post = (body: object) =>
    fetch(route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

  const started = await post({ type: 'request-upload', fileName: file.name, fileSize: file.size })
  if (!started.ok) throw await errorOf(started, 'The upload could not start.')
  const { presignedUrl, key } = (await started.json()) as { presignedUrl: string; key: string }

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', presignedUrl)
    xhr.setRequestHeader('Content-Type', 'model/gltf-binary')
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total)
    }
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error('The upload failed. Please try again.'))
    xhr.onerror = () =>
      reject(new Error('The upload failed. Check the connection and try again.'))
    xhr.send(file)
  })

  const completed = await post({ type: 'complete', key, fileName: file.name })
  if (!completed.ok) throw await errorOf(completed, 'The scan could not be saved.')
  return ((await completed.json()) as { scan: RawScanInfo }).scan
}

/** The admin's Download raw scan: a signed 5-minute link, logged by the server first. */
export async function downloadRawScan(artworkId: string): Promise<void> {
  const response = await fetch(`/api/artworks/${artworkId}/raw-model`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'download' }),
  })
  if (!response.ok) throw await errorOf(response, 'The download could not start.')
  const { url } = (await response.json()) as { url: string }
  window.location.assign(url)
}
