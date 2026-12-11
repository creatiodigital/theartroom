'use client'

import { createContext, useContext, type ReactNode } from 'react'

import type { EditorHelp, EditorHelpTopic, GuideHelpTopic } from '@/content/guide/types'

const EditorHelpContext = createContext<EditorHelp | null>(null)

/**
 * The editor's Help (docs/artist-guide GU3), read on the server by the editor's page
 * (`content/guide/help.ts`) and given to the Help panel, the panels' **?** and the first-visit
 * card. Null outside the editor.
 */
export function EditorHelpProvider({
  value,
  children,
}: {
  value: EditorHelp | null
  children: ReactNode
}) {
  return <EditorHelpContext.Provider value={value}>{children}</EditorHelpContext.Provider>
}

export const useEditorHelp = (): EditorHelp | null => useContext(EditorHelpContext)

/** A topic's article, or null while no article covers it (its panel then has no **?**). */
export function useHelpTopic(topic: GuideHelpTopic | undefined): EditorHelpTopic | null {
  const help = useEditorHelp()
  return (topic && help?.topics[topic]) || null
}
