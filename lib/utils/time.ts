/**
 * Time and date formatting utilities for display throughout the app.
 * Times are shown in the venue's zone, so that the server and every browser
 * render the same text.
 */

import { BOOKING_WINDOW_DAYS } from '@/lib/constants/listings'
import { formatZoneLabel, toLocalDate } from './timezone'

/**
 * Format an instant in en-US. Some ICU versions put a narrow no-break space
 * before AM and PM, which would differ between server and browser.
 */
function format(at: string, timeZone: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone })
    .format(new Date(at))
    .replace(/\u202f/g, ' ')
}

const TIME: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }

/**
 * Format a time range into a human-readable string.
 * Example: "9:00 AM - 12:00 PM"
 *
 * @param startTime ISO 8601 timestamp (UTC)
 * @param endTime ISO 8601 timestamp (UTC)
 * @param timeZone IANA time zone of the venue
 * @returns Formatted time range string
 */
export function formatTimeRange(startTime: string, endTime: string, timeZone: string): string {
  try {
    return `${format(startTime, timeZone, TIME)} - ${format(endTime, timeZone, TIME)}`
  } catch (error) {
    console.error('[formatTimeRange] Error formatting times:', error)
    return 'Time not available'
  }
}

/**
 * Format a date for display.
 * Example: "Monday, July 28"
 *
 * @param at ISO 8601 timestamp
 * @param timeZone IANA time zone of the venue
 * @returns Formatted date string
 */
export function formatAvailabilityDate(at: string, timeZone: string): string {
  try {
    return format(at, timeZone, { weekday: 'long', month: 'long', day: 'numeric' })
  } catch (error) {
    console.error('[formatAvailabilityDate] Error formatting date:', error)
    return 'Date not available'
  }
}

/**
 * Format a single moment, such as a deadline, with its date, time and time zone.
 * Example: "Monday, July 28 at 9:00 AM GMT+8"
 *
 * @param at ISO 8601 timestamp
 * @param timeZone IANA time zone of the venue
 * @returns Formatted date and time string
 */
export function formatDateTime(at: string, timeZone: string): string {
  try {
    const time = format(at, timeZone, TIME)
    return `${formatAvailabilityDate(at, timeZone)} at ${time} ${formatZoneLabel(timeZone, at)}`
  } catch (error) {
    console.error('[formatDateTime] Error formatting date and time:', error)
    return 'Date not available'
  }
}

/**
 * Group slots by their date at the venue (YYYY-MM-DD).
 * Returns a Map of date strings to arrays of slots on that date.
 *
 * @param slots Array of availability slots
 * @param timeZone IANA time zone of the venue
 * @returns Map of date strings to slot arrays, sorted chronologically
 */
export function groupSlotsByDate<
  T extends { start_time: string; end_time: string; id: string; is_booked: boolean },
>(slots: T[], timeZone: string): Map<string, T[]> {
  const grouped = new Map<string, T[]>()

  for (const slot of slots) {
    const dateStr = toLocalDate(slot.start_time, timeZone)

    if (!grouped.has(dateStr)) {
      grouped.set(dateStr, [])
    }
    grouped.get(dateStr)!.push(slot)
  }

  // Convert to sorted array of entries (chronological order)
  return new Map(Array.from(grouped).sort((a, b) => a[0].localeCompare(b[0])))
}

/**
 * Format slot duration as a human-readable string.
 * Examples: "2h 30m", "1h", "45m"
 */
export function formatDuration(startTime: string, endTime: string): string {
  const ms = new Date(endTime).getTime() - new Date(startTime).getTime()
  const hours = Math.floor(ms / (1000 * 60 * 60))
  const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60))

  if (hours === 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`
  return `${hours}h ${minutes}m`
}

/**
 * Format a slot as date plus time range.
 * Example: "Mon, Jan 15, 2026 • 2:00 PM – 4:00 PM"
 */
export function formatSlotRange(startTime: string, endTime: string, timeZone: string): string {
  const date = format(startTime, timeZone, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })

  return `${date} • ${format(startTime, timeZone, TIME)} – ${format(endTime, timeZone, TIME)}`
}

/**
 * Format a slot briefly, for places with little room.
 * Example: "Mon, Jan 15 · 2:00 PM – 4:00 PM GMT+8"
 */
export function formatSlotSummary(startTime: string, endTime: string, timeZone: string): string {
  const date = format(startTime, timeZone, { weekday: 'short', month: 'short', day: 'numeric' })
  const times = `${format(startTime, timeZone, TIME)} – ${format(endTime, timeZone, TIME)}`

  return `${date} · ${times} ${formatZoneLabel(timeZone, startTime)}`
}

/** The latest start time a buyer can see now. */
export function bookingWindowEnd(now: Date): Date {
  return new Date(now.getTime() + BOOKING_WINDOW_DAYS * 24 * 60 * 60 * 1000)
}

/**
 * True when the string is a real calendar date written as YYYY-MM-DD.
 * Rejects impossible dates such as 2027-02-31.
 */
export function isRealCalendarDate(dateStr: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr)
  if (!match) return false
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

/**
 * True when a YYYY-MM-DD day has ended in every time zone. Venues are in
 * different zones, so a search date is refused only when it is past for all of
 * them. This does not depend on the machine's time zone.
 */
export function isPastDayEverywhere(dateStr: string): boolean {
  // UTC-12 is the last zone to finish a day
  return dateStr < new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString().slice(0, 10)
}
