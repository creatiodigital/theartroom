'use client'

import Link from 'next/link'

import { AccessFields, CollectFields } from '@/components/dashboard/PickupAddressFields'
import { RadioGroup } from '@/components/ui/RadioGroup'
import { PICKUP_ADDRESS_REFUSED } from '@/lib/gallerists/permissions'
import { getCountryName } from '@/lib/print-providers/dialCodes'
import type { PickupForm } from '@/lib/uniqueSales/pickupAddress'

import formStyles from './ArtworkEditForm.module.scss'
import type { UniqueSectionProps } from './UniquePieceSection'
import { UniqueRow } from './UniqueRow'

import styles from './UniquePieceSection.module.scss'

/**
 * Where the courier collects this piece: the artist's pickup address, or one of its own. PRIVATE:
 * whoever may not see an address (`canSeePickupAddress`) receives none, and reads only whether
 * there is one.
 */
export function UniqueShipsFrom({
  form,
  view,
  viewer,
  onChange,
  errorOf,
}: Pick<UniqueSectionProps, 'form' | 'view' | 'viewer' | 'onChange' | 'errorOf'>) {
  const { ships } = form
  const { addressForm } = view

  if (!ships || !addressForm) {
    return (
      <UniqueRow step="pickup" title="Ships from">
        <p className={styles.line}>
          {view.pickup === 'missing'
            ? 'The artist hasn’t added their pickup address yet.'
            : view.shipsFromOther
              ? 'An address for this piece only.'
              : 'The artist’s pickup address.'}
        </p>
        <p className={formStyles.help}>{PICKUP_ADDRESS_REFUSED}</p>
      </UniqueRow>
    )
  }

  const isArtist = viewer === 'artist'
  const place = view.pickupPlace
    ? `${view.pickupPlace.city}, ${getCountryName(view.pickupPlace.country)}`
    : 'Not added yet'
  const changeAddress = (patch: Partial<PickupForm>) =>
    onChange((current) => ({
      ...current,
      ships: current.ships && {
        ...current.ships,
        address: { ...current.ships.address, ...patch },
      },
    }))

  return (
    <UniqueRow step="pickup" title="Ships from">
      <RadioGroup<'profile' | 'other'>
        name="uniqueShipsFrom"
        direction="column"
        options={[
          {
            value: 'profile',
            label: isArtist ? 'My pickup address' : 'The artist’s pickup address',
            description: place,
          },
          {
            value: 'other',
            label: 'A different address for this piece',
            description: 'Optional, for example a second studio or storage',
          },
        ]}
        value={ships.from}
        onChange={(from) =>
          onChange((current) => ({
            ...current,
            ships: current.ships && { ...current.ships, from },
          }))
        }
      />
      {isArtist && (
        <p className={formStyles.help}>
          <Link href="/dashboard/profile/pickup-address" className={styles.link}>
            {view.pickupPlace
              ? 'Edit your pickup address in Profile'
              : 'Add your pickup address in Profile'}
          </Link>
          {!view.pickupPlace && '. It’s needed once, before any original can go on sale.'}
        </p>
      )}
      {ships.from === 'other' && (
        <div className={styles.address}>
          <CollectFields
            form={ships.address}
            onChange={changeAddress}
            fieldError={errorOf}
            countries={addressForm.countries}
            autocomplete={addressForm.autocomplete}
            addressKnown={ships.address.line1 !== ''}
          />
          <AccessFields form={ships.address} onChange={changeAddress} fieldError={errorOf} />
        </div>
      )}
      <p className={formStyles.help}>
        Shipping is quoted from the address chosen here. Buyers see only the city and country.
        Change it before the piece sells.
      </p>
    </UniqueRow>
  )
}
