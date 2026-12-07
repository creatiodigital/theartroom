import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import prisma from '@/lib/prisma'

import { fullName } from './statementList'

/**
 * The cut switch (docs/gallerist-cut, owner 2026-12-07): does this gallerist get a cut of the
 * gallery commission? The admin turns it on or off at any time; it starts off. Off: a print paid
 * meanwhile stores no cut (./cutMath cutFor), the panel reads 0% (./panel), and the gallerist's
 * dashboard shows nothing about sales. Each artist's % stays stored and counts again once it's
 * back on; cuts already stored on sold prints stay theirs. Admin only: the caller checks
 * `gallerist.cuts`. Server only.
 */
export async function setCutEnabled(
  actor: Actor,
  galleristId: string,
  enabled: boolean,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const gallerist = await prisma.user.findFirst({
    where: { id: galleristId, galleristStatus: { in: ['active', 'invited'] } },
    select: { id: true, name: true, lastName: true, galleristCutEnabled: true },
  })
  if (!gallerist) return { ok: false, status: 404, error: 'Gallerist not found.' }
  if (gallerist.galleristCutEnabled === enabled) return { ok: true }

  await prisma.user.update({
    where: { id: gallerist.id },
    data: { galleristCutEnabled: enabled },
  })
  await recordAudit(actor, {
    action: 'gallerist.cut-switch',
    record: { type: 'gallerist', id: gallerist.id, label: fullName(gallerist) },
    details: { cutEnabled: enabled },
  })
  return { ok: true }
}
