'use client'

import { useId, type CSSProperties, type ReactNode } from 'react'

import { formatObjectSize } from '@/lib/units/format'
import { useUnits } from '@/lib/units/UnitsProvider'
import type { PieceSize } from '@/lib/uniqueSales/publicOriginal'

import styles from './RealSize.module.scss'

/** The largest the piece is drawn, in the drawing's own units (1 unit = 1 px on a wide screen). */
const MAX_W = 300
const MAX_H = 320
/** Room round it for the arrows and their labels. */
const SIDE = 100
const TOP = 46
/** Nothing is drawn thinner than this: a sheet of paper still shows. */
const HAIRLINE = 1.5

type Line = { x1: number; y1: number; x2: number; y2: number; label: string }

/**
 * The piece drawn to scale (board Main, in the print configurator's style), its size below and on the
 * right; then its side, at the same scale, with its depth. An Object is drawn as the box it fits in.
 * In the visitor's unit.
 */
export function MeasuredDrawing({
  size,
  imageUrl,
}: {
  size: PieceSize & { heightCm: number; widthCm: number }
  /** The picture, drawn in its place; null for an Object, whose photo has a background. */
  imageUrl: string | null
}) {
  const { unit } = useUnits()
  const write = (cm: number) => formatObjectSize({ heightCm: cm }, unit) ?? ''

  const scale = Math.min(MAX_W / size.widthCm, MAX_H / size.heightCm)
  const [w, h] = [size.widthCm * scale, size.heightCm * scale]
  const depth = size.depthCm ? Math.max(HAIRLINE, size.depthCm * scale) : null
  const bottom = TOP + h

  return (
    <div className={styles.drawing}>
      <View
        name="Front"
        label={`Front, ${formatObjectSize({ heightCm: size.heightCm, widthCm: size.widthCm }, unit)}`}
        width={w + SIDE * 2}
        height={h + TOP * 2}
        lines={[
          { x1: SIDE, y1: bottom + 16, x2: SIDE + w, y2: bottom + 16, label: write(size.widthCm) },
          {
            x1: SIDE + w + 16,
            y1: TOP,
            x2: SIDE + w + 16,
            y2: bottom,
            label: write(size.heightCm),
          },
        ]}
      >
        <rect data-part="work" x={SIDE} y={TOP} width={w} height={h} className={styles.work} />
        {imageUrl && (
          <image
            href={imageUrl}
            x={SIDE}
            y={TOP}
            width={w}
            height={h}
            preserveAspectRatio="xMidYMid meet"
          />
        )}
      </View>
      {depth !== null && (
        <View
          name="Side"
          label={`Side, ${write(size.depthCm!)} deep`}
          width={depth + SIDE * 2}
          height={h + TOP * 2}
          lines={[
            {
              x1: SIDE,
              y1: bottom + 16,
              x2: SIDE + depth,
              y2: bottom + 16,
              label: write(size.depthCm!),
            },
          ]}
        >
          <rect
            data-part="side"
            x={SIDE}
            y={TOP}
            width={depth}
            height={h}
            className={styles.work}
          />
        </View>
      )}
    </div>
  )
}

/** One view, its arrows and its name. Every view of a piece is drawn at one scale. */
function View({
  name,
  label,
  width,
  height,
  lines,
  children,
}: {
  name: string
  label: string
  width: number
  height: number
  lines: Line[]
  children: ReactNode
}) {
  const arrow = `${useId()}-arrow`
  return (
    <figure className={styles.view}>
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${width} ${height}`}
        className={styles.svg}
        style={{ '--units': width } as CSSProperties}
      >
        <defs>
          <marker
            id={arrow}
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" className={styles.arrow} />
          </marker>
        </defs>
        {children}
        {lines.map((line) => {
          const upright = line.x1 === line.x2
          return (
            <g key={`${line.x1},${line.y1}`}>
              <line
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
                className={styles.line}
                markerStart={`url(#${arrow})`}
                markerEnd={`url(#${arrow})`}
              />
              <text
                x={upright ? line.x1 + 10 : (line.x1 + line.x2) / 2}
                y={upright ? (line.y1 + line.y2) / 2 : line.y1 + 20}
                textAnchor={upright ? 'start' : 'middle'}
                dominantBaseline={upright ? 'middle' : undefined}
                className={styles.label}
              >
                {line.label}
              </text>
            </g>
          )
        })}
      </svg>
      <figcaption className={styles.viewName}>{name}</figcaption>
    </figure>
  )
}
