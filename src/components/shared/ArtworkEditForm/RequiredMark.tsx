import styles from './ArtworkEditForm.module.scss'

/** "Required" beside a field's label while it's empty. Screen readers have it from the field. */
export const RequiredMark = () => (
  <span aria-hidden className={styles.requiredMark}>
    Required
  </span>
)
