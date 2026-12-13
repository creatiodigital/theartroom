'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { ArrowSquareOut } from '@phosphor-icons/react'
import c from 'classnames'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { Callout } from '@/components/admin/ui/Callout'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { SaveBar } from '@/components/admin/ui/SaveBar'
import {
  ReadOnlyScope,
  useGuardedEditor,
  type DraftField,
  type GuardedEditor,
} from '@/components/gallerist/locks'
import { ErrorText } from '@/components/ui/ErrorText'
import { ImageUploader } from '@/components/ui/ImageUploader'
import { Input } from '@/components/ui/Input'
import { RichTextEditor } from '@/components/ui/RichTextEditor'
import { useEffectiveUser } from '@/hooks/useEffectiveUser'
import { useFormValidation } from '@/hooks/useFormValidation'
import { isEmail, required } from '@/lib/validation'

import { PICKUP_ADDRESS_PATH } from '../shell/studioNav'
import { StudioPanel } from '../StudioPanel'
import page from '../StudioPanel/studioPage.module.scss'
import styles from './profile.module.scss'

type User = {
  id: string
  name: string
  lastName: string
  handler: string
  biography: string
  email: string | null
  profileImageUrl: string | null
  signatureUrl: string | null
  /** docs/gallerists G3: sent back with the save (the stale-save check). */
  editVersion?: number
}

/**
 * The artist's pickup address for originals (docs/unique-sales UQ3), which has a page of its own:
 * on file or not; private to whoever may not see it (a gallerist, another admin).
 */
export type PickupStatus = 'added' | 'missing' | 'private'

/** What the form sends; also its last loaded or saved values (the save bar's baseline). */
type ProfileForm = {
  name: string
  lastName: string
  handler: string
  biography: string
  email: string
}

/** The bar's Save changes submits this form (Enter in its fields too). */
const PROFILE_FORM_ID = 'profile-form'

const profileValidators = {
  name: required('Please enter your first name.'),
  lastName: required('Please enter your last name.'),
  handler: required('Please enter a profile URL.'),
  // Required + format-checked.
  email: (value: string) =>
    !value.trim()
      ? 'Please enter your email address.'
      : isEmail(value)
        ? undefined
        : 'Please enter a valid email address.',
}

export const DashboardProfilePage = ({ pickup }: { pickup: PickupStatus }) => {
  const { effectiveUser, status: sessionStatus } = useEffectiveUser()

  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadingSignature, setUploadingSignature] = useState(false)
  const [error, setError] = useState('')
  const [profileImageError, setProfileImageError] = useState('')
  const [signatureError, setSignatureError] = useState('')
  const [success, setSuccess] = useState('')

  const [formData, setFormData] = useState({
    name: '',
    lastName: '',
    handler: '',
    biography: '',
    email: '',
  })

  // The save bar's state (display only: nothing here is sent). The baseline is
  // the last loaded or saved form; the biography editor's own rewrite of the
  // loaded text (reported once through onReady) is not a change.
  const [baseline, setBaseline] = useState<ProfileForm | null>(null)
  const [editorBio, setEditorBio] = useState<string | null>(null)
  // The form a refused save sent, while nothing has changed since (questions.md Q80).
  const [failedKey, setFailedKey] = useState<string | null>(null)
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)
  // questions.md Q128 (d): Remove takes effect at once, so it asks first.
  const [confirmingRemove, setConfirmingRemove] = useState<'image' | 'signature' | null>(null)

  // docs/gallerists G3: the lock, the draft and the version check; the save reaches it here. A
  // reload (after a takeover, Start editing, Open latest version) remounts the biography editor.
  const guardRef = useRef<GuardedEditor | null>(null)
  const [loadCount, setLoadCount] = useState(0)

  // Fetch user data
  const fetchUser = useCallback(async () => {
    if (!effectiveUser?.id) return

    try {
      const response = await fetch(`/api/users/${effectiveUser.id}`)
      if (!response.ok) {
        setError('Failed to load profile')
        return
      }
      const data = await response.json()
      setUser(data)
      const loaded = {
        name: data.name || '',
        lastName: data.lastName || '',
        handler: data.handler || '',
        biography: data.biography || '',
        email: data.email || '',
      }
      setFormData(loaded)
      setBaseline(loaded)
      setEditorBio(null)
      setFailedKey(null)
      setLoadCount((count) => count + 1)
    } catch {
      setError('Failed to load profile')
    } finally {
      setLoading(false)
    }
  }, [effectiveUser?.id])

  useEffect(() => {
    if (effectiveUser?.id) void fetchUser()
  }, [effectiveUser?.id, fetchUser])

  const {
    validateAll,
    handleChange: validateField,
    fieldError,
    reset: resetValidation,
  } = useFormValidation(profileValidators)

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    setSuccess('')
    // Live-clear validation errors for the validated fields (the `if` also
    // narrows the type to the schema keys).
    if (field === 'name' || field === 'lastName' || field === 'handler' || field === 'email') {
      validateField(field, value)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!effectiveUser?.id || guardRef.current?.saveBlocked) return

    const valid = validateAll({
      name: formData.name,
      lastName: formData.lastName,
      handler: formData.handler,
      email: formData.email,
    })
    if (!valid) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const response = await fetch(`/api/users/${effectiveUser.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, editVersion: user?.editVersion }),
      })

      if (!response.ok) {
        setFailedKey(JSON.stringify(formData))
        const data = await response.json()
        // G3: someone else's lock or a newer version; the notices at the top say it.
        if (!guardRef.current?.refused(data)) setError(data.error || 'Failed to update profile')
        setSaving(false)
        return
      }

      const saved = await response.json().catch(() => null)
      setUser((prev) =>
        prev ? { ...prev, editVersion: saved?.editVersion ?? prev.editVersion } : prev,
      )
      guardRef.current?.saved()

      setSuccess('Profile updated successfully!')
      setBaseline(formData)
      setFailedKey(null)
    } catch {
      setError('Something went wrong')
      setFailedKey(JSON.stringify(formData))
    } finally {
      setSaving(false)
    }
  }

  const handleImageUpload = useCallback(
    async (file: File) => {
      if (!effectiveUser?.id) return

      setUploading(true)
      setProfileImageError('')

      try {
        const formData = new FormData()
        formData.append('image', file)

        const response = await fetch(`/api/users/${effectiveUser.id}/image`, {
          method: 'POST',
          body: formData,
        })

        if (!response.ok) {
          const data = await response.json()
          setProfileImageError(data.error || 'Failed to upload image')
          setUploading(false)
          return
        }

        const data = await response.json()
        setUser((prev) => (prev ? { ...prev, profileImageUrl: data.url } : prev))
        setSuccess('Profile image updated!')
      } catch {
        setProfileImageError('Failed to upload image')
      } finally {
        setUploading(false)
      }
    },
    [effectiveUser?.id],
  )

  const handleSignatureUpload = useCallback(
    async (file: File) => {
      if (!effectiveUser?.id) return

      setUploadingSignature(true)
      setSignatureError('')

      try {
        const body = new FormData()
        body.append('image', file)

        const response = await fetch(`/api/users/${effectiveUser.id}/signature`, {
          method: 'POST',
          body,
        })

        const data = await response.json()
        if (!response.ok) {
          setSignatureError(data.error || 'Failed to upload signature')
          setUploadingSignature(false)
          return
        }

        setUser((prev) => (prev ? { ...prev, signatureUrl: data.url } : prev))
        setSuccess('Signature updated!')
      } catch {
        setSignatureError('Failed to upload signature')
      } finally {
        setUploadingSignature(false)
      }
    },
    [effectiveUser?.id],
  )

  const handleRemoveSignature = useCallback(async () => {
    if (!user?.signatureUrl || !effectiveUser?.id) return

    setUploadingSignature(true)
    setSignatureError('')

    try {
      const response = await fetch(`/api/users/${effectiveUser.id}/signature`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        setSignatureError('Failed to remove signature')
        setUploadingSignature(false)
        return
      }

      setUser((prev) => (prev ? { ...prev, signatureUrl: null } : prev))
      setSuccess('Signature removed!')
    } catch {
      setSignatureError('Failed to remove signature')
    } finally {
      setUploadingSignature(false)
    }
  }, [user?.signatureUrl, effectiveUser?.id])

  const handleRemoveImage = useCallback(async () => {
    if (!user?.profileImageUrl || !effectiveUser?.id) return

    setUploading(true)
    setProfileImageError('')

    try {
      const response = await fetch(`/api/users/${effectiveUser.id}/image`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        setProfileImageError('Failed to remove image')
        setUploading(false)
        return
      }

      setUser((prev) => (prev ? { ...prev, profileImageUrl: null } : prev))
      setSuccess('Profile image removed!')
    } catch {
      setProfileImageError('Failed to remove image')
    } finally {
      setUploading(false)
    }
  }, [user?.profileImageUrl, effectiveUser?.id])

  const onBioReady = useCallback((html: string) => setEditorBio(html), [])

  const bioChanged =
    baseline !== null &&
    editorBio !== null &&
    formData.biography !== baseline.biography &&
    formData.biography !== editorBio
  const dirty =
    baseline !== null &&
    (formData.name !== baseline.name ||
      formData.lastName !== baseline.lastName ||
      formData.handler !== baseline.handler ||
      formData.email !== baseline.email ||
      bioChanged)
  const failed = failedKey !== null && failedKey === JSON.stringify(formData)

  // docs/gallerists G3: one person edits a profile at a time (read-only for everyone else, Take
  // over for an admin); what isn't saved when that changes is kept on this device.
  const PROFILE_LABELS: Record<keyof ProfileForm, string> = {
    name: 'First name',
    lastName: 'Last name',
    handler: 'Profile URL',
    email: 'Email',
    biography: 'Biography',
  }
  const guard = useGuardedEditor({
    recordType: 'artist',
    recordId: user?.id ?? null,
    recordLabel: user ? `${user.name} ${user.lastName}`.trim() : 'this profile',
    reload: () => void fetchUser(),
    draftFields: () => {
      if (!baseline) return []
      const fields: DraftField[] = []
      for (const key of Object.keys(PROFILE_LABELS) as (keyof ProfileForm)[]) {
        const changed = key === 'biography' ? bioChanged : formData[key] !== baseline[key]
        if (changed) {
          fields.push({
            key,
            label: PROFILE_LABELS[key],
            value: formData[key],
            html: key === 'biography',
          })
        }
      }
      return fields
    },
    applyDraft: (fields) =>
      setFormData((prev) => ({
        ...prev,
        ...Object.fromEntries(fields.map((field) => [field.key, field.value])),
      })),
  })
  guardRef.current = guard
  const lockState = guard.lock.state
  const readOnlyMessage =
    lockState.status === 'held'
      ? `Read-only while ${lockState.holder.firstName} is editing`
      : lockState.status === 'free'
        ? 'Read-only until you start editing'
        : undefined

  // Discard (asked first) puts back the last loaded or saved form, with no
  // request; the restored fields lose any validation red. The picture and the
  // signature save on their own and are left as they are.
  const confirmDiscard = () => {
    if (baseline) setFormData(baseline)
    resetValidation()
    setFailedKey(null)
    setConfirmingDiscard(false)
  }

  // With unsaved changes, reloading, closing the tab or typing a URL asks the
  // browser's own "Leave site?" (as the page editor, Q81 / Q118). In-app links
  // (the menu) are not caught.
  useEffect(() => {
    if (!dirty) return
    const askFirst = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Older Chrome asks only when returnValue is set.
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', askFirst)
    return () => window.removeEventListener('beforeunload', askFirst)
  }, [dirty])

  // The saved handler's public page, in a new tab (it follows a saved URL change).
  const publicHref = baseline?.handler ? `/artists/${baseline.handler}` : null

  const header = (
    <AdminPageHeader
      title="Profile"
      description="How you appear to visitors on your public artist page."
      actions={
        publicHref ? (
          <Link
            href={publicHref}
            target="_blank"
            rel="noopener noreferrer"
            prefetch={false}
            className={page.outline}
          >
            View my public page
            <ArrowSquareOut size={14} weight="light" aria-hidden />
            <span className="sr-only"> (opens in a new tab)</span>
          </Link>
        ) : undefined
      }
    />
  )

  // Q128 (b): a session without a user id has no profile to load; it stayed on "Loading…" for good.
  const noUserToLoad = sessionStatus !== 'loading' && !effectiveUser?.id
  if (loading && !noUserToLoad) {
    return (
      <div className={page.page}>
        {header}
        <p className={page.status}>Loading profile…</p>
      </div>
    )
  }

  // The record is set only by a load that succeeded (questions.md Q128 a): after
  // a refused or failed one, no form and no save bar, so an empty form can't be
  // saved over the profile.
  if (!user) {
    return (
      <div className={page.page}>
        {header}
        <Callout tone="red" role="alert">
          The profile could not be loaded.
        </Callout>
      </div>
    )
  }

  return (
    <div className={c(page.page, page.withSaveBar)}>
      {header}

      {/* G3: who else is editing, Take over, the stale-save notice, the on-device draft. */}
      {guard.notices}

      <ReadOnlyScope readOnly={guard.readOnly}>
        <StudioPanel
          title="Profile picture"
          description="Upload a photo to personalize your artist profile. This will be displayed on your public page."
        >
          <ImageUploader
            tone="admin"
            disabled={guard.readOnly}
            adminPreview="avatar"
            imageUrl={user.profileImageUrl}
            onUpload={handleImageUpload}
            onRemove={() => setConfirmingRemove('image')}
            uploading={uploading}
            error={profileImageError}
            note="Recommended: JPG, PNG, or WebP. Max 1MB."
          />
        </StudioPanel>

        <StudioPanel
          title="Artist signature"
          description={
            <>
              Upload a scan or photo of your handwritten signature. The print lab prints it on the
              Certificate of Authenticity of your <strong>limited editions</strong> (never on the
              print itself). It reassures the buyer the piece is genuine, and keeps your work
              traceable back to you.
            </>
          }
        >
          <ImageUploader
            tone="admin"
            disabled={guard.readOnly}
            adminPreview="signature"
            aspectRatio="3 / 1"
            objectFit="contain"
            imageUrl={user.signatureUrl}
            onUpload={handleSignatureUpload}
            onRemove={() => setConfirmingRemove('signature')}
            uploading={uploadingSignature}
            error={signatureError}
            note="Transparent PNG only. Minimum 600 × 200 pixels. Keep the background fully transparent: your signature should float over the certificate, not sit in a white box."
          />
        </StudioPanel>

        <form id={PROFILE_FORM_ID} onSubmit={handleSubmit} noValidate className={styles.form}>
          <StudioPanel title="About you" className={styles.about}>
            <div className={styles.nameGroup}>
              <div className={styles.names}>
                <div className={page.field}>
                  <label htmlFor="name" className={page.label}>
                    First name
                  </label>
                  <Input
                    id="name"
                    type="text"
                    size="bare"
                    inputClassName={page.input}
                    value={formData.name}
                    onChange={(e) => handleChange('name', e.target.value)}
                    invalid={!!fieldError('name')}
                    required
                    aria-describedby="profile-name-help"
                  />
                  <ErrorText className={page.fieldError}>{fieldError('name')}</ErrorText>
                </div>
                <div className={page.field}>
                  <label htmlFor="lastName" className={page.label}>
                    Last name
                  </label>
                  <Input
                    id="lastName"
                    type="text"
                    size="bare"
                    inputClassName={page.input}
                    value={formData.lastName}
                    onChange={(e) => handleChange('lastName', e.target.value)}
                    invalid={!!fieldError('lastName')}
                    required
                    aria-describedby="profile-name-help"
                  />
                  <ErrorText className={page.fieldError}>{fieldError('lastName')}</ErrorText>
                </div>
              </div>
              <p id="profile-name-help" className={page.help}>
                Your name as it will appear on your public artist profile.
              </p>
            </div>

            <div className={page.field}>
              <label htmlFor="handler" className={page.label}>
                Profile URL
              </label>
              <div className={page.prefixBox}>
                <span id="profile-url-prefix" className={page.prefix}>
                  theartroom.gallery/artists/
                </span>
                <Input
                  id="handler"
                  type="text"
                  size="bare"
                  className={page.prefixField}
                  inputClassName={page.prefixInput}
                  value={formData.handler}
                  onChange={(e) => handleChange('handler', e.target.value)}
                  placeholder="your-handle"
                  invalid={!!fieldError('handler')}
                  required
                  aria-describedby="profile-url-prefix profile-url-help"
                />
              </div>
              <ErrorText className={page.fieldError}>{fieldError('handler')}</ErrorText>
              <p id="profile-url-help" className={page.help}>
                Lowercase letters, numbers and hyphens only.
              </p>
            </div>

            <div className={page.field}>
              <label htmlFor="email" className={page.label}>
                Email address
              </label>
              <Input
                id="email"
                type="email"
                size="bare"
                inputClassName={page.input}
                value={formData.email}
                onChange={(e) => handleChange('email', e.target.value)}
                placeholder="email@example.com"
                invalid={!!fieldError('email')}
                required
                aria-describedby="profile-email-help"
              />
              <ErrorText className={page.fieldError}>{fieldError('email')}</ErrorText>
              <p id="profile-email-help" className={page.help}>
                Your contact email. This may be displayed on your public profile. Required so the
                gallery can reach you about your work.
              </p>
            </div>
          </StudioPanel>

          <StudioPanel
            id="profile-biography"
            title="Biography"
            description="Tell visitors about yourself, your artistic journey, and your work. Supports rich text formatting."
          >
            <RichTextEditor
              key={loadCount}
              editable={!guard.readOnly}
              tone="admin"
              labelledBy="profile-biography-title"
              describedBy="profile-biography-description profile-biography-help"
              content={formData.biography}
              onChange={(content) => handleChange('biography', content)}
              onReady={onBioReady}
              placeholder="Tell visitors about yourself…"
            />
            <p id="profile-biography-help" className={page.help}>
              A well-written biography helps visitors connect with your work.
            </p>
          </StudioPanel>

          {error && (
            <Callout tone="red" role="alert">
              {error}
            </Callout>
          )}
          {success && (
            <FeedbackBar tone="success" onDismiss={() => setSuccess('')}>
              {success}
            </FeedbackBar>
          )}
        </form>
      </ReadOnlyScope>

      <StudioPanel
        layout="row"
        title="Pickup address for originals"
        description={
          pickup === 'private'
            ? 'Where the courier collects an original when it sells. It’s private: only the artist adds it and sees it here.'
            : 'Where the courier collects your originals when one sells. Private: gallerists and visitors never see it.'
        }
        aside={
          pickup === 'private' ? undefined : (
            <Link href={PICKUP_ADDRESS_PATH} className={page.outline}>
              {pickup === 'added' ? 'Edit pickup address' : 'Add pickup address'}
            </Link>
          )
        }
      />

      <SaveBar
        form={PROFILE_FORM_ID}
        readOnlyMessage={readOnlyMessage}
        dirty={dirty}
        saving={saving}
        saved={success !== ''}
        failed={failed}
        onDiscard={() => setConfirmingDiscard(true)}
      />

      {confirmingRemove && (
        <AdminConfirmModal
          title={
            confirmingRemove === 'image' ? 'Remove the profile picture?' : 'Remove the signature?'
          }
          message="This takes effect at once."
          confirmLabel="Remove"
          destructive
          onConfirm={() => {
            const target = confirmingRemove
            setConfirmingRemove(null)
            void (target === 'image' ? handleRemoveImage() : handleRemoveSignature())
          }}
          onCancel={() => setConfirmingRemove(null)}
        />
      )}

      {confirmingDiscard && (
        <AdminConfirmModal
          title="Discard changes?"
          message="Your changes since the last save will be lost."
          confirmLabel="Discard"
          destructive
          onConfirm={confirmDiscard}
          onCancel={() => setConfirmingDiscard(false)}
        />
      )}
    </div>
  )
}
