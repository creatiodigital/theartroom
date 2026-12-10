/**
 * The GLB contract for an Object's 3D model (docs/objects "The GLB contract", owner Q-O8): the
 * checks a file must pass before it is stored. ONE set of rules, fed with facts gathered in the
 * browser before upload (the Khronos validator, three.js loading and rendering the file) and
 * again on the server after it (the validator, @gltf-transform reading it). Nothing uploads, and
 * nothing is stored, while any row fails.
 *
 * Pure and client-safe: no Node, no three.js, no validator import here.
 */

export const GLB_MAX_BYTES = 30 * 1024 * 1024
const TRIANGLE_WARN = 500_000
const TEXTURE_WARN_PX = 4096
const TEXTURE_FAIL_PX = 8192
/** The base rests on y = 0 and sits centered, within half a centimeter / 1 cm or 2 %. */
const BASE_TOLERANCE_CM = 0.5
const CENTER_TOLERANCE = { cm: 1, ratio: 0.02 }

export type GlbCheckStatus = 'pass' | 'warn' | 'fail'
export type GlbCheckRow = { id: string; label: string; status: GlbCheckStatus; detail: string }

export type GlbValidatorMessage = {
  code: string
  message: string
  severity: number // 0 error · 1 warning · 2 info · 3 hint
  pointer?: string
}

/** What the rules need to know about a file; each side fills what it can measure. */
export type GlbFacts = {
  sizeBytes: number
  /** A binary glTF 2.0 file (header and JSON chunk read). */
  isGlb: boolean
  /** The Khronos validator's issues; null when it could not run (which fails). */
  validator: { errors: number; warnings: number; messages: GlbValidatorMessage[] } | null
  validatorError?: string
  /** Buffers or images that point outside the file. */
  externalUris: string[]
  extensionsUsed: string[]
  triangles: number | null
  textures: { mimeType: string; width: number | null; height: number | null }[]
  /** World-space bounds in meters (1 unit = 1 m); null when there is nothing to draw. */
  bounds: { min: [number, number, number]; max: [number, number, number] } | null
  /** Browser: loaded with the room's loaders and drawn. Server: read by @gltf-transform. */
  opened: { ok: boolean; error?: string; by: 'render' | 'read' }
}

export type BoundsCm = { h: number; w: number; d: number }

const round1 = (n: number) => Math.round(n * 10) / 10

/** The model's size in cm: H = y, W = x, D = z (+Y up, 1 unit = 1 m). */
export function boundsToCm(bounds: GlbFacts['bounds']): BoundsCm | null {
  if (!bounds) return null
  const [x0, y0, z0] = bounds.min
  const [x1, y1, z1] = bounds.max
  return { h: round1((y1 - y0) * 100), w: round1((x1 - x0) * 100), d: round1((z1 - z0) * 100) }
}

const cmText = (b: BoundsCm) => `${b.h} × ${b.w} × ${b.d} cm`

const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`

/**
 * What a validator message means, in plain words, for the codes Objects meet (owner, 2026-11-25:
 * "explain those warnings"). Any other code shows the validator's own message.
 */
const PLAIN_MESSAGE: Record<string, string> = {
  MESH_PRIMITIVE_GENERATED_TANGENT_SPACE:
    'The file has normal maps (fine surface detail) but no stored tangents, the directions those maps need. The 3D room works them out when it loads the model, so it looks right here; other 3D viewers may shade the detail very slightly differently. Fine to upload.',
  KHR_MATERIALS_VOLUME_DOUBLE_SIDED:
    'A glass material is set to double-sided, while glass thickness is meant for one-sided surfaces: the glass may look a little different from the 3D program. Fine to upload.',
  UNUSED_OBJECT: 'The file carries a part nothing uses. Harmless.',
}

/** The validator's messages of one severity, one line per kind: plain words when known, × N. */
function describeMessages(messages: GlbValidatorMessage[]): string {
  const byCode = new Map<string, { message: GlbValidatorMessage; count: number }>()
  for (const m of messages) {
    const seen = byCode.get(m.code)
    if (seen) seen.count += 1
    else byCode.set(m.code, { message: m, count: 1 })
  }
  return [...byCode.values()]
    .slice(0, 3)
    .map(({ message, count }) => {
      const words = PLAIN_MESSAGE[message.code] ?? message.message
      return count > 1 ? `${words} (${count} parts of the model)` : words
    })
    .join(' · ')
}

/** The rows, in reading order. Upload only when none fails (`glbPasses`). */
export function checkGlb(facts: GlbFacts): GlbCheckRow[] {
  const rows: GlbCheckRow[] = []
  const row = (id: string, label: string, status: GlbCheckStatus, detail: string) =>
    rows.push({ id, label, status, detail })

  row(
    'format',
    'One binary .glb',
    facts.isGlb ? 'pass' : 'fail',
    facts.isGlb ? 'glTF 2.0, binary' : 'Not a binary glTF 2.0 file (.glb)',
  )

  row(
    'size',
    'File size',
    facts.sizeBytes > GLB_MAX_BYTES ? 'fail' : 'pass',
    facts.sizeBytes > GLB_MAX_BYTES
      ? `${megabytes(facts.sizeBytes)}: at most ${megabytes(GLB_MAX_BYTES)}`
      : megabytes(facts.sizeBytes),
  )

  if (!facts.validator) {
    row(
      'validator',
      'glTF validator',
      'fail',
      `Could not run: ${facts.validatorError ?? 'unknown error'}`,
    )
  } else {
    const errors = facts.validator.messages.filter((m) => m.severity === 0)
    const warnings = facts.validator.messages.filter((m) => m.severity === 1)
    if (facts.validator.errors > 0) {
      row('validator', 'glTF validator', 'fail', describeMessages(errors))
    } else if (facts.validator.warnings > 0) {
      row('validator', 'glTF validator', 'warn', describeMessages(warnings))
    } else {
      row('validator', 'glTF validator', 'pass', 'No errors or warnings')
    }
  }

  row(
    'opened',
    facts.opened.by === 'render' ? 'Opens and renders' : 'Reads cleanly',
    facts.opened.ok ? 'pass' : 'fail',
    facts.opened.ok
      ? facts.opened.by === 'render'
        ? 'Loaded with the 3D room’s loaders and drawn'
        : 'Read and decoded on the server'
      : (facts.opened.error ?? 'It could not be opened'),
  )

  row(
    'embedded',
    'Everything inside the file',
    facts.externalUris.length ? 'fail' : 'pass',
    facts.externalUris.length
      ? `Points outside the file: ${facts.externalUris.slice(0, 3).join(', ')}`
      : 'Geometry and textures embedded',
  )

  const quantized = facts.extensionsUsed.includes('KHR_mesh_quantization')
  row(
    'quantization',
    'Not quantized',
    quantized ? 'fail' : 'pass',
    quantized
      ? 'Uses KHR_mesh_quantization: export again without quantizing'
      : 'Full-precision geometry',
  )

  const meshopt = facts.extensionsUsed.includes('EXT_meshopt_compression')
  row(
    'compression',
    'meshopt compression',
    meshopt ? 'pass' : 'warn',
    meshopt ? 'Compressed with meshopt' : 'Not compressed: a larger download',
  )

  if (facts.textures.length === 0) {
    row('textures', 'Textures', 'warn', 'No textures: the AO is expected baked into them')
  } else {
    const largest = Math.max(...facts.textures.map((t) => Math.max(t.width ?? 0, t.height ?? 0)))
    const formats = [
      ...new Set(facts.textures.map((t) => t.mimeType.replace('image/', '').toUpperCase())),
    ]
    const otherFormat = facts.textures.some(
      (t) => t.mimeType !== 'image/webp' && t.mimeType !== 'image/ktx2',
    )
    const line = `${facts.textures.length} · up to ${largest || '?'} px · ${formats.join(', ')}`
    if (largest > TEXTURE_FAIL_PX) {
      row('textures', 'Textures', 'fail', `${line}: at most ${TEXTURE_FAIL_PX} px`)
    } else if (largest > TEXTURE_WARN_PX || otherFormat) {
      row(
        'textures',
        'Textures',
        'warn',
        `${line}${largest > TEXTURE_WARN_PX ? `: above ${TEXTURE_WARN_PX} px` : ''}${
          otherFormat ? ': WebP or KTX2 expected' : ''
        }`,
      )
    } else {
      row('textures', 'Textures', 'pass', line)
    }
  }

  if (facts.triangles === null) {
    row('triangles', 'Triangles', 'warn', 'Not counted')
  } else {
    row(
      'triangles',
      'Triangles',
      facts.triangles > TRIANGLE_WARN ? 'warn' : 'pass',
      `${facts.triangles.toLocaleString('en-US')}${
        facts.triangles > TRIANGLE_WARN
          ? `: heavy for phones (above ${TRIANGLE_WARN.toLocaleString('en-US')})`
          : ''
      }`,
    )
  }

  const cm = boundsToCm(facts.bounds)
  if (!cm || !facts.bounds) {
    row('realSize', 'Model size', 'fail', 'Nothing to draw: no geometry found')
  } else {
    const largest = Math.max(cm.h, cm.w, cm.d)
    const odd = largest < 1 || largest > 2000
    row(
      'realSize',
      'Model size',
      odd ? 'warn' : 'pass',
      odd ? `${cmText(cm)}: check the scale (1 unit = 1 m)` : cmText(cm),
    )

    const baseCm = round1(facts.bounds.min[1] * 100)
    row(
      'base',
      'Base on the floor',
      Math.abs(baseCm) <= BASE_TOLERANCE_CM ? 'pass' : 'warn',
      Math.abs(baseCm) <= BASE_TOLERANCE_CM
        ? 'Rests on y = 0'
        : `The lowest point is at y = ${baseCm} cm: it should rest on y = 0`,
    )

    const cx = ((facts.bounds.min[0] + facts.bounds.max[0]) / 2) * 100
    const cz = ((facts.bounds.min[2] + facts.bounds.max[2]) / 2) * 100
    const off = (center: number, side: number) =>
      Math.abs(center) > Math.max(CENTER_TOLERANCE.cm, CENTER_TOLERANCE.ratio * side)
    const offCenter = off(cx, cm.w) || off(cz, cm.d)
    row(
      'center',
      'Origin at the center of the base',
      offCenter ? 'warn' : 'pass',
      offCenter
        ? `The base's center is ${round1(cx)} cm, ${round1(cz)} cm off the origin (x, z)`
        : 'Centered',
    )
  }

  return rows
}

export const glbPasses = (rows: GlbCheckRow[]) => rows.every((r) => r.status !== 'fail')

// ── Reading a .glb ─────────────────────────────────────────────────────────────

type GltfJson = {
  asset?: { version?: string }
  buffers?: { uri?: string }[]
  images?: { uri?: string; mimeType?: string }[]
  extensionsUsed?: string[]
  accessors?: { count?: number }[]
  meshes?: { primitives?: { mode?: number; indices?: number; attributes?: { POSITION?: number } }[] }[]
}

const GLB_MAGIC = 0x46546c67 // "glTF"
const GLB_JSON_CHUNK = 0x4e4f534a // "JSON"
/** The header plus the first chunk's own header. */
export const GLB_HEADER_BYTES = 20

/**
 * A binary glTF 2.0's first 20 bytes: the length the file declares and its JSON chunk's length.
 * Null when they aren't a .glb (magic "glTF", version 2, a JSON first chunk). Enough to judge a
 * large file without reading it all (a raw scan, docs/gallerists G4).
 */
export function readGlbHeader(bytes: Uint8Array): { length: number; jsonLength: number } | null {
  if (bytes.byteLength < GLB_HEADER_BYTES) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(0, true) !== GLB_MAGIC || view.getUint32(4, true) !== 2) return null
  if (view.getUint32(16, true) !== GLB_JSON_CHUNK) return null
  return { length: view.getUint32(8, true), jsonLength: view.getUint32(12, true) }
}

/** The JSON chunk's text, parsed; null when it isn't JSON. */
export function parseGlbJson(chunk: Uint8Array): GltfJson | null {
  try {
    const json = JSON.parse(new TextDecoder().decode(chunk)) as unknown
    return json && typeof json === 'object' ? (json as GltfJson) : null
  } catch {
    return null
  }
}

/**
 * Triangles in the file's meshes, from its JSON alone (no geometry read): per primitive, the
 * index (or position) count; triangle lists, strips and fans; points and lines count none. A mesh
 * used by several nodes counts once. Null when the file has no meshes.
 */
export function glbTriangleCount(json: GltfJson): number | null {
  if (!json.meshes?.length) return null
  const accessors = json.accessors ?? []
  let total = 0
  for (const mesh of json.meshes) {
    for (const primitive of mesh.primitives ?? []) {
      const accessorIndex = primitive.indices ?? primitive.attributes?.POSITION
      const count = accessorIndex === undefined ? 0 : (accessors[accessorIndex]?.count ?? 0)
      const mode = primitive.mode ?? 4
      if (mode === 4) total += Math.floor(count / 3)
      else if (mode === 5 || mode === 6) total += Math.max(0, count - 2)
    }
  }
  return total
}

/**
 * The JSON chunk of a binary glTF, after checking its header (magic "glTF", version 2, the
 * declared length, a JSON first chunk). Null when the bytes are not a .glb.
 */
export function readGlbJson(bytes: Uint8Array): GltfJson | null {
  const header = readGlbHeader(bytes)
  if (!header || header.length !== bytes.byteLength) return null
  if (GLB_HEADER_BYTES + header.jsonLength > bytes.byteLength) return null
  return parseGlbJson(bytes.subarray(GLB_HEADER_BYTES, GLB_HEADER_BYTES + header.jsonLength))
}

/** Buffers and images that load from outside the file (data: URIs count too: not "embedded"). */
export const externalUrisOf = (json: GltfJson): string[] =>
  [...(json.buffers ?? []), ...(json.images ?? [])]
    .map((item) => item.uri)
    .filter((uri): uri is string => typeof uri === 'string')
    .map((uri) => (uri.startsWith('data:') ? 'an inline data URI' : uri))

/** The validator report's parts the rules read (its JS API returns a plain object). */
export type ValidatorReport = {
  issues: { numErrors: number; numWarnings: number; messages: GlbValidatorMessage[] }
  info?: {
    extensionsUsed?: string[]
    totalTriangleCount?: number
    resources?: {
      pointer: string
      mimeType?: string
      image?: { width?: number; height?: number }
    }[]
  }
}

/** The validator's part of the facts: its issues, triangles, extensions and image sizes. */
export function validatorFacts(report: ValidatorReport) {
  const images = (report.info?.resources ?? []).filter((r) => r.pointer.startsWith('/images/'))
  return {
    validator: {
      errors: report.issues.numErrors,
      warnings: report.issues.numWarnings,
      messages: report.issues.messages,
    },
    triangles: report.info?.totalTriangleCount ?? null,
    extensionsUsed: report.info?.extensionsUsed ?? [],
    textures: images.map((r) => ({
      mimeType: r.mimeType ?? 'unknown',
      width: r.image?.width ?? null,
      height: r.image?.height ?? null,
    })),
  }
}
