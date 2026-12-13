import type { PieceSize } from '@/lib/uniqueSales/publicOriginal'

type Measured = { widthCm: number; heightCm: number; depthCm: number | null }

/** What the 3D views are drawn from: an Object's model, or a picture with its measurements. */
export type PieceIn3D =
  | { kind: 'model'; url: string }
  | ({ kind: 'flat'; imageUrl: string; framed: Measured | null } & Measured)

const measured = (size: PieceSize | null): Measured | null =>
  size?.widthCm && size.heightCm
    ? { widthCm: size.widthCm, heightCm: size.heightCm, depthCm: size.depthCm }
    : null

/** Null when there is nothing to draw it from: an Object whose model isn't ready, no size. */
export function pieceIn3D({
  isObject,
  modelUrl,
  imageUrl,
  size,
  framed,
}: {
  isObject: boolean
  modelUrl: string | null
  imageUrl: string | null
  size: PieceSize
  framed: PieceSize | null
}): PieceIn3D | null {
  if (isObject) return modelUrl ? { kind: 'model', url: modelUrl } : null
  const work = measured(size)
  return work && imageUrl ? { kind: 'flat', imageUrl, framed: measured(framed), ...work } : null
}
