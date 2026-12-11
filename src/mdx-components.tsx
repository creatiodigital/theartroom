import type { ComponentType } from 'react'

type MDXComponents = Record<string, ComponentType<never>>

/**
 * Required by @next/mdx in the App Router. The guide passes its components to each article itself
 * (`components/guide/GuideArticle`), so nothing is added here.
 */
export function useMDXComponents(components: MDXComponents): MDXComponents {
  return components
}
