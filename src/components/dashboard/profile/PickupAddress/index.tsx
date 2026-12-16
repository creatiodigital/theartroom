'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { savePickupAddress } from '@/app/dashboard/profile/pickup-address/actions'
import { AdminBreadcrumb } from '@/components/admin/ui/AdminBreadcrumb'
import { AdminCheckbox } from '@/components/admin/ui/AdminCheckbox'
import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { Callout } from '@/components/admin/ui/Callout'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { AccessFields, CollectFields } from '@/components/dashboard/PickupAddressFields'
import { PROFILE_PATH } from '@/components/dashboard/shell/studioNav'
import { StudioPanel } from '@/components/dashboard/StudioPanel'
import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'
import { Button } from '@/components/ui/Button'
import { ErrorText } from '@/components/ui/ErrorText'
import { useFormValidation } from '@/hooks/useFormValidation'
import { PICKUP_ADDRESS_REFUSED } from '@/lib/gallerists/permissions'
import {
  pickupFieldValues,
  pickupFormFrom,
  pickupValidators,
  type PickupAddress,
  type PickupForm,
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

  const [initial] = useState(() => pickupFormFrom(address, contact, countries))
  const [form, setForm] = useState(initial)
  const [baseline, setBaseline] = useState(initial)
  const [seenAt, setSeenAt] = useState(updatedAt)
  // Confirmed with every save, so a saved address starts confirmed.
  const [handover, setHandover] = useState(address !== null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)

  const { validateAll, handleChange, fieldError } = useFormValidation(HANDOVER_VALIDATORS)

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline)

  /** Changes the form, and clears the errors it fixes (never adds one before a Save). */
  const change = (patch: Partial<PickupForm>) => {
    // Over the form as it is now: a suggestion's details arrive a moment after they were asked for.
    setForm((current) => ({ ...current, ...patch }))
    setSaved(false)
    const values = pickupFieldValues({ ...form, ...patch })
    for (const key of Object.keys(values) as (keyof typeof values)[]) {
      const changed = key === 'hours' ? 'from' in patch || 'to' in patch : key in patch
      if (changed) handleChange(key, values[key])
    }
  }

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

  return (
    <form onSubmit={handleSubmit} noValidate className={styles.form}>
      <Callout tone="info" title="Private.">
        Only The Art Room and the courier see this address. Buyers see only the city and country, as
        “Ships from Lisbon, Portugal”. Gallerists never see it.
      </Callout>

      <StudioPanel title="Where we collect" className={styles.panel}>
        <CollectFields
          form={form}
          onChange={change}
          fieldError={fieldError}
          countries={countries}
          autocomplete={autocomplete}
          addressKnown={address !== null}
        />
      </StudioPanel>

      <StudioPanel title="Access for the courier" className={styles.panel}>
        <AccessFields form={form} onChange={change} fieldError={fieldError} />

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
