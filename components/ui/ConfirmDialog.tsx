'use client'

import { useId, useRef } from 'react'
import { Button } from './Button'
import { useDialogFocus } from './useDialogFocus'

interface ConfirmDialogProps {
  isOpen: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
  isDestructive?: boolean
  confirmDisabled?: boolean
  /** Locks the dialog (Escape, backdrop, cancel) and shows a spinner on confirm. */
  loading?: boolean
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
  isDestructive = false,
  confirmDisabled = false,
  loading = false,
}: ConfirmDialogProps) {
  const titleId = useId()
  const messageId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  useDialogFocus(panelRef, {
    isOpen,
    onEscape: () => {
      if (!loading) onCancel()
    },
    initialFocus: isDestructive ? '[data-dialog-cancel]' : '[data-dialog-confirm]',
  })

  if (!isOpen) return null

  const handleBackdrop = () => {
    if (!loading) onCancel()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={handleBackdrop}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        tabIndex={-1}
        className="mx-4 w-full max-w-md rounded-lg bg-surface p-6 shadow-xl outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="mb-2 text-lg font-semibold text-fg">
          {title}
        </h2>
        <p id={messageId} className="mb-6 text-sm text-fg-muted">
          {message}
        </p>
        <div className="flex justify-end gap-3">
          <Button
            data-dialog-cancel=""
            type="button"
            variant="secondary"
            onClick={onCancel}
            disabled={loading}
          >
            {cancelLabel}
          </Button>
          <Button
            data-dialog-confirm=""
            type="button"
            variant={isDestructive ? 'destructive' : 'primary'}
            onClick={onConfirm}
            disabled={confirmDisabled}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
