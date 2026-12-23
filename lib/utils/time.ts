/**
 * Time and date formatting utilities for display throughout the app.
 */

/**
 * Format a time range into a human-readable string.
 * Example: "9:00 AM - 12:00 PM" or "14:30 - 16:30" (24h format)
 *
 * @param startTime ISO 8601 timestamp (UTC)
 * @param endTime ISO 8601 timestamp (UTC)
 * @param locale Browser locale string (defaults to 'en-US')
 * @returns Formatted time range string
 */
export function formatTimeRange(
  startTime: string,
  endTime: string,
  locale = 'en-US',
): string {
  try {
    const start = new Date(startTime)
    const end = new Date(endTime)

    // Format times using Intl.DateTimeFormat for locale awareness
    const timeFormatter = new Intl.DateTimeFormat(locale, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: locale === 'en-US', // 12-hour for US, 24-hour for others
    })

    const startStr = timeFormatter.format(start)
    const endStr = timeFormatter.format(end)

    return `${startStr} - ${endStr}`
  } catch (error) {
    console.error('[formatTimeRange] Error formatting times:', error)
    return 'Time not available'
  }
}

/**
 * Format a date for display in the availability calendar.
 * Example: "Monday, July 28" or "Mo, 28 Jul" (condensed)
 *
 * @param dateStr ISO date string (YYYY-MM-DD or full ISO timestamp)
 * @param format 'long' | 'short' (default: 'long')
 * @param locale Browser locale string (defaults to 'en-US')
 * @returns Formatted date string
 */
export function formatAvailabilityDate(
  dateStr: string,
  format: 'long' | 'short' = 'long',
  locale = 'en-US',
): string {
  try {
    const date = new Date(dateStr)

    if (format === 'long') {
      return new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      }).format(date)
    } else {
      return new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }).format(date)
    }
  } catch (error) {
    console.error('[formatAvailabilityDate] Error formatting date:', error)
    return 'Date not available'
  }
}

/**
 * Format a single moment, such as a deadline, with its date, time and time zone.
 * Example: "Monday, July 28 at 9:00 AM UTC"
 *
 * @param isoTime ISO 8601 timestamp
 * @param locale Browser locale string (defaults to 'en-US')
 * @returns Formatted date and time string
 */
export function formatDateTime(isoTime: string, locale = 'en-US'): string {
  try {
    const date = new Date(isoTime)
    const time = new Intl.DateTimeFormat(locale, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: locale === 'en-US',
      timeZoneName: 'short',
    }).format(date)

    return `${formatAvailabilityDate(isoTime, 'long', locale)} at ${time}`
  } catch (error) {
    console.error('[formatDateTime] Error formatting date and time:', error)
    return 'Date not available'
  }
}

/**
 * Group slots by date (YYYY-MM-DD).
 * Returns a Map of date strings to arrays of slots on that date.
 *
 * @param slots Array of availability slots
 * @returns Map of date strings to slot arrays, sorted chronologically
 */
export function groupSlotsByDate<
  T extends { start_time: string; end_time: string; id: string; is_booked: boolean },
>(slots: T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>()

  for (const slot of slots) {
    // Extract just the date part (YYYY-MM-DD)
    const dateStr = slot.start_time.split('T')[0]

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
 * Format a slot as date plus time range using the browser locale.
 * Examples:
 *   US: "Mon, Jan 15, 2026 • 2:00 PM – 4:00 PM"
 *   UK: "Mon, 15 Jan 2026 • 14:00 – 16:00"
 * Uses undefined locale to respect the browser's locale preference.
 */
export function formatSlotRange(startTime: string, endTime: string): string {
  const start = new Date(startTime)
  const end = new Date(endTime)

  const dateFormatter = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })

  const timeFormatter = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true, // Adapts to locale (becomes 24h where appropriate)
  })

  return `${dateFormatter.format(start)} • ${timeFormatter.format(start)} – ${timeFormatter.format(end)}`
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
 * True when a YYYY-MM-DD day is before today's UTC day. Search dates are UTC
 * days, so this does not depend on the machine's time zone.
 */
export function isPastUtcDay(dateStr: string): boolean {
  return dateStr < new Date().toISOString().slice(0, 10)
}
