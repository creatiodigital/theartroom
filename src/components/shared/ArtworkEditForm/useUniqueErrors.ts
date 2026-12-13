import { useState } from 'react'

import { uniqueErrors, type UniqueField, type UniqueForm } from './uniqueForm'

/** The house rule (useFormValidation): silent until a Save finds errors, then each clears once fixed. */
export function useUniqueErrors(form: UniqueForm) {
  const [failed, setFailed] = useState<readonly string[]>([])
  const errors = uniqueErrors(form)
  return {
    /** Judges the section before a save; false leaves its errors showing. */
    check: () => {
      const found = Object.keys(errors)
      setFailed(found)
      return found.length === 0
    },
    errorOf: (field: UniqueField) => (failed.includes(field) ? errors[field] : undefined),
  }
}
