// The guide's articles (src/content/guide/*.mdx), compiled by @next/mdx.
declare module '*.mdx' {
  import type { ComponentType } from 'react'

  /** An article's "front matter", as an export (src/content/guide/types.ts). */
  export const meta: import('@/content/guide/types').GuideArticleMeta

  const MDXContent: ComponentType<{ components?: Record<string, ComponentType<never>> }>
  export default MDXContent
}
