'use client'

import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import c from 'classnames'

import { savePickupAddress } from '@/app/dashboard/profile/pickup-address/actions'
import { AdminBreadcrumb } from '@/components/admin/ui/AdminBreadcrumb'
import { AdminCheckbox } from '@/components/admin/ui/AdminCheckbox'
import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { Callout } from '@/components/admin/ui/Callout'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { AddressAutocomplete } from '@/components/checkout/AddressForm/AddressAutocomplete'
import { PROFILE_PATH } from '@/components/dashboard/shell/studioNav'
import { StudioPanel } from '@/components/dashboard/StudioPanel'
import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'
import { Button } from '@/components/ui/Button'
import { ErrorText } from '@/components/ui/ErrorText'
import { Input } from '@/components/ui/Input'
import { useFormValidation } from '@/hooks/useFormValidation'
import type { MappedAddress } from '@/lib/checkout/placeToAddress'
import { PICKUP_ADDRESS_REFUSED } from '@/lib/gallerists/permissions'
import { getCountryName } from '@/lib/print-providers/dialCodes'
import {
  PICKUP_DAYS,
  PICKUP_EXITS,
  PICKUP_LIMITS,
  PICKUP_TIMES,
  pickupFieldValues,
  pickupValidators,
  type PickupAddress,
  type PickupDay,
  type PickupExit,
} from '@/lib/uniqueSales/pickupAddress'
import { required } from '@/lib/validation'

import styles from './PickupAddress.module.scss'

type PickupAddressPageProps = {
  /** Null for whoever may not see it (a gallerist, another admin): the page says so, nothing more. */
  access: {
    artistId: string
    address: PickupAddress | null
    updatedAt: string | null
    /** The artist's name and email, to start a new address from. */
    contact: { name: string; email: string }
    countries: string[]
    /** Address suggestions are on (the server has a Maps key). */
    autocomplete: boolean
  } | null
}

/** The form: every line a string, and no way out chosen yet. */
type Form = Required<Omit<PickupAddress, 'exit'>> & { exit: PickupExit | '' }

const HANDOVER_VALIDATORS = {
  ...pickupValidators,
  handover: required('Please confirm someone will be there.'),
}

const TITLE = 'Pickup address for originals'

/**
 * Artist studio › Profile › Pickup address for originals (docs/unique-sales UQ3,
 * designs/2026-12/StudioPickupAddress.dc.html): where the courier collects a sold original.
 */
export function PickupAddressPage({ access }: PickupAddressPageProps) {
  return (
    <div className={page.page}>
      <AdminBreadcrumb
        items={[{ label: 'Profile', href: PROFILE_PATH }, { label: 'Pickup address' }]}
      />
      <AdminPageHeader
        title={TITLE}
        description="Where the courier collects your originals, door to door, when one sells. You fill this in once; it’s used for every sale. Needed before any original can go on sale."
      />
      {access ? (
        <PickupAddressForm {...access} />
      ) : (
        <Callout tone="info" title="Private.">
          {PICKUP_ADDRESS_REFUSED}
        </Callout>
      )}
    </div>
  )
}

function PickupAddressForm({
  artistId,
  address,
  updatedAt,
  contact,
  countries,
  autocomplete,
}: NonNullable<PickupAddressPageProps['access']>) {
  const router = useRouter()

  const acceptedCountry = (code: string) => (countries.includes(code) ? code : '')

  const [initial] = useState<Form>(() => ({
    contactName: contact.name,
    company: '',
    line1: '',
    line2: '',
    city: '',
    postalCode: '',
    region: '',
    country: '',
    phone: '',
    email: contact.email,
    days: ['mon', 'tue', 'wed', 'thu', 'fri'],
    from: '10:00',
    to: '17:00',
    exit: '',
    vanCanPark: false,
    accessNotes: '',
    ...address,
    // The list may have changed since.
    ...(address && { country: acceptedCountry(address.country) }),
  }))
  const [form, setForm] = useState(initial)
  const [baseline, setBaseline] = useState(initial)
  const [seenAt, setSeenAt] = useState(updatedAt)
  // Confirmed with every save, so a saved address starts confirmed.
  const [handover, setHandover] = useState(address !== null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)

  // One way, as the checkout: an address already there, "Enter address manually", or suggestions
  // that stopped working.
  const [manualEntry, setManualEntry] = useState(address !== null)
  const [lookupFailed, setLookupFailed] = useState(false)
  const suggesting = autocomplete && !manualEntry

  const { validateAll, handleChange, fieldError } = useFormValidation(HANDOVER_VALIDATORS)

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline)

  /** Changes the form, and clears the errors it fixes (never adds one before a Save). */
  const change = (patch: Partial<Form>) => {
    // Over the form as it is now: a suggestion's details arrive a moment after they were asked for.
    setForm((current) => ({ ...current, ...patch }))
    setSaved(false)
    const values = pickupFieldValues({ ...form, ...patch })
    for (const key of Object.keys(values) as (keyof typeof values)[]) {
      const changed = key === 'hours' ? 'from' in patch || 'to' in patch : key in patch
      if (changed) handleChange(key, values[key])
    }
  }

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
      ...(place.countryCode && { country: acceptedCountry(place.countryCode) }),
    })

  const countryOptions = useMemo(
    () =>
      countries
        .map((code) => ({ code, label: getCountryName(code) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [countries],
  )

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    setSaved(false)
    const { exit } = form
    if (!validateAll({ ...pickupFieldValues(form), handover: handover ? 'yes' : '' }) || !exit) {
      return
    }

    setSaving(true)
    try {
      const result = await savePickupAddress({ artistId, seenAt, address: { ...form, exit } })
      if (result.ok) {
        setSeenAt(result.updatedAt)
        setBaseline(form)
        setManualEntry(true)
        setSaved(true)
      } else {
        setError(result.error)
      }
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  // Unsaved changes: closing the tab or reloading asks first (as the profile).
  useEffect(() => {
    if (!dirty) return
    const askFirst = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', askFirst)
    return () => window.removeEventListener('beforeunload', askFirst)
  }, [dirty])

  /** Chrome fills only the tokens it knows: kept off the address while ours suggests. */
  const addressToken = (token: string) => (suggesting ? `${token}-search` : token)

  return (
    <form onSubmit={handleSubmit} noValidate className={styles.form}>
      <Callout tone="info" title="Private.">
        Only The Art Room and the courier see this address. Buyers see only the city and country, as
        “Ships from Lisbon, Portugal”. Gallerists never see it.
      </Callout>

      <StudioPanel title="Where we collect" className={styles.panel}>
        <div className={page.field} data-error={fieldError('country') ? 'true' : undefined}>
          <AdminSelect
            id="pickup-country"
            size="form"
            label="Country"
            value={form.country}
            onChange={changeCountry}
            aria-describedby="pickup-country-help"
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
          <p id="pickup-country-help" className={page.help}>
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
      </StudioPanel>

      <StudioPanel title="Access for the courier" className={styles.panel}>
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
          <label htmlFor="pickup-notes" className={page.label}>
            Notes for the courier (optional)
          </label>
          <textarea
            id="pickup-notes"
            className={page.textarea}
            rows={3}
            maxLength={PICKUP_LIMITS.notes}
            value={form.accessNotes}
            onChange={(event) => change({ accessNotes: event.target.value })}
            placeholder="Which bell to ring, the size of the elevator…"
          />
        </div>

        <div className={page.field} data-error={fieldError('handover') ? 'true' : undefined}>
          <AdminCheckbox
            id="pickup-handover"
            label="I or someone I trust will be there to hand over the parcel on the booked day. If not, I’ll rebook through The Art Room in advance."
            checked={handover}
            onChange={(checked) => {
              setHandover(checked)
              handleChange('handover', checked ? 'yes' : '')
            }}
          />
          <ErrorText className={page.fieldError}>{fieldError('handover')}</ErrorText>
        </div>
      </StudioPanel>

      <StudioPanel
        title="If you move or travel"
        description="Change the address here before a piece sells. If one of your originals is already sold and waiting for pickup, write to us first: the booked pickup uses the address it was sold with."
      />

      {error && (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      )}
      {saved && (
        <FeedbackBar tone="success" onDismiss={() => setSaved(false)}>
          Pickup address saved.
        </FeedbackBar>
      )}

      <div className={styles.actions}>
        <Button
          variant="bare"
          font="dashboard"
          className={page.outline}
          disabled={saving}
          onClick={() => (dirty ? setConfirmingDiscard(true) : router.push(PROFILE_PATH))}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant="bare"
          font="dashboard"
          className={page.primary}
          disabled={saving}
        >
          {saving ? 'Saving…' : 'Save pickup address'}
        </Button>
      </div>

      {confirmingDiscard && (
        <AdminConfirmModal
          title="Discard changes?"
          message="Your changes since the last save will be lost."
          confirmLabel="Discard"
          destructive
          onConfirm={() => router.push(PROFILE_PATH)}
          onCancel={() => setConfirmingDiscard(false)}
        />
      )}
    </form>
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
