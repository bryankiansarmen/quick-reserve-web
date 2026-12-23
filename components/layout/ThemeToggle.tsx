'use client'

import { useCallback, useSyncExternalStore } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { THEME_COOKIE, parseTheme, type ThemePreference } from '@/lib/theme'

const NEXT: Record<ThemePreference, ThemePreference> = {
  system: 'light',
  light: 'dark',
  dark: 'system',
}

const LABEL: Record<ThemePreference, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
}

const ICON = { system: Monitor, light: Sun, dark: Moon }

/*
 * The source of truth is <html data-theme>, set server-side from the cookie and
 * updated here on toggle. Reading it through useSyncExternalStore means every
 * toggle instance (account menu, mobile sheet), including ones mounted after a
 * change, reflects the current theme instead of a stale server `initial` prop.
 */
const listeners = new Set<() => void>()

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  // Also catch changes made outside this component (devtools, other scripts).
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  return () => {
    listeners.delete(onChange)
    observer.disconnect()
  }
}

function applyTheme(next: ThemePreference) {
  document.documentElement.dataset.theme = next
  document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`
  listeners.forEach(l => l())
}

export function ThemeToggle({ initial }: { initial: ThemePreference }) {
  const getSnapshot = useCallback((): ThemePreference => {
    const current = document.documentElement.dataset.theme
    return current ? parseTheme(current) : initial
  }, [initial])
  const getServerSnapshot = useCallback(() => initial, [initial])
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const Icon = ICON[theme]

  return (
    <button
      type="button"
      onClick={() => applyTheme(NEXT[theme])}
      aria-label={`Theme: ${LABEL[theme]}`}
      title={`Theme: ${LABEL[theme]}`}
      className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-fg-muted transition-colors duration-150 ease-out hover:bg-surface-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-fg"
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
    </button>
  )
}
