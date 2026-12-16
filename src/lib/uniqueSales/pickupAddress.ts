import {
  email,
  minLength,
  name,
  phone,
  postalCode,
  required,
  type Validator,
} from '@/lib/validation'

/**
 * Where the courier collects an artist's originals (docs/unique-sales UQ3): `User.pickupAddress`,
 * and later `Artwork.shipFromAddress`, in this shape. Pure, so the form and the server share the
 * rules; the server's own check is ./parsePickupAddress. PRIVATE: see `canSeePickupAddress`.
 */

export const PICKUP_DAYS = [
  { id: 'mon', short: 'Mon', name: 'Monday' },
  { id: 'tue', short: 'Tue', name: 'Tuesday' },
  { id: 'wed', short: 'Wed', name: 'Wednesday' },
  { id: 'thu', short: 'Thu', name: 'Thursday' },
  { id: 'fri', short: 'Fri', name: 'Friday' },
  { id: 'sat', short: 'Sat', name: 'Saturday' },
] as const
export type PickupDay = (typeof PICKUP_DAYS)[number]['id']

/** How the parcel leaves the building: one of them. */
export const PICKUP_EXITS = [
  { id: 'ground_floor', label: 'Ground floor' },
  { id: 'elevator', label: 'Elevator' },
  { id: 'stairs', label: 'Stairs only' },
] as const
export type PickupExit = (typeof PICKUP_EXITS)[number]['id']

/** Every half hour from 07:00 to 21:00, so a time is picked, never typed. */
export const PICKUP_TIMES: readonly string[] = Array.from({ length: 29 }, (_, i) => {
  const minutes = 7 * 60 + i * 30
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${minutes % 60 ? '30' : '00'}`
})

export type PickupAddress = {
  contactName: string
  /** Studio or company. */
  company?: string
  line1: string
  /** Building, floor, door. */
  line2?: string
  city: string
  postalCode: string
  region?: string
  /** ISO code, one of PICKUP_COUNTRIES. */
  country: string
  phone: string
  email: string
  days: PickupDay[]
  from: string
  to: string
  exit: PickupExit
  vanCanPark: boolean
  accessNotes?: string
}

export const PICKUP_LIMITS = { line: 200, phone: 32, notes: 1000 } as const

export type PickupField =
  | 'country'
  | 'contactName'
  | 'line1'
  | 'city'
  | 'postalCode'
  | 'phone'
  | 'email'
  | 'days'
  | 'hours'
  | 'exit'

/** One value per rule: the days joined, the hours as "10:00-17:00" (`pickupFieldValues`). */
export const pickupValidators: Record<PickupField, Validator> = {
  country: required('Please choose a country.'),
  contactName: name('Please enter a contact name.'),
  line1: minLength(3, 'Please enter the street address.'),
  city: minLength(2, 'Please enter a city.'),
  postalCode: postalCode(),
  phone: phone(),
  email: email(),
  days: required('Please choose at least one day.'),
  hours: (value) => {
    const [from, to] = value.split('-')
    return from < to ? undefined : 'The end time must be after the start time.'
  },
  exit: required('Please choose how the parcel gets out.'),
}

/** The form: every line a string, and maybe no way out chosen yet. */
export type PickupForm = Required<Omit<PickupAddress, 'exit'>> & { exit: PickupExit | '' }

/** A saved address to edit, or a new one that starts from the artist's name and email. */
export const pickupFormFrom = (
  address: PickupAddress | null,
  contact: { name: string; email: string },
  countries: readonly string[],
): PickupForm => ({
  contactName: contact.name,
  company: '',
  line1: '',
  line2: '',
  city: '',
  postalCode: '',
  region: '',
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
  country: address && countries.includes(address.country) ? address.country : '',
})

export const pickupFieldValues = (
  address: Omit<PickupAddress, 'exit'> & { exit: PickupExit | '' },
): Record<PickupField, string> => ({
  country: address.country,
  contactName: address.contactName,
  line1: address.line1,
  city: address.city,
  postalCode: address.postalCode,
  phone: address.phone,
  email: address.email,
  days: address.days.join(','),
  hours: `${address.from}-${address.to}`,
  exit: address.exit,
})
