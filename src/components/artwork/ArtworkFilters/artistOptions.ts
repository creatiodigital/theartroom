import type { SelectOption } from '@/components/ui/SelectDropdown'

/** The Artist menu, by last name: only who is on the page is ever offered. */
export const artistOptions = (
  works: { artistName: string; artistLastName: string }[],
): SelectOption[] => {
  const lastNames = new Map(works.map((work) => [work.artistName, work.artistLastName]))
  const sortKey = (name: string) => lastNames.get(name) || name
  const names = [...lastNames.keys()]
    .filter(Boolean)
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)) || a.localeCompare(b))
  return [
    { value: '', label: 'All artists' },
    ...names.map((name) => ({ value: name, label: name })),
  ]
}
