import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Info, Lock } from '@phosphor-icons/react/dist/ssr'
import c from 'classnames'

import { EDITOR_TOOLS, type EditorToolId } from '@/components/editview/Menu/editorTools'
import clipData from '@/content/guide/clipData.json'
import shotData from '@/content/guide/shotData.json'
import { stepAnchor } from '@/content/guide/anchors'
import {
  GUIDE_CLIPS,
  GUIDE_SHOTS,
  isClipId,
  isShotId,
  type GuideClipId,
} from '@/content/guide/shots'
import type { GuideViewer } from '@/content/guide/types'
import {
  MAX_LONG_EDGE_CM,
  MAX_SHORT_EDGE_CM,
  MIN_DPI,
  MIN_SHORT_EDGE_CM,
  formatPrintSize,
  getPrintMaxSize,
  getPrintMinSize,
} from '@/lib/print-providers/printspace/sizeBounds'

import { GuideClip } from './GuideClip'
import styles from './Guide.module.scss'

/**
 * The guide's building blocks (docs/artist-guide/designs/building-blocks.dc.html), as the articles
 * use them: `<Steps>`, `<Step>`, `<Tool>`, `<Tip>`, `<Note>`, `<Shot>`, `<Clip>`, `<Compare>`, and article
 * 0's own (`<Facts>`, `<Boxes>`, `<OneWork>`, `<PrintSizes>`, `<Journey>`). Server components.
 * A shot, clip or tool id that doesn't exist throws, so a broken reference can't pass unseen.
 */

/** The toolbar's or the add bar's real icon and label (editorTools.ts), inline in the text. */
export function Tool({ id }: { id: EditorToolId }) {
  const tool = EDITOR_TOOLS[id]
  if (!tool) throw new Error(`Guide: no tool "${id}" in editorTools.ts`)
  const ToolIcon = tool.icon
  return (
    <span className={styles.tool}>
      <ToolIcon size={16} weight="light" aria-hidden />
      {tool.label}
    </span>
  )
}

type ShotData = { width: number; height: number; v: string; markers: { x: number; y: number }[] }
/** Written by `pnpm guide:shots` (scripts/guide/runner.ts) next to each `public/guide/shots/<id>.webp`. */
const SHOTS = shotData as Record<string, ShotData | undefined>
type ClipData = { width: number; height: number; seconds: number; v: string }
/** Written by `pnpm guide:clips` (scripts/guide/clip.ts) next to each `public/guide/clips/<id>.mp4`. */
const CLIPS = clipData as Record<string, ClipData | undefined>

/** A recorded clip's facts (its length for the hero's caption), or nothing until it is recorded. */
export const clipFacts = (id: string): ClipData | undefined => CLIPS[id]

/**
 * A picture's space: the shot `pnpm guide:shots` took, with its numbered markers placed from the
 * page (so they stay on their control after a re-shoot), or until it exists, a gray box with its
 * name (style.md: never a drawing). `kind` "clip": a clip's space, gray until it is recorded.
 */
export function ShotFrame({
  id,
  kind = 'shot',
  className,
  sizes = '(max-width: 900px) 100vw, 880px',
  fit = 'shape',
}: {
  id: string
  kind?: 'shot' | 'clip'
  className?: string
  /** How wide the picture shows, for the browser to pick its size (next/image). */
  sizes?: string
  /**
   * `shape`: the picture at its own shape, with its markers. `cover`: filling the frame's shape
   * (the article cards, which line up in a grid), without markers.
   */
  fit?: 'shape' | 'cover'
}) {
  const name =
    kind === 'clip' ? isClipId(id) && GUIDE_CLIPS[id].name : isShotId(id) && GUIDE_SHOTS[id].name
  if (!name) throw new Error(`Guide: no ${kind} "${id}" in src/content/guide/shots.ts`)
  const clip = kind === 'clip' ? CLIPS[id] : undefined
  if (clip) {
    return (
      <GuideClip
        src={`/guide/clips/${id}.mp4?v=${clip.v}`}
        poster={`/guide/clips/${id}.webp?v=${clip.v}`}
        width={clip.width}
        height={clip.height}
        label={name}
        className={className}
      />
    )
  }
  const shot = kind === 'shot' ? SHOTS[id] : undefined
  if (shot) {
    return (
      <div
        className={c(styles.frame, styles.framePicture, className)}
        style={fit === 'shape' ? { aspectRatio: `${shot.width} / ${shot.height}` } : undefined}
      >
        <Image
          src={`/guide/shots/${id}.webp?v=${shot.v}`}
          alt={name}
          width={shot.width}
          height={shot.height}
          sizes={sizes}
          className={fit === 'shape' ? styles.picture : styles.pictureCover}
        />
        {fit === 'shape' &&
          shot.markers.map((marker, i) => (
            <span
              key={i}
              aria-hidden
              className={styles.marker}
              style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
            >
              {i + 1}
            </span>
          ))}
      </div>
    )
  }
  return (
    <div className={c(styles.frame, className)} role="img" aria-label={name}>
      <span className={styles.slotName}>
        {kind === 'clip' ? 'Clip' : 'Screenshot'} · {name}
      </span>
    </div>
  )
}

/** A picture with its caption (the caption is the children). */
export function Shot({ id, children }: { id: string; children?: ReactNode }) {
  return (
    <figure className={styles.figure}>
      <ShotFrame id={id} sizes="(max-width: 900px) 100vw, 440px" />
      {children && <figcaption className={styles.caption}>{children}</figcaption>}
    </figure>
  )
}

/** Two real shots side by side: before and after (baking above all). */
export function Compare({ children }: { children: ReactNode }) {
  return <div className={styles.compare}>{children}</div>
}

/** The numbered steps: each `<Step>` gets its number from its place. */
export function Steps({ children }: { children: ReactNode }) {
  const steps = Children.toArray(children).filter(isValidElement) as ReactElement<StepProps>[]
  return (
    <ol className={styles.steps}>{steps.map((step, i) => cloneElement(step, { n: i + 1 }))}</ol>
  )
}

/** What goes across a step's whole width, under its picture and words (`<StepMore>`). */
export function StepMore({ children }: { children: ReactNode }) {
  return <div className={styles.stepMore}>{children}</div>
}

type StepProps = {
  title: string
  /** The control this step is about: its chip next to the title. */
  tool?: EditorToolId
  /** Its picture (`shots.ts`). */
  shot: string
  /** Set by `<Steps>`. */
  n?: number
  children?: ReactNode
}

/**
 * One step (style.md "One article"): the picture on the left, then "Step n", a title of a few
 * words, one short sentence, and the picture's numbered legend (a Markdown list).
 */
export function Step({ title, tool, shot, n, children }: StepProps) {
  const parts = Children.toArray(children)
  const more = parts.filter((p) => isValidElement(p) && p.type === StepMore)
  const words = parts.filter((p) => !(isValidElement(p) && p.type === StepMore))
  return (
    <li id={stepAnchor(title)} className={styles.step}>
      <ShotFrame id={shot} className={styles.stepShot} sizes="(max-width: 900px) 100vw, 540px" />
      <div className={styles.stepText}>
        <span className={styles.stepNumber}>Step {n}</span>
        <h2 className={styles.stepTitle}>
          {title}
          {tool && <Tool id={tool} />}
        </h2>
        {words}
      </div>
      {more}
    </li>
  )
}

/**
 * A clip in the text (building-blocks.dc.html `<Clip id="lighting" />`, GU6): its poster with a
 * play button until pressed, then the silent loop. For a movement a step's picture can't show.
 */
export function Clip({ id }: { id: GuideClipId }) {
  return <ShotFrame id={id} kind="clip" />
}

/** One line at the end of an article, only if it saves a mistake. */
export function Tip({ children }: { children: ReactNode }) {
  return (
    <div className={styles.tip}>
      <Info size={20} weight="light" aria-hidden className={styles.tipIcon} />
      <div className={styles.tipText}>{children}</div>
    </div>
  )
}

const NOTE_LABEL: Record<GuideViewer, string> = { artist: 'Artists', gallerist: 'Gallerists' }

/** A gray note; `for` shows it to one kind of reader only. */
export function Note({
  for: audience,
  viewer,
  children,
}: {
  for?: GuideViewer
  viewer: GuideViewer
  children: ReactNode
}) {
  if (audience && audience !== viewer) return null
  return (
    <div className={styles.note}>
      {audience && <span className={styles.label}>{NOTE_LABEL[audience]}</span>}
      <div className={styles.noteText}>{children}</div>
    </div>
  )
}

// ── Article 0, How The Art Room works (designs/guide-intro.dc.html) ──

/** Numbered sections: each `<Fact>` gets its number from its place. */
export function Facts({ children }: { children: ReactNode }) {
  const facts = Children.toArray(children).filter(isValidElement) as ReactElement<FactProps>[]
  return (
    <div className={styles.facts}>{facts.map((fact, i) => cloneElement(fact, { n: i + 1 }))}</div>
  )
}

type FactProps = { title: string; shot?: string; n?: number; children?: ReactNode }

/** One of article 0's facts: a white card, its number, a title, a few words, its picture. */
export function Fact({ title, shot, n, children }: FactProps) {
  const id = stepAnchor(title)
  return (
    <section aria-labelledby={id} className={c(styles.fact, shot && styles.factWithShot)}>
      {shot && (
        <ShotFrame id={shot} className={styles.factShot} sizes="(max-width: 900px) 100vw, 540px" />
      )}
      <div className={styles.factBody}>
        <span aria-hidden className={styles.factNumber}>
          {n}
        </span>
        <h2 id={id} className={styles.factTitle}>
          {title}
        </h2>
        {children}
      </div>
    </section>
  )
}

/** Boxes side by side, two across from tablets. */
export function Boxes({ children }: { children: ReactNode }) {
  return <div className={styles.boxes}>{children}</div>
}

/** A gray box: a small label, a title, a line. `lock`: "Locked once on sale" with its padlock. */
export function Box({
  label,
  title,
  lock,
  children,
}: {
  label?: string
  title?: string
  lock?: boolean
  children?: ReactNode
}) {
  return (
    <div className={styles.box}>
      {label && (
        <span className={styles.label}>
          {lock && <Lock size={14} weight="light" aria-hidden />}
          {label}
        </span>
      )}
      {title && <span className={styles.boxTitle}>{title}</span>}
      {children && <div className={styles.boxText}>{children}</div>}
    </div>
  )
}

/**
 * One work in the library, used by several exhibitions, each with its own framing. Gray tiles for
 * the work until the guide demo's real one is shot (GU2): never an invented picture.
 */
export function OneWork({
  work,
  uses,
}: {
  work: { title: string; line: string }
  uses: { title: string; line: string }[]
}) {
  const label = `${work.title}, used in ${uses.length} exhibitions: ${uses.map((u) => u.title).join(', ')}`
  return (
    <div className={styles.oneWork} role="img" aria-label={label}>
      <div className={styles.oneWorkSource}>
        <span aria-hidden className={styles.tile} />
        <span className={styles.tileTitle}>{work.title}</span>
        <span className={styles.tileLine}>{work.line}</span>
      </div>
      <span aria-hidden className={styles.oneWorkArrow} />
      <div className={styles.oneWorkUses}>
        {uses.map((use) => (
          <div key={use.title} className={styles.oneWorkUse}>
            <span aria-hidden className={c(styles.tile, styles.tileSmall)} />
            <span className={styles.oneWorkUseText}>
              <span className={styles.tileTitle}>{use.title}</span>
              <span className={styles.tileLine}>{use.line}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

const ONE_DECIMAL = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })

/**
 * "Your file sets the print sizes": an example file's smallest and largest print, and the three
 * rules, all from the print size code (sizeBounds.ts), so the numbers can't drift from it.
 */
export function PrintSizes({ examplePx }: { examplePx: number }) {
  const file = { width: examplePx, height: examplePx }
  const min = getPrintMinSize(file)
  const max = getPrintMaxSize(file)
  if (!min || !max) throw new Error(`Guide: a ${examplePx} px file has no print sizes`)
  // The shortest side that still prints the smallest size sharp.
  const leastPx = Math.ceil((MIN_SHORT_EDGE_CM * MIN_DPI) / 2.54)
  const px = examplePx.toLocaleString('en-US')
  return (
    <>
      <div
        className={styles.printSizes}
        role="img"
        aria-label={`Example: a ${px} by ${px} pixel file prints from ${formatPrintSize(min.heightCm, min.widthCm)} up to ${formatPrintSize(max.heightCm, max.widthCm)}`}
      >
        <div className={styles.printSize}>
          <span aria-hidden className={c(styles.tile, styles.tileSmall)} />
          <span className={styles.tileTitle}>{formatPrintSize(min.heightCm, min.widthCm)}</span>
          <span className={styles.tileLine}>Smallest</span>
        </div>
        <span aria-hidden className={styles.oneWorkArrow} />
        <div className={styles.printSize}>
          <span aria-hidden className={styles.tile} />
          <span className={styles.tileTitle}>{formatPrintSize(max.heightCm, max.widthCm)}</span>
          <span className={styles.tileLine}>Largest, sharp at {MIN_DPI} DPI</span>
        </div>
        <div className={styles.printExample}>
          <span className={styles.label}>Example</span>
          <span>
            A file of{' '}
            <strong>
              {px} × {px} px
            </strong>
          </span>
          <span className={styles.tileLine}>Prints keep the work’s proportions.</span>
        </div>
      </div>
      <ul className={styles.rules}>
        <li>
          <strong>Smallest:</strong> {MIN_SHORT_EDGE_CM} cm on the short side.
        </li>
        <li>
          <strong>Largest:</strong> as big as the file stays sharp, up to{' '}
          {ONE_DECIMAL.format(MAX_SHORT_EDGE_CM)} × {MAX_LONG_EDGE_CM} cm.
        </li>
        <li>
          <strong>Too small</strong> (under {leastPx.toLocaleString('en-US')} px on the short side):
          no prints.
        </li>
      </ul>
    </>
  )
}

export type JourneyStep = { title: string; who: string; href?: string; ours?: boolean }

/** The journey, numbered 01–05; `ours` marks The Art Room's own step (dark). */
export function Journey({ steps }: { steps: JourneyStep[] }) {
  return (
    <ol className={styles.journey}>
      {steps.map((step, i) => {
        const inner = (
          <>
            <span className={styles.journeyNumber}>{String(i + 1).padStart(2, '0')}</span>
            <span className={styles.journeyTitle}>{step.title}</span>
            <span className={styles.journeyWho}>{step.who}</span>
          </>
        )
        return (
          <li key={step.title} className={c(styles.journeyStep, step.ours && styles.journeyOurs)}>
            {step.href ? (
              <Link href={step.href} className={styles.journeyLink}>
                {inner}
              </Link>
            ) : (
              <span className={styles.journeyLink}>{inner}</span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** Everything an article can use, for the reader in front of it. */
export function guideComponents(viewer: GuideViewer) {
  return {
    Steps,
    Step,
    StepMore,
    Tool,
    Tip,
    Shot,
    Clip,
    Compare,
    Note: (props: { for?: GuideViewer; children: ReactNode }) => (
      <Note {...props} viewer={viewer} />
    ),
    Facts,
    Fact,
    Boxes,
    Box,
    OneWork,
    PrintSizes,
    Journey,
  }
}
