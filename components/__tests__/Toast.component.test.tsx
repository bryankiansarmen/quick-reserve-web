import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import { ToastProvider, useToast } from '@/components/ui/Toast'

function Trigger({ message = 'Listing published' }: { message?: string }) {
  const { show } = useToast()
  return <button onClick={() => show(message)}>Show</button>
}

afterEach(() => {
  vi.useRealTimers()
})

describe('Toast', () => {
  it('sits above the mobile bottom bars below lg', () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    )
    const region = screen.getByRole('status')
    expect(region.className).toContain('bottom-24')
    expect(region.className).toContain('lg:bottom-4')
  })

  it('shows a message in a status region and auto-dismisses after 4000ms', () => {
    vi.useFakeTimers()
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    )
    fireEvent.click(screen.getByText('Show'))
    expect(screen.getByRole('status')).toHaveTextContent('Listing published')
    act(() => {
      vi.advanceTimersByTime(3999)
    })
    expect(screen.getByText('Listing published')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(screen.queryByText('Listing published')).not.toBeInTheDocument()
  })

  it('dismiss button removes the toast immediately', () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    )
    fireEvent.click(screen.getByText('Show'))
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(screen.queryByText('Listing published')).not.toBeInTheDocument()
  })

  it('shows at most 3 toasts', () => {
    render(
      <ToastProvider>
        <Trigger message="m" />
      </ToastProvider>,
    )
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByText('Show'))
    expect(screen.getAllByRole('button', { name: 'Dismiss notification' })).toHaveLength(3)
  })

  it('throws outside a provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Trigger />)).toThrow(/ToastProvider/)
    spy.mockRestore()
  })
})
