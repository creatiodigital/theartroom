import type { ReactNode } from 'react'
import Image from 'next/image'

import { RichText } from '@/components/ui/RichText'
import { isSafeImageSrc } from '@/lib/imageSafety'

import styles from './BannerIntro.module.scss'

type BannerIntroProps = {
  /** The page editor's banner (Admin › Content); without one the copy stands alone. */
  imageUrl: string | null
  alt: string
  eyebrow: string
  title: string
  /** The page editor's HTML. */
  content: string | null
  /** Under the copy: Take a peek on Prints, the link to How to buy on Originals. */
  children?: ReactNode
}

/**
 * The top of Prints and of Originals (docs/public-redesign/prints.md §2): the banner on the left,
 * the copy on the right, stacked below lg.
 */
export const BannerIntro = ({
  imageUrl,
  alt,
  eyebrow,
  title,
  content,
  children,
}: BannerIntroProps) => {
  const hasContent = !!content && content.trim() !== '' && content !== '<p></p>'
  return (
    <section className={styles.intro}>
      {imageUrl && isSafeImageSrc(imageUrl) && (
        <div className={styles.banner}>
          {/* unoptimized: serve the already-optimized R2/CDN .webp directly; the
              Vercel optimizer's cold re-encode broke images on first load (AR-125). */}
          {/* width / height only hold a 3:2 place until the file arrives; then its own ratio rules. */}
          <Image
            src={imageUrl}
            alt={alt}
            width={1200}
            height={800}
            priority
            unoptimized
            className={styles.bannerImage}
          />
        </div>
      )}
      <div className={styles.description}>
        <span className={styles.eyebrow}>{eyebrow}</span>
        <h2 className={styles.title}>{title}</h2>
        {hasContent && <RichText content={content} className={styles.text} />}
        {children}
      </div>
    </section>
  )
}
