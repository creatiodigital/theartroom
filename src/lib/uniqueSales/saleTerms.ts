import { Prisma } from '@/generated/prisma'
import { formatCutPct } from '@/lib/galleristCut/cutMath'
import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { canSetOriginalsTerms, ORIGINALS_TERMS_REFUSED } from '@/lib/gallerists/permissions'
import { isValidGalleryCommissionPct } from '@/lib/galleryCommission'
import prisma from '@/lib/prisma'

import { maskIban, parseBankTransfer, readBankTransfer, type BankTransfer } from './bankTransfer'

/**
 * What a sale of an original needs from the settings (docs/unique-sales UQ9), besides the commission:
 * the insurance rate and where buyers pay by bank transfer. The super admin's, each change in the
 * audit log. Server only.
 */

export type SaleTerms = { insurancePct: number | null; bank: BankTransfer | null }

export async function getSaleTerms(): Promise<SaleTerms> {
  const stored = await prisma.siteSettings.findUnique({
    where: { id: 1 },
    select: { originalsInsurancePct: true, bankTransfer: true },
  })
  return {
    insurancePct: stored?.originalsInsurancePct ?? null,
    bank: readBankTransfer(stored?.bankTransfer),
  }
}

export type SaveSaleTermsResult = ({ ok: true } & SaleTerms) | { ok: false; error: string }

/** The super admin only, checked here whatever the caller did. A sale already started keeps its rate. */
export async function saveSaleTerms(
  actor: Actor | null,
  input: { insurancePct: unknown; bank: unknown },
): Promise<SaveSaleTermsResult> {
  if (!actor || !canSetOriginalsTerms(actor)) return { ok: false, error: ORIGINALS_TERMS_REFUSED }
  const insurancePct = input?.insurancePct
  if (insurancePct !== null && !isValidGalleryCommissionPct(insurancePct)) {
    return { ok: false, error: 'Enter a percentage from 0 to 100, with one decimal at most.' }
  }
  const parsed = parseBankTransfer(input?.bank)
  if (!parsed.ok) return parsed

  const was = await getSaleTerms()
  const { bank } = parsed
  const pctChanged = insurancePct !== was.insurancePct
  const bankChanged = JSON.stringify(bank) !== JSON.stringify(was.bank)
  if (!pctChanged && !bankChanged) return { ok: true, ...was }

  const data = { originalsInsurancePct: insurancePct, bankTransfer: bank ?? Prisma.DbNull }
  await prisma.siteSettings.upsert({
    where: { id: 1 },
    update: data,
    create: { id: 1, ...data },
    select: { id: true },
  })
  const pct = (value: number | null) => (value === null ? 'not set' : formatCutPct(value))
  const account = (value: BankTransfer | null) => (value ? maskIban(value.iban) : 'none')
  await recordAudit(actor, {
    action: 'pricing.originals',
    details: {
      ...(pctChanged && {
        originalsInsurance: `${pct(was.insurancePct)} → ${pct(insurancePct)}`,
      }),
      // Never the whole number: every admin reads the log.
      ...(bankChanged && { bankAccount: `${account(was.bank)} → ${account(bank)}` }),
    },
  })
  return { ok: true, insurancePct, bank }
}
