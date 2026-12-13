'use client'

import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useTexture } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { Box3, Shape, SRGBColorSpace, Vector3, type Group } from 'three'

import {
  framedDistance,
  useModel,
  ViewerStage,
  type Start,
} from '@/components/objects/ModelViewer/ModelViewer'

import type { PieceIn3D } from './pieceIn3D'

/**
 * An original in 3D (docs/unique-sales UQ6, owner 13 Dec: every piece has a 3D view): alone, to turn
 * it, or at its real size on a wall (or a floor) beside a person. A painting is built here from its
 * picture and its measurements; an Object is its own model. Import it with next/dynamic (./index).
 */
export type PieceViewerProps = {
  piece: PieceIn3D
  /** On a wall or a floor, beside a person. */
  inRoom?: boolean
  resetKey?: number
  className?: string
  onError: () => void
}

/** A painting is met from the front, a little to the side so its depth shows. */
const FLAT_START: Start = [1.1, 0.35, 3]
/** Across the room, at eye height. */
const ROOM_START: Start = [0.7, 0.15, 4]
/** An Object from a little higher, so its plinth doesn't hide its foot. */
const MODEL_ROOM_START: Start = [0.7, 0.7, 4]
/** Never behind the wall, or under the floor. */
const ROOM_TURN = { minAzimuthAngle: -1.1, maxAzimuthAngle: 1.1, maxPolarAngle: Math.PI / 2 }

/** Where a picture's center hangs (m): the gallery's eye line. */
const EYE_LINE_M = 1.5
const PERSON_M = 1.7
const GAP_M = 0.35
/** An Object smaller than this (m) stands on a plinth that brings it up to the eye; a wider one,
 *  a bench, stands on the floor. */
const ON_A_PLINTH_UNDER_M = { height: 1, width: 0.8 }
/** The plinth's edge round the Object (m). */
const PLINTH_EDGE_M = 0.05
const PLINTH_TOP_M = 1
/** A sheet of paper still needs an edge to be drawn (m). */
const THINNEST_M = 0.002

const CANVAS = '#f3f0e9'
/** A frame's real color isn't known: a plain wood, and the page says so. */
const FRAME = '#b9a98f'
const WALL = '#f4f3f0'
const FLOOR = '#d9d5cd'
const PLINTH = '#e4e1da'
const PERSON = '#c3c0ba'

const toMeters = (cm: number) => cm / 100

/** Reports how near the zoom may go once its contents are there. */
function Framed({
  framedRef,
  children,
}: {
  framedRef: { current: number | null }
  children: ReactNode
}) {
  const group = useRef<Group>(null)
  const camera = useThree((state) => state.camera)
  useEffect(() => {
    if (group.current) framedRef.current = framedDistance(group.current, camera)
  }, [camera, framedRef])
  return <group ref={group}>{children}</group>
}

/** The picture on its canvas or paper, in its frame when it has one. Centered, its back at z = 0. */
function FlatPiece({ piece }: { piece: Extract<PieceIn3D, { kind: 'flat' }> }) {
  const texture = useTexture(piece.imageUrl, (loaded) => {
    loaded.colorSpace = SRGBColorSpace
    loaded.anisotropy = 8
  })
  const [w, h] = [toMeters(piece.widthCm), toMeters(piece.heightCm)]
  const d = Math.max(THINNEST_M, toMeters(piece.depthCm ?? 0))
  // The whole picture inside the work's own shape: never stretched, never cut.
  const image = texture.image as { width: number; height: number }
  const ratio = image.width / image.height
  const [imageW, imageH] = ratio > w / h ? [w, w / ratio] : [h * ratio, h]

  const frame = piece.framed && {
    w: toMeters(piece.framed.widthCm),
    h: toMeters(piece.framed.heightCm),
    d: Math.max(d, toMeters(piece.framed.depthCm ?? 0)),
  }
  const side = frame && Math.max(0, (frame.w - w) / 2)
  const top = frame && Math.max(0, (frame.h - h) / 2)
  // Framed, the picture sits just behind the frame's front edge.
  const face = frame ? Math.max(d, frame.d - 0.005) : d

  return (
    <group>
      <mesh position={[0, 0, face - d / 2]} castShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial color={CANVAS} roughness={0.95} />
      </mesh>
      {/* Its own colors, untouched by the light or the tone mapping. */}
      <mesh position={[0, 0, face + 0.0005]}>
        <planeGeometry args={[imageW, imageH]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      {frame &&
        (
          [
            [0, (h + top!) / 2, frame.w, top!],
            [0, -(h + top!) / 2, frame.w, top!],
            [(w + side!) / 2, 0, side!, h],
            [-(w + side!) / 2, 0, side!, h],
          ] as const
        )
          .filter(([, , width, height]) => width > 0 && height > 0)
          .map(([x, y, width, height]) => (
            <mesh key={`${x},${y}`} position={[x, y, frame.d / 2]} castShadow>
              <boxGeometry args={[width, height, frame.d]} />
              <meshStandardMaterial color={FRAME} roughness={0.7} />
            </mesh>
          ))}
    </group>
  )
}

/** A plain standing figure, 1.70 m: only there to compare with. */
function Person({ x }: { x: number }) {
  const shape = useMemo(() => {
    const body = new Shape()
    body.moveTo(-0.14, 0)
    body.lineTo(-0.02, 0)
    body.lineTo(0, 0.72)
    body.lineTo(0.02, 0)
    body.lineTo(0.14, 0)
    body.lineTo(0.16, 0.82)
    body.quadraticCurveTo(0.17, 1.0, 0.18, 0.78)
    body.quadraticCurveTo(0.22, 0.7, 0.25, 0.78)
    body.lineTo(0.235, 1.28)
    body.quadraticCurveTo(0.22, 1.42, 0.06, 1.44)
    body.lineTo(-0.06, 1.44)
    body.quadraticCurveTo(-0.22, 1.42, -0.235, 1.28)
    body.lineTo(-0.25, 0.78)
    body.quadraticCurveTo(-0.22, 0.7, -0.18, 0.78)
    body.quadraticCurveTo(-0.17, 1.0, -0.16, 0.82)
    body.closePath()
    return body
  }, [])
  return (
    <group position={[x, 0, 0.01]}>
      <mesh>
        <shapeGeometry args={[shape]} />
        <meshBasicMaterial color={PERSON} />
      </mesh>
      <mesh position={[0, PERSON_M - 0.115, 0]} scale={[0.85, 1, 1]}>
        <circleGeometry args={[0.115, 48]} />
        <meshBasicMaterial color={PERSON} />
      </mesh>
    </group>
  )
}

/** The wall and the floor, round what is framed. */
const Walls = () => (
  <group>
    <mesh position={[0, 2.5, -0.001]} receiveShadow>
      <planeGeometry args={[14, 5]} />
      <meshStandardMaterial color={WALL} roughness={1} />
    </mesh>
    <mesh position={[0, 0, 4]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[14, 8]} />
      <meshStandardMaterial color={FLOOR} roughness={0.9} />
    </mesh>
  </group>
)

function FlatInRoom({ piece }: { piece: Extract<PieceIn3D, { kind: 'flat' }> }) {
  const outside = piece.framed ?? piece
  const [w, h] = [toMeters(outside.widthCm), toMeters(outside.heightCm)]
  return (
    <>
      {/* Taller than the eye line allows: it stands just off the floor. */}
      <group position={[0, Math.max(EYE_LINE_M, h / 2 + 0.1), 0]}>
        <FlatPiece piece={piece} />
      </group>
      <Person x={-(w / 2 + GAP_M + 0.25)} />
    </>
  )
}

function ModelInRoom({ url }: { url: string }) {
  const { scene } = useModel(url)
  // A copy: the model itself may be in the other view, and one object can't be in two.
  const { object, size, center, base } = useMemo(() => {
    const copy = scene.clone(true)
    copy.traverse((node) => {
      node.castShadow = true
    })
    const box = new Box3().setFromObject(copy)
    return {
      object: copy,
      size: box.getSize(new Vector3()),
      center: box.getCenter(new Vector3()),
      base: box.min.y,
    }
  }, [scene])
  const plinth =
    size.y < ON_A_PLINTH_UNDER_M.height && Math.max(size.x, size.z) < ON_A_PLINTH_UNDER_M.width
  const floor = plinth ? PLINTH_TOP_M : 0
  const edge = plinth ? PLINTH_EDGE_M * 2 : 0
  const [width, depth] = [size.x + edge, size.z + edge]
  const z = depth / 2 + 0.3
  return (
    <>
      <group position={[-center.x, floor - base, z - center.z]}>
        <primitive object={object} />
      </group>
      {plinth && (
        <mesh position={[0, PLINTH_TOP_M / 2, z]} castShadow receiveShadow>
          <boxGeometry args={[width, PLINTH_TOP_M, depth]} />
          <meshStandardMaterial color={PLINTH} roughness={1} />
        </mesh>
      )}
      <group position={[0, 0, z]}>
        <Person x={-(width / 2 + GAP_M + 0.25)} />
      </group>
    </>
  )
}

function ModelAlone({ url }: { url: string }) {
  return <primitive object={useModel(url).scene} />
}

export default function PieceViewer({
  piece,
  inRoom = false,
  resetKey,
  className,
  onError,
}: PieceViewerProps) {
  const flat = piece.kind === 'flat'
  return (
    <ViewerStage
      tone="light"
      resetKey={resetKey}
      className={className}
      onError={onError}
      {...(inRoom
        ? {
            start: flat ? ROOM_START : MODEL_ROOM_START,
            controls: ROOM_TURN,
            shadows: true,
            around: <Walls />,
          }
        : flat && { start: FLAT_START })}
    >
      {(framedRef) => (
        <Framed framedRef={framedRef}>
          {flat ? (
            inRoom ? (
              <FlatInRoom piece={piece} />
            ) : (
              <FlatPiece piece={piece} />
            )
          ) : inRoom ? (
            <ModelInRoom url={piece.url} />
          ) : (
            <ModelAlone url={piece.url} />
          )}
        </Framed>
      )}
    </ViewerStage>
  )
}
