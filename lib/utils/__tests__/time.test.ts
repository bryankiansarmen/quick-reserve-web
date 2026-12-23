import { describe, it, expect, vi } from 'vitest'
import { formatAvailabilityDate, formatDateTime } from '../time'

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
