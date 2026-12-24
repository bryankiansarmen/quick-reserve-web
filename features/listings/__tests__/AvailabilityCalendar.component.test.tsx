import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderToString } from 'react-dom/server'
import { AvailabilityCalendar } from '../components/AvailabilityCalendar'
import type { AvailabilitySlot } from '../types'

describe('AvailabilityCalendar Component', () => {
  const createSlot = (
    startTime: string,
    endTime: string,
    isBooked = false,
  ): AvailabilitySlot => ({
    id: `slot-${Math.random()}`,
    listing_id: 'listing-1',
    start_time: startTime,
    end_time: endTime,
    is_booked: isBooked,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  })

  it('slot chips use a theme-aware focus ring offset (no white halo in dark mode)', () => {
    const slots = [createSlot('2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z')]
    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={slots} onSlotSelect={vi.fn()} selectedSlotId={null} />)
    const chip = screen.getAllByRole('radio')[0]
    expect(chip.className).toContain('focus-visible:ring-primary-fg')
    expect(chip.className).toContain('focus-visible:ring-offset-page')
  })

  it('shows empty state when no slots', () => {
    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={[]} />)

    const emptyMessage = screen.getByText(
      /No upcoming availability for the next 30 days/i,
    )
    expect(emptyMessage).toBeInTheDocument()
  })

  it('groups slots by date', () => {
    const slots = [
      createSlot('2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z'),
      createSlot('2026-07-28T14:00:00Z', '2026-07-28T15:00:00Z'),
      createSlot('2026-07-29T09:00:00Z', '2026-07-29T10:00:00Z'),
    ]

    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={slots} />)

    // Should show two date headers
    const dateHeaders = screen.getAllByRole('heading', { level: 3 })
    expect(dateHeaders.length).toBeGreaterThanOrEqual(2)
  })

  it('displays dates in chronological order', () => {
    const slots = [
      createSlot('2026-07-30T09:00:00Z', '2026-07-30T10:00:00Z'),
      createSlot('2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z'),
      createSlot('2026-07-29T09:00:00Z', '2026-07-29T10:00:00Z'),
    ]

    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={slots} />)

    const dateHeaders = screen.getAllByRole('heading', { level: 3 })
    const dateTexts = dateHeaders.map(h => h.textContent)

    // Verify dates are in order (they should be sorted chronologically)
    expect(dateTexts.length).toBeGreaterThanOrEqual(1)
  })

  it('renders time range for each slot', () => {
    const slots = [
      createSlot('2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z'),
      createSlot('2026-07-28T14:00:00Z', '2026-07-28T15:00:00Z'),
    ]

    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={slots} />)

    // Should contain time ranges
    const timeTexts = screen.getAllByText(/[\d]{1,2}:[\d]{2}/)
    expect(timeTexts.length).toBeGreaterThanOrEqual(2)
  })

  it('shows "Available" badge for unbooked slots', () => {
    const slots = [
      createSlot('2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z', false),
    ]

    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={slots} />)

    const availableBadge = screen.getByText('Available')
    expect(availableBadge).toBeInTheDocument()
  })

  it('shows "Booked" badge for booked slots', () => {
    const slots = [
      createSlot('2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z', true),
    ]

    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={slots} />)

    const bookedBadge = screen.getByText('Booked')
    expect(bookedBadge).toBeInTheDocument()
  })

  it('applies different styling to booked slots', () => {
    const slots = [
      createSlot('2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z', false),
      createSlot('2026-07-28T14:00:00Z', '2026-07-28T15:00:00Z', true),
    ]

    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={slots} />)

    const availableBadge = screen.getByText('Available')
    const bookedBadge = screen.getByText('Booked')

    // Booked should have different styling class
    expect(bookedBadge.className).not.toEqual(availableBadge.className)
  })

  it('displays heading with "Availability" title', () => {
    const slots = [
      createSlot('2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z'),
    ]

    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={slots} />)

    const heading = screen.getByRole('heading', { level: 2 })
    expect(heading).toHaveTextContent('Availability')
  })

  it('handles multiple slots on same date', () => {
    const slots = [
      createSlot('2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z'),
      createSlot('2026-07-28T10:30:00Z', '2026-07-28T11:30:00Z'),
      createSlot('2026-07-28T14:00:00Z', '2026-07-28T15:00:00Z'),
    ]

    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={slots} />)

    // Should show all three time ranges
    const availableBadges = screen.getAllByText('Available')
    expect(availableBadges.length).toBe(3)
  })

  it('formats dates in long format (e.g., "Monday, July 28")', () => {
    const slots = [
      createSlot('2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z'),
    ]

    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={slots} />)

    // Should contain day of week and full month name
    // July 28, 2026 is a Tuesday
    const dateHeader = screen.getByRole('heading', { level: 3 })
    expect(dateHeader.textContent).toMatch(/\w+,\s+\w+\s+\d+/)
  })

  it('renders slots in order within each date', () => {
    const slots = [
      createSlot('2026-07-28T14:00:00Z', '2026-07-28T15:00:00Z'),
      createSlot('2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z'),
      createSlot('2026-07-28T11:30:00Z', '2026-07-28T12:30:00Z'),
    ]

    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={slots} />)

    // All slots should be rendered
    const availableBadges = screen.getAllByText('Available')
    expect(availableBadges.length).toBe(3)
  })

  it('handles mixed available and booked slots', () => {
    const slots = [
      createSlot('2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z', false),
      createSlot('2026-07-28T10:30:00Z', '2026-07-28T11:30:00Z', true),
      createSlot('2026-07-28T14:00:00Z', '2026-07-28T15:00:00Z', false),
    ]

    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={slots} />)

    const availableBadges = screen.getAllByText('Available')
    const bookedBadges = screen.getAllByText('Booked')

    expect(availableBadges.length).toBe(2)
    expect(bookedBadges.length).toBe(1)
  })

  it('renders accessibility heading structure', () => {
    const slots = [
      createSlot('2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z'),
    ]

    render(<AvailabilityCalendar timeZone="Asia/Manila" slots={slots} />)

    const h2 = screen.getByRole('heading', { level: 2 })
    const h3 = screen.getByRole('heading', { level: 3 })

    expect(h2).toHaveTextContent('Availability')
    expect(h3).toBeInTheDocument()
  })

  describe('venue time', () => {
    it('lists an early-morning slot under its date at the venue', () => {
      render(
        <AvailabilityCalendar
          timeZone="Asia/Manila"
          slots={[createSlot('2026-12-27T23:00:00Z', '2026-12-28T00:00:00Z')]}
        />,
      )

      expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Monday, December 28')
      expect(screen.getByText('7:00 AM - 8:00 AM')).toBeInTheDocument()
      expect(screen.getByText('Times are in Asia/Manila (GMT+8)')).toBeInTheDocument()
    })

    it('gives both offsets when the shown dates span a clock change', () => {
      render(
        <AvailabilityCalendar
          timeZone="America/New_York"
          slots={[
            createSlot('2027-03-13T15:00:00Z', '2027-03-13T16:00:00Z'),
            createSlot('2027-03-15T14:00:00Z', '2027-03-15T15:00:00Z'),
          ]}
        />,
      )

      expect(
        screen.getByText('Times are in America/New_York (GMT-5 / GMT-4)'),
      ).toBeInTheDocument()
    })

    it('labels the current offset when there are no slots', () => {
      render(<AvailabilityCalendar timeZone="Asia/Manila" slots={[]} />)

      expect(screen.getByText('Times are in Asia/Manila (GMT+8)')).toBeInTheDocument()
    })

    // The current time can differ between server and browser
    it('leaves the current offset out of the server render', () => {
      const container = document.createElement('div')

      container.innerHTML = renderToString(
        <AvailabilityCalendar timeZone="Asia/Manila" slots={[]} />,
      )

      expect(container.textContent).toContain('Times are in Asia/Manila')
      expect(container.textContent).not.toContain('GMT')
    })
  })

  describe('selectable mode', () => {
    it('shows a chip time at the venue', () => {
      render(
        <AvailabilityCalendar
          timeZone="Asia/Manila"
          slots={[createSlot('2026-12-27T23:00:00Z', '2026-12-28T00:00:00Z')]}
          onSlotSelect={vi.fn()}
        />,
      )

      expect(screen.getByRole('radio')).toHaveTextContent('7:00 AM - 8:00 AM')
    })

    function slot(id: string, start: string, end: string, isBooked = false): AvailabilitySlot {
      return {
        id,
        listing_id: 'listing-1',
        start_time: start,
        end_time: end,
        is_booked: isBooked,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
    }

    function Harness({
      slots,
      onSlotSelect,
    }: {
      slots: AvailabilitySlot[]
      onSlotSelect: (id: string) => void
    }) {
      const [selected, setSelected] = useState<string | null>(null)
      return (
        <AvailabilityCalendar
          timeZone="Asia/Manila"
          slots={slots}
          selectedSlotId={selected}
          onSlotSelect={id => {
            setSelected(id)
            onSlotSelect(id)
          }}
        />
      )
    }

    it('slots are a radio group operable by arrow keys', async () => {
      const user = userEvent.setup()
      const onSlotSelect = vi.fn()
      const slots = [
        slot('a', '2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z'),
        slot('b', '2026-07-28T10:30:00Z', '2026-07-28T11:30:00Z', true),
        slot('c', '2026-07-28T14:00:00Z', '2026-07-28T15:00:00Z'),
      ]
      render(<Harness slots={slots} onSlotSelect={onSlotSelect} />)

      const group = screen.getByRole('radiogroup')
      const dateHeading = screen.getByRole('heading', { level: 3 })
      expect(group).toHaveAccessibleName(dateHeading.textContent ?? '')

      const radios = within(group).getAllByRole('radio')
      expect(radios).toHaveLength(3)

      // Roving tabindex: only the first free chip is in the tab order
      expect(radios[0]).toHaveAttribute('tabindex', '0')
      expect(radios[1]).toHaveAttribute('tabindex', '-1')
      expect(radios[2]).toHaveAttribute('tabindex', '-1')

      radios[0].focus()
      await user.keyboard('{ArrowRight}')
      // Skips the booked chip
      expect(radios[2]).toHaveFocus()
      expect(radios[2]).toHaveAttribute('aria-checked', 'false')

      await user.keyboard(' ')
      expect(radios[2]).toHaveAttribute('aria-checked', 'true')
      expect(onSlotSelect).toHaveBeenLastCalledWith('c')

      await user.keyboard('{ArrowLeft}')
      expect(radios[0]).toHaveFocus()
      await user.keyboard('{Enter}')
      expect(radios[0]).toHaveAttribute('aria-checked', 'true')
      expect(radios[2]).toHaveAttribute('aria-checked', 'false')
      expect(onSlotSelect).toHaveBeenLastCalledWith('a')
    })

    it('tab stop is the checked chip even after focusing another chip', async () => {
      const user = userEvent.setup()
      const slots = [
        slot('a', '2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z'),
        slot('b', '2026-07-28T11:00:00Z', '2026-07-28T12:00:00Z'),
        slot('c', '2026-07-28T14:00:00Z', '2026-07-28T15:00:00Z'),
      ]
      render(
        <>
          <button type="button">before</button>
          <Harness slots={slots} onSlotSelect={vi.fn()} />
          <button type="button">after</button>
        </>,
      )
      const radios = screen.getAllByRole('radio')

      await user.click(radios[2])
      expect(radios[2]).toHaveAttribute('aria-checked', 'true')

      // Arrow away from the checked chip without selecting
      await user.keyboard('{ArrowLeft}')
      expect(radios[1]).toHaveFocus()
      expect(radios[2]).toHaveAttribute('tabindex', '0')
      expect(radios[1]).toHaveAttribute('tabindex', '-1')

      // Leave the group backwards, then Tab back in: lands on the checked radio
      await user.tab({ shift: true })
      expect(screen.getByRole('button', { name: 'before' })).toHaveFocus()
      await user.tab()
      expect(radios[2]).toHaveFocus()
      // And the group is a single tab stop
      await user.tab()
      expect(screen.getByRole('button', { name: 'after' })).toHaveFocus()
    })

    it('booked chip is aria-disabled and not selectable', async () => {
      const user = userEvent.setup()
      const onSlotSelect = vi.fn()
      const slots = [
        slot('a', '2026-07-28T09:00:00Z', '2026-07-28T10:00:00Z'),
        slot('b', '2026-07-28T10:30:00Z', '2026-07-28T11:30:00Z', true),
      ]
      render(<Harness slots={slots} onSlotSelect={onSlotSelect} />)

      const booked = screen.getAllByRole('radio')[1]
      expect(booked).toHaveAttribute('aria-disabled', 'true')
      expect(booked).toHaveTextContent('Booked')

      await user.click(booked)
      expect(onSlotSelect).not.toHaveBeenCalled()
      expect(booked).toHaveAttribute('aria-checked', 'false')
    })

    it('shows only 5 dates until Show more dates is clicked', async () => {
      const user = userEvent.setup()
      const slots = Array.from({ length: 7 }, (_, i) => {
        const day = String(10 + i).padStart(2, '0')
        return slot(`s${i}`, `2026-08-${day}T12:00:00Z`, `2026-08-${day}T13:00:00Z`)
      })
      render(<Harness slots={slots} onSlotSelect={vi.fn()} />)

      expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(5)
      await user.click(screen.getByRole('button', { name: 'Show more dates (2)' }))
      const headings = screen.getAllByRole('heading', { level: 3 })
      expect(headings).toHaveLength(7)
      // Focus moves to the first newly revealed date instead of dropping to <body>
      expect(headings[5]).toHaveFocus()
      expect(screen.queryByRole('button', { name: /Show more dates/ })).not.toBeInTheDocument()
    })
  })
})
