/**
 * Conversions between instants and the local time of a listing's IANA time zone.
 */

export const DEFAULT_TIME_ZONE = 'Asia/Manila'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * All time zones a listing can use, sorted.
 */
export function listTimeZones(): string[] {
  // Some runtimes leave UTC out of the supported values
  return [...new Set([...Intl.supportedValuesOf('timeZone'), 'UTC'])].sort()
}

/**
 * True for any named zone this runtime knows, listed or not, so that a stored
 * zone can always be saved again. Offsets such as +08:00 are not names. The
 * database checks the exact spelling.
 */
export function isSupportedTimeZone(value: string): boolean {
  return !/^[+-]/.test(value) && canonicalTimeZone(value) !== undefined
}

/**
 * The entry of a list that names the same zone as a value. Runtimes differ in
 * which name they use for some zones, such as Asia/Kolkata and Asia/Calcutta.
 */
export function findTimeZone(value: string, timeZones: string[]): string | undefined {
  if (timeZones.includes(value)) return value

  const canonical = canonicalTimeZone(value)
  return canonical && timeZones.find((timeZone) => canonicalTimeZone(timeZone) === canonical)
}

/**
 * The name this runtime uses for a zone, or undefined if it does not know it.
 * Alias matching relies on every alias of a zone getting one name here. If an
 * engine stops doing so, the browser prefill falls back to the default.
 */
function canonicalTimeZone(value: string): string | undefined {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone
  } catch {
    return undefined
  }
}

/**
 * Convert a time typed for a zone into an instant.
 * A time that occurs twice (clocks set back) means the first one.
 *
 * @param local Local date and time, exactly YYYY-MM-DDTHH:mm
 * @param timeZone IANA time zone name
 * @returns ISO 8601 timestamp (UTC), or null if the text is malformed or the
 * time does not exist in the zone
 */
export function localTimeToUtc(local: string, timeZone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null
  // Years below 1000 are not padded when formatted back, and the probe a day
  // before early 1000 falls in one
  if (local < '1001') return null

  // The typed text read as if it were UTC
  const wall = Date.parse(`${local}:00Z`)
  if (Number.isNaN(wall)) return null

  // The offsets a day either side cover both sides of a clock change
  const match = [wall - DAY_MS, wall + DAY_MS]
    .map((probe) => {
      const offset = Date.parse(`${toLocalDateTime(new Date(probe), timeZone)}:00Z`) - probe
      return new Date(wall - offset)
    })
    .sort((a, b) => a.getTime() - b.getTime())
    // Skipped and impossible times do not format back to what was typed
    .find((candidate) => toLocalDateTime(candidate, timeZone) === local)

  return match ? match.toISOString() : null
}

/**
 * The local date and time of an instant in a zone, as YYYY-MM-DDTHH:mm.
 * A string `at` must include Z or an offset; without one it is read in the
 * machine's zone.
 */
export function toLocalDateTime(at: string | Date, timeZone: string): string {
  // The Swedish locale writes dates as YYYY-MM-DD HH:mm
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(new Date(at))
    .replace(' ', 'T')
}

/**
 * The local calendar date of an instant in a zone, as YYYY-MM-DD.
 * A string `at` must include Z or an offset; without one it is read in the
 * machine's zone.
 */
export function toLocalDate(at: string | Date, timeZone: string): string {
  return toLocalDateTime(at, timeZone).slice(0, 10)
}

/**
 * The zone's offset label at an instant, for example "GMT+8".
 * A string `at` must include Z or an offset; without one it is read in the
 * machine's zone.
 */
export function formatZoneLabel(timeZone: string, at: string | Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'shortOffset',
  }).formatToParts(new Date(at))

  return parts.find((part) => part.type === 'timeZoneName')!.value
}
