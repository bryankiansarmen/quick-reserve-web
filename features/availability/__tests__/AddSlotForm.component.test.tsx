import { describe, it, expect, vi, afterEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'

vi.mock('../actions', () => ({ addSlotAction: vi.fn() }))

import { AddSlotForm } from '../components/AddSlotForm'

const start = () => screen.getByLabelText(/start time/i)
const end = () => screen.getByLabelText(/end time/i)

function renderForm(timeZone = 'Asia/Manila') {
  return render(<AddSlotForm listingId="l1" timeZone={timeZone} />)
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('AddSlotForm', () => {
  it('fills the end one hour after the start, over midnight', () => {
    renderForm()

    fireEvent.change(start(), { target: { value: '2099-12-28T23:30' } })

    expect(end()).toHaveValue('2099-12-29T00:30')
    expect(screen.getByText('Duration: 1h')).toBeInTheDocument()
  })

  // New York skips 02:00 on this day. The listing is elsewhere, so the
  // browser's clock change must not move the end or the duration.
  it('does the arithmetic on the typed text, not in the browser zone', () => {
    vi.stubEnv('TZ', 'America/New_York')
    renderForm()

    fireEvent.change(start(), { target: { value: '2099-03-08T01:30' } })

    expect(end()).toHaveValue('2099-03-08T02:30')
    expect(screen.getByText('Duration: 1h')).toBeInTheDocument()
  })

  it('says which zone the times are in', () => {
    renderForm()

    expect(screen.getByText('Times are in Asia/Manila (GMT+8)')).toBeInTheDocument()
  })

  it('labels the offset at the chosen start', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2099-01-15T00:00:00Z'))
    renderForm('America/New_York')

    fireEvent.change(start(), { target: { value: '2099-07-01T10:00' } })

    expect(screen.getByText('Times are in America/New_York (GMT-4)')).toBeInTheDocument()
  })

  it('sets the earliest start to now at the venue', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2099-12-27T20:15:00Z'))

    renderForm()

    expect(start()).toHaveAttribute('min', '2099-12-28T04:15')
  })

  it('leaves everything that depends on the current time out of the server render', () => {
    const container = document.createElement('div')

    container.innerHTML = renderToString(<AddSlotForm listingId="l1" timeZone="Asia/Manila" />)

    expect(container.querySelector('input[name="start_time"]')).not.toHaveAttribute('min')
    expect(container.textContent).toContain('Times are in Asia/Manila')
    expect(container.textContent).not.toContain('GMT')
  })
})
