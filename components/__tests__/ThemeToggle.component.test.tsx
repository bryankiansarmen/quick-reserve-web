import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ThemeToggle } from '@/components/layout/ThemeToggle'

describe('ThemeToggle', () => {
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
