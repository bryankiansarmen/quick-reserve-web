import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ThemeToggle } from '@/components/layout/ThemeToggle'

describe('ThemeToggle', () => {
  beforeEach(() => {
    delete document.documentElement.dataset.theme
    document.cookie = 'theme=; path=/; max-age=0'
  })

  it('reads the current theme from <html data-theme> over the initial prop', () => {
    document.documentElement.dataset.theme = 'dark'
    render(<ThemeToggle initial="system" />)
    expect(screen.getByRole('button', { name: 'Theme: Dark' })).toBeTruthy()
  })

  it('keeps separate instances in sync', () => {
    render(
      <>
        <ThemeToggle initial="system" />
        <ThemeToggle initial="system" />
      </>
    )
    fireEvent.click(screen.getAllByRole('button', { name: 'Theme: System' })[0])
    expect(screen.getAllByRole('button', { name: 'Theme: Light' })).toHaveLength(2)
  })

  it('cycles system -> light -> dark -> system and persists', () => {
    render(<ThemeToggle initial="system" />)
    const btn = screen.getByRole('button', { name: 'Theme: System' })
    fireEvent.click(btn)
    expect(screen.getByRole('button', { name: 'Theme: Light' })).toBeTruthy()
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.cookie).toContain('theme=light')
    fireEvent.click(screen.getByRole('button', { name: 'Theme: Light' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    fireEvent.click(screen.getByRole('button', { name: 'Theme: Dark' }))
    expect(document.documentElement.dataset.theme).toBe('system')
    expect(screen.getByRole('button', { name: 'Theme: System' })).toBeTruthy()
  })
})
