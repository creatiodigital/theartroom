import { sanitizeLine } from '@/utils/sanitizeLine'

/**
 * Where a buyer pays an original by bank transfer (docs/unique-sales UQ9, SiteSettings.bankTransfer),
 * pure and client-safe. The details are the super admin's, set in Admin › Sales › Pricing: never in code.
 */
export type BankTransfer = {
  accountName: string
  /** Without spaces, checked (`isIban`). */
  iban: string
  bic: string
  bankName: string | null
}

/** "ES91 2100 0418 4502 0005 1332". */
export const formatIban = (iban: string) => iban.replace(/(.{4})(?=.)/g, '$1 ')

/** "ES91 ···· 1332", for whoever reads it without needing it. */
export const maskIban = (iban: string) => `${iban.slice(0, 4)} ···· ${iban.slice(-4)}`

/** The check digits are right (ISO 13616): a mistyped IBAN would send a buyer's money elsewhere. */
export function isIban(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false
  const digits = `${iban.slice(4)}${iban.slice(0, 4)}`.replace(/[A-Z]/g, (letter) =>
    String(letter.charCodeAt(0) - 55),
  )
  let rest = 0
  for (const digit of digits) rest = (rest * 10 + Number(digit)) % 97
  return rest === 1
}

const isBic = (bic: string) => /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)

/** What was typed, cleaned; or what's wrong with it. All empty = no bank transfer. */
export function parseBankTransfer(
  input: unknown,
): { ok: true; bank: BankTransfer | null } | { ok: false; error: string } {
  const raw = (input ?? {}) as Record<string, unknown>
  const line = (key: string) =>
    typeof raw[key] === 'string' ? sanitizeLine(raw[key]).trim().slice(0, 120) : ''
  const code = (key: string) => line(key).replace(/\s/g, '').toUpperCase()
  const bank = {
    accountName: line('accountName'),
    iban: code('iban'),
    bic: code('bic'),
    bankName: line('bankName') || null,
  }
  if (!bank.accountName && !bank.iban && !bank.bic && !bank.bankName)
    return { ok: true, bank: null }
  if (!bank.accountName) return { ok: false, error: 'Enter the name on the account.' }
  if (!isIban(bank.iban)) return { ok: false, error: 'Check the IBAN: it isn’t a valid one.' }
  if (!isBic(bank.bic)) return { ok: false, error: 'Check the BIC: it has 8 or 11 characters.' }
  return { ok: true, bank }
}

/** As stored by a save, through `parseBankTransfer`; null for anything else. */
export function readBankTransfer(stored: unknown): BankTransfer | null {
  const parsed = parseBankTransfer(stored)
  return parsed.ok ? parsed.bank : null
}
