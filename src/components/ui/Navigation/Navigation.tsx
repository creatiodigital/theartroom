'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { List, X } from '@phosphor-icons/react'

import { CartIcon } from '@/components/cart/CartIcon'
import { useOriginalsOnSale } from '@/components/providers/OriginalsOnSale'
import { Button } from '@/components/ui/Button'
import Logo from '@/icons/logo.svg'
import styles from './Navigation.module.scss'

/** Explicit, in the owner's order (13 Dec 2026, docs/unique-sales). */
const navItems = [
  { label: 'Exhibitions', href: '/exhibitions' },
  { label: 'Artists', href: '/artists' },
  { label: 'Originals', href: '/originals' },
  { label: 'Prints', href: '/prints' },
  { label: 'About', href: '/about' },
  { label: 'Contact', href: '/contact' },
]

export const Navigation = () => {
  const pathname = usePathname()
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  // No Originals item until originals are on sale to buyers (docs/unique-sales UQ16).
  const onSale = useOriginalsOnSale()
  const items = onSale ? navItems : navItems.filter(({ href }) => href !== '/originals')

  // Close menu when route changes
  useEffect(() => {
    setIsMenuOpen(false)
  }, [pathname])

  // Prevent body scroll when menu is open
  useEffect(() => {
    if (isMenuOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [isMenuOpen])

  const toggleMenu = () => setIsMenuOpen(!isMenuOpen)

  return (
    <>
      {/* The cart sits in the always-visible bar, never inside the mobile menu:
          a buyer who added a print and wandered off must see it from any page,
          not only from /prints. Between the links and the hamburger so it
          reads [links][cart] on desktop and [cart][menu] on mobile. */}
      <div className={styles.bar}>
        {/* Desktop Navigation */}
        <nav className={styles.navigation}>
          <ul className={styles.navList}>
            {items.map((item) => {
              const isActive = pathname === item.href || pathname?.startsWith(`${item.href}/`)
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`${styles.navLink} ${isActive ? styles.active : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        <CartIcon />

        {/* Mobile Hamburger Button */}
        <Button
          variant="ghost"
          onClick={toggleMenu}
          className={styles.hamburgerButton}
          aria-label="Open menu"
          aria-expanded={isMenuOpen}
        >
          <List size={24} weight="light" aria-hidden />
        </Button>
      </div>

      {/* Mobile Menu Overlay */}
      <div className={`${styles.mobileOverlay} ${isMenuOpen ? styles.open : ''}`}>
        <div className={styles.mobileHeader}>
          <Link
            href="/"
            className={styles.mobileLogo}
            aria-label="The Art Room"
            onClick={() => setIsMenuOpen(false)}
          >
            <Logo aria-hidden />
          </Link>
          <Button
            variant="ghost"
            onClick={toggleMenu}
            className={styles.closeButton}
            aria-label="Close menu"
          >
            <X size={24} weight="light" aria-hidden />
          </Button>
        </div>
        <nav className={styles.mobileNav}>
          <ul className={styles.mobileNavList}>
            {items.map((item) => {
              const isActive = pathname === item.href || pathname?.startsWith(`${item.href}/`)
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`${styles.mobileNavLink} ${isActive ? styles.active : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setIsMenuOpen(false)}
                  >
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      </div>
    </>
  )
}
