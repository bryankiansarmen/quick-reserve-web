import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  formatAvailabilityDate,
  formatDateTime,
  formatDuration,
  formatSlotRange,
  isPastUtcDay,
  isRealCalendarDate,
} from '../time'

describe('formatDateTime', () => {
  it('shows the date, the time and the time zone', () => {
    const iso = '2026-12-24T09:30:00Z'
    expect(formatDateTime(iso)).toMatch(/ at \d{1,2}:\d{2} (AM|PM) \S+$/)
    expect(formatDateTime(iso).split(' at ')[0]).toBe(formatAvailabilityDate(iso))
  })

  it('falls back to a readable text for an invalid date', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(formatDateTime('not a date')).toBe('Date not available')
    consoleError.mockRestore()
  })
})

describe('formatDuration', () => {
  it('formats hours and minutes', () => {
    expect(formatDuration('2026-12-24T09:00:00Z', '2026-12-24T11:30:00Z')).toBe('2h 30m')
    expect(formatDuration('2026-12-24T09:00:00Z', '2026-12-24T10:00:00Z')).toBe('1h')
    expect(formatDuration('2026-12-24T09:00:00Z', '2026-12-24T09:45:00Z')).toBe('45m')
  })
})

describe('formatSlotRange', () => {
  it('shows the date and the time range', () => {
    const text = formatSlotRange('2026-12-24T09:00:00Z', '2026-12-24T11:00:00Z')
    expect(text).toContain(' • ')
    expect(text).toContain(' – ')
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

describe('isPastUtcDay', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('compares by UTC day', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T01:00:00Z'))
    expect(isPastUtcDay('2026-12-23')).toBe(true)
    expect(isPastUtcDay('2026-12-24')).toBe(false)
    expect(isPastUtcDay('2026-12-25')).toBe(false)
  })
})
