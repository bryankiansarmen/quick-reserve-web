import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  formatAvailabilityDate,
  formatDateTime,
  formatDuration,
  formatSlotRange,
  formatSlotSummary,
  formatTimeRange,
  groupSlotsByDate,
  isPastDayEverywhere,
  isRealCalendarDate,
} from '../time'

const START = '2026-12-28T02:00:00Z'
const END = '2026-12-28T03:00:00Z'

const slotAt = (startTime: string) => ({
  id: startTime,
  start_time: startTime,
  end_time: startTime,
  is_booked: false,
})

describe('venue time formatting', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows a time range in the given zone', () => {
    expect(formatTimeRange(START, END, 'Asia/Manila')).toBe('10:00 AM - 11:00 AM')
    expect(formatTimeRange(START, END, 'America/New_York')).toBe('9:00 PM - 10:00 PM')
  })

  it('shows the date in the given zone', () => {
    expect(formatAvailabilityDate(START, 'Asia/Manila')).toBe('Monday, December 28')
    expect(formatAvailabilityDate(START, 'America/New_York')).toBe('Sunday, December 27')
  })

  it('shows a moment with its date, time and zone label', () => {
    expect(formatDateTime(START, 'Asia/Manila')).toBe('Monday, December 28 at 10:00 AM GMT+8')
    expect(formatDateTime('2027-07-01T14:00:00Z', 'America/New_York')).toBe(
      'Thursday, July 1 at 10:00 AM GMT-4',
    )
  })

  it('shows a slot with its date and time range', () => {
    expect(formatSlotRange(START, END, 'Asia/Manila')).toBe(
      'Mon, Dec 28, 2026 • 10:00 AM – 11:00 AM',
    )
  })

  // Short enough for the mobile booking bar: no year
  it('summarises a slot with its zone label', () => {
    expect(formatSlotSummary(START, END, 'Asia/Manila')).toBe(
      'Mon, Dec 28 · 10:00 AM – 11:00 AM GMT+8',
    )
  })

  // Some ICU versions put a narrow no-break space before AM and PM, so the
  // server and the browser would render different text.
  it('writes a plain space before AM and PM', () => {
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function () {
      return { format: () => '10:00\u202fAM' } as unknown as Intl.DateTimeFormat
    })
    expect(formatTimeRange(START, END, 'Asia/Manila')).toBe('10:00 AM - 10:00 AM')
  })

  it('falls back to a readable text for an invalid date', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(formatDateTime('not a date', 'Asia/Manila')).toBe('Date not available')
  })
})

describe('groupSlotsByDate', () => {
  it('groups by the date at the venue, in order', () => {
    const groups = groupSlotsByDate(
      [slotAt('2026-12-28T16:00:00Z'), slotAt('2026-12-27T23:00:00Z')],
      'Asia/Manila',
    )
    expect([...groups.keys()]).toEqual(['2026-12-28', '2026-12-29'])
  })
})

describe('formatDuration', () => {
  it('formats hours and minutes', () => {
    expect(formatDuration('2026-12-24T09:00:00Z', '2026-12-24T11:30:00Z')).toBe('2h 30m')
    expect(formatDuration('2026-12-24T09:00:00Z', '2026-12-24T10:00:00Z')).toBe('1h')
    expect(formatDuration('2026-12-24T09:00:00Z', '2026-12-24T09:45:00Z')).toBe('45m')
  })
})

describe('isRealCalendarDate', () => {
  it('accepts real dates, including a leap day', () => {
    expect(isRealCalendarDate('2026-12-24')).toBe(true)
    expect(isRealCalendarDate('2028-02-29')).toBe(true)
  })

  it('rejects impossible dates and other formats', () => {
    expect(isRealCalendarDate('2027-02-31')).toBe(false)
    expect(isRealCalendarDate('2027-02-29')).toBe(false)
    expect(isRealCalendarDate('2027-13-01')).toBe(false)
    expect(isRealCalendarDate('2027-1-01')).toBe(false)
    expect(isRealCalendarDate('')).toBe(false)
  })
})

describe('isPastDayEverywhere', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  // The last zone to finish a day is UTC-12, where it is still the 27th here
  it('is true only once the day has ended in every zone', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-28T06:00:00Z'))
    expect(isPastDayEverywhere('2026-12-26')).toBe(true)
    expect(isPastDayEverywhere('2026-12-27')).toBe(false)
    expect(isPastDayEverywhere('2026-12-28')).toBe(false)
  })

  it('moves on at noon UTC', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-28T11:59:59Z'))
    expect(isPastDayEverywhere('2026-12-27')).toBe(false)
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'))
    expect(isPastDayEverywhere('2026-12-27')).toBe(true)
  })
})
