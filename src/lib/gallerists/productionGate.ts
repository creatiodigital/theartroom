import { NextResponse } from 'next/server'

import prisma from '@/lib/prisma'

import { bakeClosedReason } from './production'

/**
 * Refuses a bake write (start, save, mark reviewed) while the light can't be baked at the
 * exhibition's stage (docs/gallerists G4, ./production): 409 `{ code: 'stage' }`. Null when it's
 * open, or when the exhibition isn't there (the route answers that itself).
 */
export async function bakeStageError(exhibitionId: string): Promise<NextResponse | null> {
  const exhibition = await prisma.exhibition.findUnique({
    where: { id: exhibitionId },
    select: { stage: true, user: { select: { managedById: true, galleristStatus: true } } },
  })
  if (!exhibition) return null
  const reason = bakeClosedReason(exhibition)
  return reason ? NextResponse.json({ error: reason, code: 'stage' }, { status: 409 }) : null
}
