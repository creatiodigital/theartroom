'use client'

import Link from 'next/link'

// The brand logos are the official glyphs from Simple Icons (CC0), kept as local
// SVGs (README "Footer network icons": these, not Phosphor versions).
import FacebookIcon from '@/icons/facebook.svg'
import InstagramIcon from '@/icons/instagram.svg'
import Logo from '@/icons/logo.svg'
import PinterestIcon from '@/icons/pinterest.svg'

import { NewsletterForm } from '@/components/newsletter/NewsletterForm'
import { useOriginalsOnSale } from '@/components/providers/OriginalsOnSale'
import { Button } from '@/components/ui/Button'

import { openCookieSettings } from '@/lib/consent'
import { CONTACT_EMAIL, SOCIAL_LINKS } from '@/lib/socialLinks'

import styles from './Footer.module.scss'

const SOCIAL = [
  { label: 'Instagram', href: SOCIAL_LINKS.instagram, Icon: InstagramIcon },
  { label: 'Facebook', href: SOCIAL_LINKS.facebook, Icon: FacebookIcon },
  { label: 'Pinterest', href: SOCIAL_LINKS.pinterest, Icon: PinterestIcon },
] as const

/**
 * The site footer (docs/public-redesign/home.md §8 and docs/newsletter N2, owner 2026-12-11), the
 * same on every screen, all on the left with a hairline between each part: the wordmark, one line,
 * the email and the networks; the newsletter; How to buy and the legal links (Cookie settings among them);
 * the ©. How to buy only while originals are on sale to buyers (docs/unique-sales UQ16).
 * The company's details are on the Terms and conditions page (and in every newsletter).
 */
export const Footer = () => {
  const onSale = useOriginalsOnSale()
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.top}>
          <div className={styles.brand}>
            <Link href="/" className={styles.logoLink} aria-label="The Art Room">
              <Logo className={styles.logo} aria-hidden />
            </Link>
            <p className={styles.tagline}>An online gallery for contemporary art.</p>
            <a href={`mailto:${CONTACT_EMAIL}`} className={styles.email}>
              {CONTACT_EMAIL}
            </a>
            <ul className={styles.social}>
              {SOCIAL.map(({ label, href, Icon }) => (
                <li key={label}>
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    <Icon className={styles.brandIcon} aria-hidden />
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <NewsletterForm />
        <div className={styles.bottom}>
          <nav aria-label="Information" className={styles.legal}>
            {onSale && <Link href="/how-to-buy">How to buy</Link>}
            <Link href="/terms-and-conditions">Terms and conditions</Link>
            <Link href="/terms-of-sale">Online terms of sale</Link>
            <Link href="/privacy-policy">Privacy policy</Link>
            <Link href="/accessibility-policy">Accessibility policy</Link>
            <Button variant="bare" className={styles.cookieSettings} onClick={openCookieSettings}>
              Cookie settings
            </Button>
          </nav>
          <p className={styles.copyright}>&copy; {new Date().getFullYear()} The Art Room</p>
        </div>
      </div>
    </footer>
  )
}
