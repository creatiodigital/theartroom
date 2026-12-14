'use client'

import Link from 'next/link'
import { LockSimple } from '@phosphor-icons/react'
import c from 'classnames'

import { Callout } from '@/components/admin/ui/Callout'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { ErrorText } from '@/components/ui/ErrorText'
import { Input } from '@/components/ui/Input'
import { RadioGroup } from '@/components/ui/RadioGroup'
import { formatCutPct } from '@/lib/galleristCut/cutMath'
import { originalsSplit } from '@/lib/uniqueSales/originalsPricing'
import {
  isOriginalOnSale,
  NOTE_LIMIT,
  parsePriceCents,
  priceLockReason,
} from '@/lib/uniqueSales/piece'

import formStyles from './ArtworkEditForm.module.scss'
import { coverNow, euros, parsePct, rateNow } from './uniqueForm'
import { UniqueRow } from './UniqueRow'
import type { UniqueSectionProps } from './UniquePieceSection'

import styles from './UniquePieceSection.module.scss'

const PRICE_ID = 'unique-price'

type PriceProps = Pick<
  UniqueSectionProps,
  'form' | 'view' | 'viewer' | 'onChange' | 'errorOf' | 'askToChange'
> & { quotedTitle: string }

/**
 * Artwork price (docs/unique-sales UQ4): what buyers pay, and how it divides. The artist, their
 * gallerist and The Art Room read the same split: the rate that applies and what the artist earns.
 */
export function UniquePrice({
  form,
  view,
  viewer,
  quotedTitle,
  onChange,
  errorOf,
  askToChange,
}: PriceProps) {
  const error = errorOf('price')
  const priceCents = parsePriceCents(form.price)
  const { pct, source } = rateNow(form, view)
  const split = priceCents !== null && pct !== null ? originalsSplit(priceCents, pct) : null
  const isArtist = viewer === 'artist'
  const onSale = isOriginalOnSale({ uniqueEnabled: view.enabled, uniqueReview: view.review })
  // While someone is buying it, for everyone; else once on sale, for all but The Art Room.
  const lockReason = priceLockReason(view.status)
  const locked = lockReason !== null || (onSale && !view.canControl)

  return (
    <UniqueRow step="price" title={<label htmlFor={PRICE_ID}>Artwork price</label>}>
      <div className={formStyles.field}>
        <div className={styles.priceLine}>
          <div className={formStyles.money}>
            <span aria-hidden className={formStyles.currency}>
              €
            </span>
            <Input
              id={PRICE_ID}
              type="text"
              inputMode="decimal"
              size="bare"
              className={formStyles.moneyField}
              inputClassName={formStyles.moneyInput}
              value={form.price}
              disabled={locked}
              invalid={!!error}
              placeholder="What buyers pay"
              onChange={(e) => {
                const price = e.target.value
                onChange((current) => ({ ...current, price }))
              }}
            />
            {locked && (
              <span className={formStyles.moneyLock}>
                <StatusPill tone="gray" shape="tag" icon={LockSimple} label="Locked" />
              </span>
            )}
          </div>
          {priceCents !== null && (
            <span>
              Buyers pay <strong>{euros(priceCents)}</strong>
              {split && pct !== null && (
                <>
                  {' '}
                  · {isArtist ? 'you earn' : 'the artist earns'}{' '}
                  <strong>{euros(split.artistCents)}</strong> after the gallery’s{' '}
                  {formatCutPct(pct)} commission
                </>
              )}
            </span>
          )}
        </div>
        <ErrorText>{error}</ErrorText>
        {lockReason && <Callout tone="amber">{lockReason}</Callout>}
        {locked &&
          !lockReason &&
          (askToChange?.(
            `Please change the price of the original ${quotedTitle} from €${form.price} to €`,
          ) ?? (
            <p className={formStyles.help}>
              This piece is on sale, so only The Art Room can change its price.
            </p>
          ))}
      </div>

      <div className={styles.explainer}>
        <h4 className={styles.explainerTitle}>How the price works for originals</h4>
        <p className={styles.rate}>
          Gallery commission for this piece:{' '}
          {pct === null ? (
            <strong>not set yet</strong>
          ) : (
            <>
              <strong>{formatCutPct(pct)}</strong>
              <span>
                ·{' '}
                {source === 'piece' ? 'the rate for this piece' : 'the general rate for originals'}
              </span>
            </>
          )}
        </p>
        <p>
          Enter the price buyers pay, agreed between the artist and their gallerist, and the same
          price as everywhere else the piece is sold. The Art Room approves it with the piece. The
          gallery’s commission is <strong>taken out of this price</strong>, as in any gallery, and{' '}
          {isArtist ? 'you earn' : 'the artist earns'} the rest.
        </p>
        {split && priceCents !== null && pct !== null && (
          <dl className={styles.split}>
            <dt>Buyers pay</dt>
            <dd>{euros(priceCents)}</dd>
            <dt>Gallery commission, {formatCutPct(pct)}</dt>
            <dd>− {euros(split.commissionCents)}</dd>
            <dt className={styles.total}>{isArtist ? 'You earn' : 'The artist earns'}</dt>
            <dd className={styles.total}>{euros(split.artistCents)}</dd>
          </dl>
        )}
        {pct === null && (
          <p>
            The Art Room hasn’t set its commission on originals yet. Once it does,{' '}
            {isArtist ? 'what you earn' : 'what the artist earns'} shows here.
          </p>
        )}
        <p className={styles.quiet}>
          The artist, their gallerist and The Art Room all see this same split.
        </p>
        <p className={styles.quiet}>
          <strong>Prints work differently:</strong> there, the artist sets what they earn and the
          commission is added on top for buyers.
        </p>
        <p className={styles.quiet}>
          Shipping is paid by the buyer and never commissioned.{' '}
          {coverNow(form, view) === 'none' ? (
            <>
              This piece is sold by inquiry only, because of where it ships from: the price isn’t
              shown, and buyers use <strong>Inquire to buy</strong> to write to us.
            </>
          ) : (
            <>
              Up to {euros(view.buyNowCapCents)}, buyers see the price and can buy the piece at
              once. Above that, the price isn’t shown and they use <strong>Inquire to buy</strong>{' '}
              to write to us.
            </>
          )}{' '}
          Once it’s on sale, only The Art Room can change the price.
        </p>
      </div>
    </UniqueRow>
  )
}

/** The rate for this piece only. Rendered for the super admin alone: nobody else receives it. */
export function UniqueCommission({
  form,
  view,
  onChange,
  errorOf,
}: Pick<UniqueSectionProps, 'form' | 'view' | 'onChange' | 'errorOf'>) {
  const { override } = form
  if (!override) return null

  const change = (patch: Partial<typeof override>) =>
    onChange((current) => ({
      ...current,
      override: current.override && { ...current.override, ...patch },
    }))
  const general = view.generalPct ?? null
  const priceCents = parsePriceCents(form.price)
  const pct = override.on ? parsePct(override.pct) : null
  const example = pct !== null && priceCents !== null ? originalsSplit(priceCents, pct) : null

  return (
    <UniqueRow
      title="Gallery commission"
      tag={<StatusPill tone="amber" shape="tag" label="Super admin only" />}
      className={styles.ownerOnly}
    >
      <RadioGroup<'general' | 'piece'>
        name="uniqueCommission"
        direction="column"
        options={[
          {
            value: 'general',
            label: `Use the general rate for originals: ${
              general === null ? 'not set yet' : formatCutPct(general)
            }`,
          },
          { value: 'piece', label: 'Use a rate for this piece only' },
        ]}
        value={override.on ? 'piece' : 'general'}
        onChange={(value) => change({ on: value === 'piece' })}
      />
      <p className={formStyles.help}>
        <Link href="/admin/pricing" className={styles.link}>
          Change the general rate in Admin › Pricing
        </Link>
      </p>
      {override.on && (
        <div className={formStyles.field}>
          <label htmlFor="unique-rate" className={formStyles.label}>
            Rate for this piece
          </label>
          <div className={c(formStyles.money, styles.rateBox)}>
            <Input
              id="unique-rate"
              type="text"
              inputMode="decimal"
              size="bare"
              className={formStyles.moneyField}
              inputClassName={formStyles.moneyInput}
              value={override.pct}
              invalid={!!errorOf('pct')}
              aria-describedby="unique-rate-help"
              onChange={(e) => change({ pct: e.target.value })}
            />
            <span aria-hidden className={styles.unit}>
              %
            </span>
          </div>
          <ErrorText>{errorOf('pct')}</ErrorText>
          <p id="unique-rate-help" className={formStyles.help}>
            It replaces the general rate for this piece. Empty means the general rate applies.
            {example &&
              pct !== null &&
              ` At ${formatCutPct(pct)}: commission ${euros(example.commissionCents)}, artist earns ${euros(example.artistCents)}.`}
          </p>
        </div>
      )}
      <p className={formStyles.help}>
        Artists and gallerists never see this control. They see only the rate that applies and what
        the artist earns, in the box above. Set it before you approve the piece, and tell the artist
        why, so the change is agreed before it goes on sale. Open orders keep the rate they were
        placed with.
      </p>
      <div className={formStyles.field}>
        <label htmlFor="unique-rate-note" className={formStyles.label}>
          Internal note (optional, only you see it)
        </label>
        <Input
          id="unique-rate-note"
          type="text"
          size="bare"
          inputClassName={formStyles.input}
          value={override.note}
          maxLength={NOTE_LIMIT}
          placeholder="e.g. Large sculpture, crate and two-person handling"
          onChange={(e) => change({ note: e.target.value })}
        />
      </div>
    </UniqueRow>
  )
}
