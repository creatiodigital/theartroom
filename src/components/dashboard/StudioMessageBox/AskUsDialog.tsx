'use client'

import { useId, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'

import { useAdminDialog } from '@/components/admin/shell/AdminDialogContext'
import Modal from '@/components/ui/Modal/Modal'

import { StudioMessageBox } from './index'

/**
 * docs/price-lock P3, P4: "Ask to change it" and "Ask us" open the studio's existing message box
 * ("Have a question? Send us a message.", docs/artist-sales S4) in a window, prefilled, the cursor
 * at the end. It arrives as every studio message does: no new request system. Rendered into the
 * studio's dialog layer (the studio shell, the 3D editor's artwork window).
 */
export function AskUsDialog({ message, onClose }: { message: string; onClose: () => void }) {
  const titleId = useId()
  const { layer, hold } = useAdminDialog()
  useLayoutEffect(() => hold(), [hold])
  if (!layer) return null

  return createPortal(
    <Modal tone="admin" layout="flush" titleId={titleId} showClose onClose={onClose}>
      <StudioMessageBox initialMessage={message} look="dialog" titleId={titleId} />
    </Modal>,
    layer,
  )
}
