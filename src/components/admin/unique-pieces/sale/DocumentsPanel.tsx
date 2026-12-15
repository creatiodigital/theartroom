'use client'

import { useRef, useState } from 'react'
import c from 'classnames'

import detail from '@/components/admin/orders/detail/OrderDetail.module.scss'
import { Panel } from '@/components/admin/ui/Panel'
import { Button } from '@/components/ui/Button'
import FileInput from '@/components/ui/FileInput/FileInput'
import { shortDay } from '@/lib/gallerists/stageLine'
import {
  DOCUMENT_MAX_BYTES,
  type DocumentKind,
  type SaleDocument,
  type SaleView,
} from '@/lib/uniqueSales/saleView'

import type { ChangeSale } from './saleApi'

import styles from './Sale.module.scss'

/** The invoices and whatever else belongs to the sale: private files, opened only from here. */
export function DocumentsPanel({ sale, change }: { sale: SaleView; change: ChangeSale }) {
  const [busy, setBusy] = useState<DocumentKind | null>(null)
  const [error, setError] = useState<string | null>(null)
  const of = (kind: DocumentKind) => sale.documents.filter((document) => document.kind === kind)
  const open = sale.canManage && sale.status !== 'released'
  const paid = sale.facts.paidAt !== null

  // Made when the buyer pays (UQ20); made here if that didn't work.
  const unmade = paid && (of('certificate').length === 0 || of('thank_you_letter').length === 0)
  const make = async () => {
    setBusy('certificate')
    setError(
      await change('The certificate and the letter are made.', 'POST', {
        action: 'make-documents',
      }),
    )
    setBusy(null)
  }
  const upload = async (kind: DocumentKind, file: File) => {
    if (file.size > DOCUMENT_MAX_BYTES) {
      setError('Keep the file under 4 MB.')
      return
    }
    const body = new FormData()
    body.set('kind', kind)
    body.set('file', file)
    setBusy(kind)
    setError(await change(`${file.name} is added.`, 'POST', body, '/documents'))
    setBusy(null)
  }
  const row = (kind: DocumentKind, label: string, need: string, canAdd: boolean) => (
    <DocumentRow
      key={kind}
      saleId={sale.id}
      kind={kind}
      label={label}
      need={need}
      files={of(kind)}
      busy={busy === kind}
      onFile={canAdd && busy === null ? (file) => void upload(kind, file) : null}
    />
  )

  return (
    <Panel title="Documents" subtitle="Private: only the gallery’s admins open them, from here.">
      <div>
        {row('buyer_invoice', 'Buyer’s invoice, PDF', 'Needed before the piece leaves', open)}
        {row(
          'artist_invoice',
          'Artist’s invoice, PDF',
          'Needed before the artist is paid',
          open && paid && sale.status !== 'artist_paid',
        )}
        {paid && row('certificate', 'Certificate of authenticity, PDF', 'Not made yet', false)}
        {paid && row('thank_you_letter', 'Thank-you letter, PDF', 'Not made yet', false)}
        {row('other', 'Others, PDF or image', 'None yet', open)}
      </div>
      {open && unmade && (
        <Button
          variant="bare"
          font="dashboard"
          className={c(detail.btn, detail.btnCompact, detail.btnOutline)}
          disabled={busy !== null}
          onClick={() => void make()}
        >
          {busy === 'certificate' ? 'Making them…' : 'Make the certificate and the letter'}
        </Button>
      )}
      {error && (
        <p role="alert" className={detail.error}>
          {error}
        </p>
      )}
    </Panel>
  )
}

function DocumentRow({
  saleId,
  kind,
  label,
  need,
  files,
  busy,
  onFile,
}: {
  saleId: string
  kind: DocumentKind
  label: string
  need: string
  files: SaleDocument[]
  busy: boolean
  onFile: ((file: File) => void) | null
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className={styles.document}>
      <div className={c(styles.stack, styles.documentText)}>
        <span className={styles.name}>{label}</span>
        {files.length === 0 && <span className={detail.panelText}>{need}</span>}
        {files.map(({ id, name, uploadedAt }) => (
          <span key={id}>
            <a
              className={detail.textLink}
              href={`/api/admin/unique-pieces/sales/${saleId}/file?document=${id}`}
            >
              {name}
            </a>{' '}
            <span className={detail.muted}>{shortDay(uploadedAt)}</span>
          </span>
        ))}
      </div>
      {onFile && (
        <>
          <FileInput
            ref={input}
            id={`sale-file-${kind}`}
            accept={kind === 'other' ? 'application/pdf,image/jpeg,image/png' : 'application/pdf'}
            onChange={(e) => {
              const file = e.target.files?.[0]
              // The same file can be chosen again after an error.
              e.target.value = ''
              if (file) onFile(file)
            }}
          />
          <Button
            variant="bare"
            font="dashboard"
            className={c(detail.btn, detail.btnCompact, detail.btnOutline)}
            onClick={() => input.current?.click()}
          >
            {busy ? 'Uploading…' : kind !== 'other' && files.length > 0 ? 'Replace' : 'Upload'}
            <span className="sr-only"> {label}</span>
          </Button>
        </>
      )}
    </div>
  )
}
