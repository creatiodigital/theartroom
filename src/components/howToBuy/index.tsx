import type { ReactNode } from 'react'

import { ArrowLink } from '@/components/ui/ArrowLink'
import { ContentFrame, OnThisPage } from '@/components/ui/ContentPage'
import type { PageHeading } from '@/lib/richText/headingAnchors'
import { KEEP_PACKAGING } from '@/lib/uniqueSales/insurer'

import styles from './howToBuy.module.scss'

/** In the page's order: its sections, and "On this page". */
const HEADINGS = {
  original: { id: 'buying-an-original', text: 'Buying an original' },
  deliver: { id: 'where-we-deliver', text: 'Where we deliver originals' },
  price: { id: 'price-shipping-and-duties', text: 'Price, shipping and duties' },
  delivery: { id: 'delivery-and-damage', text: 'Delivery, unpacking and damage' },
  returns: { id: 'returning-an-original', text: 'Returning an original' },
  certificate: { id: 'certificate-of-authenticity', text: 'Certificate of authenticity' },
  print: { id: 'buying-a-print', text: 'Buying a print' },
  question: { id: 'still-have-a-question', text: 'Still have a question?' },
} satisfies Record<string, PageHeading>

const Section = ({ heading, children }: { heading: PageHeading; children: ReactNode }) => (
  <section aria-labelledby={heading.id} className={styles.section}>
    <h2 id={heading.id} className={styles.heading}>
      {heading.text}
    </h2>
    {children}
  </section>
)

type StepText = { title: string; text: string }

const Step = ({ number, title, text }: StepText & { number: number }) => (
  <li className={styles.step}>
    <span className={styles.number} aria-hidden>
      {number}
    </span>
    <div>
      <h3 className={styles.stepTitle}>{title}</h3>
      <p className={styles.small}>{text}</p>
    </div>
  </li>
)

/** Inquire to buy, in the order it happens. Buy original's own steps join in phase 5. */
const STEPS: StepText[] = [
  {
    title: 'You write to us',
    text: 'Choose Inquire to buy on the piece’s page. An inquiry is a question, not a purchase or a reservation.',
  },
  {
    title: 'We check with the artist',
    text: 'That the piece is available, and that it can be shipped safely to you.',
  },
  {
    title: 'We agree on every detail with you',
    text: 'You get one final price: the piece, the shipping and any taxes. [HOW LONG THE OFFER IS VALID]',
  },
  {
    title: 'You pay',
    text: 'By bank transfer or a secure payment link. Then the piece is yours.',
  },
  {
    title: 'The artist packs it',
    text: 'Following our packing guide, with the certificate of authenticity, signed by the artist, inside.',
  },
  {
    title: 'It ships to you, insured',
    text: 'From the artist to your door, handed over against your signature. [DELIVERY TIME]',
  },
]

/** What the insurer asks of whoever receives it (UQ8): without these, a claim is refused. */
const ON_DELIVERY: StepText[] = [
  {
    title: 'Be there to sign for it',
    text: 'The courier hands it over at your address, against a signature. It is never left with a neighbor, in a mailbox, or at a parcel shop or locker.',
  },
  {
    title: 'Look at the box first',
    text: 'If you see any damage, write it on the courier’s slip before you sign. A signature with no note says that the box arrived in good condition.',
  },
  {
    title: 'Film the unpacking',
    text: 'From the sealed box to the piece, and take photos too. If something is damaged, they are the proof the insurer needs.',
  },
  { title: 'Keep the packaging', text: KEEP_PACKAGING },
  {
    title: 'Tell us within 48 hours',
    text: 'Write to us within 48 hours of delivery if anything is damaged, with your photos and the video of the unpacking.',
  },
]

/**
 * /how-to-buy (docs/unique-sales UQ6, designs/2026-12/HowToBuy.dc.html), with a [PLACEHOLDER] for
 * what the owner hasn't decided. It names both ways to buy (owner, 2026-12-14): BUY ORIGINAL IS BUILT IN
 * PHASE 5, so this text must not reach visitors before the button does.
 */
export const HowToBuyPage = ({
  priceShownUpTo,
}: {
  /** The Buy original cap, written out; null when it can't be read. */
  priceShownUpTo: string | null
}) => (
  <ContentFrame
    title="How to buy"
    subtitle="Original works and fine-art prints, from your first question to delivery."
    withList
  >
    <OnThisPage headings={Object.values(HEADINGS)} />
    <div className={styles.column}>
      <div className={styles.pair}>
        <div className={styles.kind}>
          <h2 className={styles.kindTitle}>An original</h2>
          <p className={styles.small}>
            A unique work, one of a kind, made by the artist. Sold once, and shipped from the
            artist.
          </p>
          <ArrowLink href="/originals" size="small">
            See the originals
          </ArrowLink>
        </div>
        <div className={styles.kind}>
          <h2 className={styles.kindTitle}>A print</h2>
          <p className={styles.small}>
            A fine-art reproduction of a work, approved by the artist and printed to order. Not the
            original.
          </p>
          <ArrowLink href="/prints" size="small">
            See the prints
          </ArrowLink>
        </div>
      </div>

      <Section heading={HEADINGS.original}>
        <p className={styles.text}>
          The Art Room sells online, so each original is shown with detailed photographs, its exact
          measurements and a description of its condition.
        </p>
        <p className={styles.text}>
          <strong>Buy original.</strong>{' '}
          {priceShownUpTo
            ? `Pieces up to ${priceShownUpTo} that show their price can be purchased online.`
            : 'Pieces that show their price can be purchased online.'}{' '}
          Payment is authorized at checkout and taken only once we have confirmed the work with the
          artist, within 2 business days.
        </p>
        <p className={styles.text}>
          <strong>Inquire to buy.</strong> Higher-value works are sold by inquiry, and the price is
          given on request. The process is as follows:
        </p>
        <ol className={styles.steps}>
          {STEPS.map((step, index) => (
            <Step key={step.title} number={index + 1} {...step} />
          ))}
        </ol>
      </Section>

      <Section heading={HEADINGS.deliver}>
        <p className={styles.text}>We only deliver originals to these countries:</p>
        <p className={styles.panel}>[THE LIST OF COUNTRIES WE DELIVER ORIGINALS TO]</p>
        <p className={styles.text}>
          We don’t deliver anywhere else. In rare cases, for example if you can collect the piece in
          the artist’s own country, we can arrange a sale personally. You can write to us, but most
          requests can’t be accepted.
        </p>
      </Section>

      <Section heading={HEADINGS.price}>
        <p className={styles.text}>
          The price on a piece is the price of the work. Shipping depends on the piece and on your
          address, and VAT is added where it applies. We tell you each amount before you pay.
        </p>
        <p className={styles.text}>
          Outside the EU, import duties may apply. [HOW IMPORT DUTIES ARE PAID OUTSIDE THE EU]
        </p>
      </Section>

      <Section heading={HEADINGS.delivery}>
        <p className={styles.text}>
          An original travels insured. For the insurance to count, please follow these five steps
          when it arrives:
        </p>
        <ol className={styles.steps}>
          {ON_DELIVERY.map((step, index) => (
            <Step key={step.title} number={index + 1} {...step} />
          ))}
        </ol>
        <p className={styles.text}>
          If the piece arrived damaged, we refund you or arrange a repair, as you prefer.
        </p>
      </Section>

      <Section heading={HEADINGS.returns}>
        <p className={styles.text}>
          You can return an original within{' '}
          <strong>14 days of delivery, without giving a reason</strong>. Write to us first. You pay
          the return shipping, and the piece must travel back in its original packing. We refund
          you, including the original delivery cost, once the piece is back with the artist and
          checked.
        </p>
      </Section>

      <Section heading={HEADINGS.certificate}>
        <p className={styles.text}>
          Every original arrives with a certificate of authenticity from The Art Room, signed by the
          artist by hand.
        </p>
      </Section>

      <Section heading={HEADINGS.print}>
        <p className={styles.text}>
          You order prints online, from the work’s own page. Each one is made to order by our
          fine-art print partner and usually ships within 2 weeks. If it arrives damaged, faulty or
          not what you ordered, write to us within 7 days of delivery with a few photos. Because
          each print is made for you, we can’t take it back for a change of mind.
        </p>
        <ArrowLink href="/terms-of-sale" size="small">
          Online terms of sale
        </ArrowLink>
      </Section>

      <Section heading={HEADINGS.question}>
        <p className={styles.text}>
          Write to us about any work, before or after you buy. [HOW SOON WE REPLY]
        </p>
        <ArrowLink href="/contact">Write to us</ArrowLink>
      </Section>
    </div>
  </ContentFrame>
)
