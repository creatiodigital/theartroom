import { Check } from '@phosphor-icons/react'

import { Button } from '@/components/ui/Button'
import { SelectDropdown, type SelectOption } from '@/components/ui/SelectDropdown'

import styles from './ArtworkFilters.module.scss'

export { artistOptions } from './artistOptions'

type FilterMenu = {
  /** "Artist": what the menu is read out as. */
  label: string
  options: SelectOption[]
  value: string
  onChange: (value: string) => void
}

type ArtworkFiltersProps = {
  menus: FilterMenu[]
  /** A checkbox after the menus: Originals' "Available only". */
  checkbox?: { label: string; checked: boolean; onChange: (checked: boolean) => void }
  /** "3 originals": not shown (owner, 2026-11-12: no counts), read out when a filter changes it. */
  count: string
}

/**
 * The filter bar over the grid of Originals (Artist, Medium, Available only) and of Prints (Artist,
 * Edition): one bar for both (owner, 2026-12-16), between two hairlines, stacked full width on
 * phones.
 */
export const ArtworkFilters = ({ menus, checkbox, count }: ArtworkFiltersProps) => (
  <div className={styles.filters}>
    {menus.map(({ label, options, value, onChange }) => (
      <SelectDropdown
        key={label}
        options={options}
        value={value}
        onChange={onChange}
        variant="field"
        inlineLabel={label}
        className={styles.menu}
      />
    ))}
    {checkbox && (
      <Button
        variant="bare"
        role="checkbox"
        aria-checked={checkbox.checked}
        className={styles.check}
        onClick={() => checkbox.onChange(!checkbox.checked)}
      >
        <span className={styles.box} aria-hidden>
          {checkbox.checked && <Check size={14} weight="bold" />}
        </span>
        {checkbox.label}
      </Button>
    )}
    <p className="sr-only" aria-live="polite">
      {count}
    </p>
  </div>
)
