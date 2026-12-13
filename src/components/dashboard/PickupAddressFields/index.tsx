'use client'

import { useId, useMemo, useState, type ReactNode } from 'react'
import c from 'classnames'

import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { AddressAutocomplete } from '@/components/checkout/AddressForm/AddressAutocomplete'
import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'
import { Button } from '@/components/ui/Button'
import { ErrorText } from '@/components/ui/ErrorText'
import { Input } from '@/components/ui/Input'
import type { MappedAddress } from '@/lib/checkout/placeToAddress'
import { getCountryName } from '@/lib/print-providers/dialCodes'
import {
  PICKUP_DAYS,
  PICKUP_EXITS,
  PICKUP_LIMITS,
  PICKUP_TIMES,
  type PickupDay,
  type PickupField,
  type PickupForm,
} from '@/lib/uniqueSales/pickupAddress'

import styles from './PickupAddressFields.module.scss'

/**
 * Where the courier collects an original (docs/unique-sales): the artist's pickup address in their
 * Profile (UQ3), and an artwork's own "different address for this piece" (UQ4). The same fields, the
 * same rules; whoever renders them holds the form and its errors.
 */

type FieldsProps = {
  form: PickupForm
  /** Merge the patch over the form as it is THEN: a suggestion's details arrive a moment later. */
  onChange: (patch: Partial<PickupForm>) => void
  fieldError: (field: PickupField) => string | undefined
}

/** Where we collect: country, contact, address, phone and email. */
export function CollectFields({
  form,
  onChange: change,
  fieldError,
  countries,
  autocomplete,
  addressKnown,
}: FieldsProps & {
  countries: readonly string[]
  /** Address suggestions are on (the server has a Maps key). */
  autocomplete: boolean
  /** It starts from a saved address: typed by hand, no suggestions. */
  addressKnown: boolean
}) {
  const countryId = useId()
  // One way, as the checkout: an address already there, "Enter address manually", or suggestions
  // that stopped working.
  const [manualEntry, setManualEntry] = useState(addressKnown)
  const [lookupFailed, setLookupFailed] = useState(false)
  const suggesting = autocomplete && !manualEntry

  // An address means something in one country only (as the checkout): a new country empties it.
  const changeCountry = (country: string) => {
    change({ country, line1: '', line2: '', city: '', postalCode: '', region: '' })
    if (!lookupFailed) setManualEntry(false)
  }

  const applyPlace = (place: MappedAddress) =>
    change({
      line1: place.address1,
      city: place.city,
      postalCode: place.postalCode,
      region: place.stateOrRegion,
      // What they typed there stays when Google has nothing for it.
      ...(place.address2 && { line2: place.address2 }),
      // Google read the address: its country wins (as the checkout). One we don't collect from
      // leaves the country to choose, and can't be saved.
      ...(place.countryCode && {
        country: countries.includes(place.countryCode) ? place.countryCode : '',
      }),
    })

  const countryOptions = useMemo(
    () =>
      countries
        .map((code) => ({ code, label: getCountryName(code) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [countries],
  )

  /** Chrome fills only the tokens it knows: kept off the address while ours suggests. */
  const addressToken = (token: string) => (suggesting ? `${token}-search` : token)

  return (
    <>
      <div className={page.field} data-error={fieldError('country') ? 'true' : undefined}>
        <AdminSelect
          id={countryId}
          size="form"
          label="Country"
          value={form.country}
          onChange={changeCountry}
          aria-describedby={`${countryId}-help`}
        >
          <option value="" disabled>
            Select a country…
          </option>
          {countryOptions.map(({ code, label }) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </AdminSelect>
        <ErrorText className={page.fieldError}>{fieldError('country')}</ErrorText>
        <p id={`${countryId}-help`} className={page.help}>
          Only countries where we can guarantee a safe pickup are listed: elsewhere, customs or
          couriers are too unreliable for an original. Not yours? You can still sell prints.
        </p>
      </div>

      <div className={styles.two}>
        <TextField
          label="Contact name"
          autoComplete="name"
          value={form.contactName}
          onChange={(contactName) => change({ contactName })}
          error={fieldError('contactName')}
        />
        <TextField
          label="Studio or company (optional)"
          autoComplete="organization"
          value={form.company}
          onChange={(company) => change({ company })}
        />
      </div>

      <TextField
        label="Address"
        autoComplete="address-line1"
        value={form.line1}
        onChange={(line1) => change({ line1 })}
        error={fieldError('line1')}
        control={
          suggesting
            ? (id) => (
                <AddressAutocomplete
                  tone="studio"
                  inputId={id}
                  inputClassName={page.input}
                  value={form.line1}
                  onChange={(line1) => change({ line1 })}
                  countryCode={form.country}
                  onPlaceSelected={applyPlace}
                  onUnavailable={() => {
                    setLookupFailed(true)
                    setManualEntry(true)
                  }}
                  invalid={!!fieldError('line1')}
                />
              )
            : undefined
        }
      >
        {suggesting && !form.country && (
          <p className={page.help}>Choose a country above to see address suggestions.</p>
        )}
        {suggesting && (
          <Button
            variant="bare"
            font="dashboard"
            className={styles.manual}
            onClick={() => setManualEntry(true)}
          >
            Enter address manually
          </Button>
        )}
        {lookupFailed && (
          <p className={page.help}>
            Address suggestions aren’t available right now. Please type the address.
          </p>
        )}
      </TextField>

      <TextField
        label="Building, floor, door (optional)"
        autoComplete={addressToken('address-line2')}
        value={form.line2}
        onChange={(line2) => change({ line2 })}
      />

      <div className={styles.three}>
        <TextField
          label="Postal code"
          autoComplete={addressToken('postal-code')}
          value={form.postalCode}
          onChange={(value) => change({ postalCode: value })}
          error={fieldError('postalCode')}
        />
        <TextField
          label="City"
          autoComplete={addressToken('address-level2')}
          value={form.city}
          onChange={(city) => change({ city })}
          error={fieldError('city')}
        />
        <TextField
          label="Region (optional)"
          autoComplete={addressToken('address-level1')}
          value={form.region}
          onChange={(region) => change({ region })}
        />
      </div>

      <div className={styles.two}>
        <TextField
          label="Phone, for the courier"
          type="tel"
          autoComplete="tel"
          maxLength={PICKUP_LIMITS.phone}
          value={form.phone}
          onChange={(value) => change({ phone: value })}
          error={fieldError('phone')}
        />
        <TextField
          label="Email for pickup notices"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={(value) => change({ email: value })}
          error={fieldError('email')}
        />
      </div>
    </>
  )
}

/** Access for the courier: days, hours, the way out, notes. */
export function AccessFields({ form, onChange: change, fieldError }: FieldsProps) {
  const notesId = useId()
  return (
    <>
      <ChipGroup
        label="When can the courier come?"
        error={fieldError('days')}
        chips={PICKUP_DAYS.map((day) => ({
          key: day.id,
          label: day.short,
          name: day.name,
          pressed: form.days.includes(day.id),
          onClick: () => change({ days: toggleDay(form.days, day.id) }),
        }))}
      />
      <div className={page.field} data-error={fieldError('hours') ? 'true' : undefined}>
        <div className={styles.hours}>
          <AdminSelect
            size="form"
            label="From"
            hideLabel
            value={form.from}
            onChange={(from) => change({ from })}
          >
            <TimeOptions />
          </AdminSelect>
          <span>to</span>
          <AdminSelect
            size="form"
            label="Until"
            hideLabel
            value={form.to}
            onChange={(to) => change({ to })}
          >
            <TimeOptions />
          </AdminSelect>
        </div>
        <ErrorText className={page.fieldError}>{fieldError('hours')}</ErrorText>
      </div>

      <ChipGroup
        label="Getting the parcel out"
        error={fieldError('exit')}
        chips={[
          ...PICKUP_EXITS.map((exit) => ({
            key: exit.id,
            label: exit.label,
            pressed: form.exit === exit.id,
            onClick: () => change({ exit: exit.id }),
          })),
          {
            key: 'van',
            label: 'Large van can park nearby',
            pressed: form.vanCanPark,
            onClick: () => change({ vanCanPark: !form.vanCanPark }),
          },
        ]}
      />

      <div className={page.field}>
        <label htmlFor={notesId} className={page.label}>
          Notes for the courier (optional)
        </label>
        <textarea
          id={notesId}
          className={page.textarea}
          rows={3}
          maxLength={PICKUP_LIMITS.notes}
          value={form.accessNotes}
          onChange={(event) => change({ accessNotes: event.target.value })}
          placeholder="Which bell to ring, the size of the elevator…"
        />
      </div>
    </>
  )
}

const toggleDay = (days: PickupDay[], day: PickupDay): PickupDay[] =>
  PICKUP_DAYS.map(({ id }) => id).filter((id) =>
    id === day ? !days.includes(id) : days.includes(id),
  )

const TimeOptions = () =>
  PICKUP_TIMES.map((time) => (
    <option key={time} value={time}>
      {time}
    </option>
  ))

type TextFieldProps = {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  type?: 'text' | 'tel' | 'email'
  autoComplete?: string
  maxLength?: number
  /** Instead of the plain input (the address with suggestions). */
  control?: (id: string) => ReactNode
  /** Under the field. */
  children?: ReactNode
}

function TextField({
  label,
  value,
  onChange,
  error,
  type = 'text',
  autoComplete,
  maxLength = PICKUP_LIMITS.line,
  control,
  children,
}: TextFieldProps) {
  const id = useId()
  return (
    <div className={page.field}>
      <label htmlFor={id} className={page.label}>
        {label}
      </label>
      {control ? (
        control(id)
      ) : (
        <Input
          id={id}
          type={type}
          size="bare"
          inputClassName={page.input}
          autoComplete={autoComplete}
          maxLength={maxLength}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          invalid={!!error}
        />
      )}
      <ErrorText className={page.fieldError}>{error}</ErrorText>
      {children}
    </div>
  )
}

type ChipGroupProps = {
  label: string
  error?: string
  chips: { key: string; label: string; name?: string; pressed: boolean; onClick: () => void }[]
}

function ChipGroup({ label, error, chips }: ChipGroupProps) {
  const id = useId()
  return (
    <div
      role="group"
      aria-labelledby={id}
      className={page.field}
      data-error={error ? 'true' : undefined}
    >
      <span id={id} className={page.label}>
        {label}
      </span>
      <div className={styles.chips}>
        {chips.map((chip) => (
          <Button
            key={chip.key}
            variant="bare"
            font="dashboard"
            className={c(styles.chip, chip.pressed && styles.chipOn)}
            aria-pressed={chip.pressed}
            aria-label={chip.name}
            onClick={chip.onClick}
          >
            {chip.label}
          </Button>
        ))}
      </div>
      <ErrorText className={page.fieldError}>{error}</ErrorText>
    </div>
  )
}
