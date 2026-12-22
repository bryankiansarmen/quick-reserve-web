'use client'

import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE =
  'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

interface DialogFocusOptions {
  isOpen: boolean
  /** Called on Escape. The caller decides whether the dialog is locked (e.g. mid-submit). */
  onEscape: () => void
  /** Selector (inside the panel) to focus on open; defaults to the first focusable element. */
  initialFocus?: string
}

function focusables(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !(el as HTMLButtonElement | HTMLInputElement).disabled,
  )
}

/**
 * Modal dialog focus management shared by ConfirmDialog and ReviewDialog:
 * moves focus into the panel on open, traps Tab / Shift+Tab inside it, calls
 * `onEscape` on Escape and restores focus to the opener on close.
 * The panel element should have tabIndex={-1} so it can take focus as a fallback.
 */
export function useDialogFocus(
  panelRef: RefObject<HTMLElement | null>,
  { isOpen, onEscape, initialFocus }: DialogFocusOptions,
) {
  const latest = useRef({ onEscape, initialFocus })
  useEffect(() => {
    latest.current = { onEscape, initialFocus }
  })

  // Move focus in on open; restore it to the opener on close.
  useEffect(() => {
    if (!isOpen) return
    const opener = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    if (panel) {
      const { initialFocus: selector } = latest.current
      const target =
        (selector ? panel.querySelector<HTMLElement>(selector) : null) ?? focusables(panel)[0] ?? panel
      target.focus()
    }
    return () => {
      if (opener && document.contains(opener)) opener.focus()
    }
  }, [isOpen, panelRef])

  // Escape + focus trap.
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        latest.current.onEscape()
        return
      }
      if (e.key !== 'Tab') return
      const panel = panelRef.current
      if (!panel) return
      const items = focusables(panel)
      if (items.length === 0) {
        e.preventDefault()
        panel.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (!panel.contains(active)) {
        e.preventDefault()
        first.focus()
      } else if (e.shiftKey && active === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, panelRef])
}
