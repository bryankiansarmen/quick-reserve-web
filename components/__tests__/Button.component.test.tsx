import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Button } from '@/components/ui/Button'

describe('Button', () => {
  it('keeps base and variant classes when a className is passed', () => {
    render(<Button className="gap-3">Continue</Button>)
    const btn = screen.getByRole('button', { name: 'Continue' })
    expect(btn.className).toContain('gap-3')
    expect(btn.className).toContain('inline-flex')
    expect(btn.className).toContain('bg-primary')
    expect(btn.className).toContain('px-4')
  })

  it('keeps secondary variant classes alongside a custom className', () => {
    render(
      <Button variant="secondary" size="sm" className="lg:hidden">
        Filters
      </Button>
    )
    const btn = screen.getByRole('button', { name: 'Filters' })
    expect(btn.className).toContain('lg:hidden')
    expect(btn.className).toContain('border-2')
    expect(btn.className).toContain('px-3')
  })

  it('uses the primary-fg focus ring with a surface-coloured offset', () => {
    render(<Button variant="ghost">Ghost</Button>)
    const btn = screen.getByRole('button', { name: 'Ghost' })
    expect(btn.className).toContain('focus-visible:ring-primary-fg')
    expect(btn.className).toContain('focus-visible:ring-offset-surface')
  })

  it('forwards native props and keeps loading wiring', () => {
    const onClick = vi.fn()
    render(
      <Button id="b1" aria-label="Save it" onClick={onClick} loading>
        Save
      </Button>
    )
    const btn = screen.getByRole('button', { name: 'Save it' })
    expect(btn.id).toBe('b1')
    expect(btn).toHaveProperty('disabled', true)
    expect(btn.getAttribute('aria-busy')).toBe('true')
  })

  it('asChild renders a link with merged classes and forwarded props', () => {
    const onClick = vi.fn()
    render(
      <Button asChild href="/search" id="l1" aria-label="Browse spaces" className="mt-2" onClick={onClick}>
        Browse
      </Button>
    )
    const link = screen.getByRole('link', { name: 'Browse spaces' })
    expect(link.getAttribute('href')).toBe('/search')
    expect(link.id).toBe('l1')
    expect(link.className).toContain('mt-2')
    expect(link.className).toContain('bg-primary')
    fireEvent.click(link)
    expect(onClick).toHaveBeenCalled()
  })
})
