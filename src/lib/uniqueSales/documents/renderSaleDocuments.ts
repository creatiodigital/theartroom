import { createElement, type ReactElement } from 'react'

import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer'

import { CertificateDocument, type CertificateData } from './CertificateDocument'
import { ThankYouLetterDocument, type ThankYouLetterData } from './ThankYouLetterDocument'

/**
 * The two PDFs of a paid sale (docs/unique-sales UQ20), as buffers starting with `%PDF-`. Server
 * only: @react-pdf can't run inside the test runner (see e2e/invoice.spec.ts), so the routes that
 * hand them out are what the tests read.
 */

const render = async (element: ReactElement) =>
  Buffer.from(await renderToBuffer(element as ReactElement<DocumentProps>))

export const renderCertificatePdf = (data: CertificateData) =>
  render(createElement(CertificateDocument, data))

export const renderThankYouLetterPdf = (data: ThankYouLetterData) =>
  render(createElement(ThankYouLetterDocument, data))
