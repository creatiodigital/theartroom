'use client'

import { useDispatch, useSelector } from 'react-redux'
import { ArrowUpRight, Image as ImageIcon, Info, Question, type Icon } from '@phosphor-icons/react'

import { IconTile, PanelCard, ToolPanel } from '@/components/editorChrome'
import { TOOLBAR_TOOLS } from '@/components/editview/Menu/editorTools'
import { useEditorHelp } from '@/components/guide/EditorHelpContext'
import { GuideClip } from '@/components/guide/GuideClip'
import type { GuideHelpTopic } from '@/content/guide/types'
import { hideHelpPanel } from '@/redux/slices/dashboardSlice'
import type { RootState } from '@/redux/store'

import styles from './HelpPanel.module.scss'

/** What Help names when it explains a panel or tool: its own label and icon. */
const USED: Partial<Record<GuideHelpTopic, { label: string; icon: Icon; kind: 'panel' | 'tool' }>> =
  {
    hanging: { ...TOOLBAR_TOOLS.hanging, kind: 'tool' },
    lighting: { ...TOOLBAR_TOOLS.lighting, kind: 'panel' },
    walls: { ...TOOLBAR_TOOLS.walls, kind: 'panel' },
    windows: { ...TOOLBAR_TOOLS.windows, kind: 'panel' },
    floor: { ...TOOLBAR_TOOLS.floor, kind: 'panel' },
    benches: { ...TOOLBAR_TOOLS.benches, kind: 'panel' },
    panels: { ...TOOLBAR_TOOLS.panels, kind: 'panel' },
    sound: { ...TOOLBAR_TOOLS['exhibition-sound'], kind: 'panel' },
    view: { ...TOOLBAR_TOOLS.view, kind: 'panel' },
    bake: { ...TOOLBAR_TOOLS.bake, kind: 'panel' },
    artwork: { label: 'Artwork', icon: ImageIcon, kind: 'panel' },
  }

/** A tip's words, with the controls it names in bold (`**Save**`), as the guide writes them. */
const tipText = (tip: string) =>
  tip.split('**').map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))

/**
 * The editor's Help (docs/artist-guide GU3, designs/editor-help.dc.html): tips for the panel or
 * tool used last (the editor in general until one is, or while its article isn't written), its
 * clip, links to its article and to baking, and the full guide. Links open a new tab, so nothing
 * in the editor is lost.
 */
export function HelpPanel() {
  const dispatch = useDispatch()
  const help = useEditorHelp()
  const used = useSelector((state: RootState) => state.dashboard.helpTopic)
  if (!help) return null

  const covered = help.topics[used] ? used : 'editor'
  const topic = help.topics[covered]
  const tool = covered === used ? USED[used] : undefined
  const bake = covered === 'bake' ? null : help.topics.bake

  return (
    <ToolPanel
      title="Help"
      description="Tips for what you’re doing."
      icon={Question}
      tint="help"
      onClose={() => dispatch(hideHelpPanel())}
      footer={
        <a className={styles.guide} href={help.home} target="_blank" rel="noopener noreferrer">
          Open the full guide
          <ArrowUpRight size={16} weight="bold" aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      }
    >
      {topic && (
        <PanelCard level="card">
          <div className={styles.head}>
            <IconTile icon={tool?.icon ?? Question} size={32} tint="white" />
            <span className={styles.heading}>
              <span className={styles.name}>{tool ? tool.label : topic.article}</span>
              <span className={styles.note}>
                {tool ? `The ${tool.kind} you used last` : 'Start here'}
              </span>
            </span>
          </div>
          {topic.clip && (
            <GuideClip
              className={styles.clip}
              src={topic.clip.src}
              poster={topic.clip.poster}
              width={topic.clip.width}
              height={topic.clip.height}
              label={topic.clip.label}
            />
          )}
          <ul className={styles.tips}>
            {topic.tips.map((tip) => (
              <li key={tip} className={styles.tip}>
                <span>{tipText(tip)}</span>
              </li>
            ))}
            {/* The editor is a draft until baked (owner): said wherever people judge the room. */}
            {covered !== 'bake' && (
              <li className={styles.tip}>
                <Info size={16} weight="light" aria-hidden className={styles.tipIcon} />
                <span>
                  What you see here is a draft. <strong>Bake</strong> to see the real light.
                </span>
              </li>
            )}
          </ul>
        </PanelCard>
      )}

      {topic && <ArticleLink href={topic.href} label={`${topic.article}, step by step`} />}
      {bake && <ArticleLink href={bake.href} label={bake.article} />}
    </ToolPanel>
  )
}

function ArticleLink({ href, label }: { href: string; label: string }) {
  return (
    <a className={styles.link} href={href} target="_blank" rel="noopener noreferrer">
      {label}
      <ArrowUpRight size={16} weight="light" aria-hidden />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}
