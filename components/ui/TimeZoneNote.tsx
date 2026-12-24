'use client'

import { useSyncExternalStore } from 'react'
import { formatZoneLabel } from '@/lib/utils/timezone'

const subscribeToNothing = () => () => {}

interface TimeZoneNoteProps {
  timeZone: string
  /** The moments shown under the note, whose offsets it names. */
  times: string[]
}

/**
 * TimeZoneNote: one line saying which zone the times below it are in.
 *
 * A zone with daylight saving can have two offsets among the times shown, and
 * both are then named. With no times, the current offset is named.
 */
export function TimeZoneNote({ timeZone, times }: TimeZoneNoteProps) {
  // Depends on the current time, so it is left out of the server render, which
  // could not match it
  const currentLabel = useSyncExternalStore(
    subscribeToNothing,
    () => formatZoneLabel(timeZone, new Date()),
    () => undefined,
  )
  const label = times.length
    ? [...new Set(times.map((at) => formatZoneLabel(timeZone, at)))].join(' / ')
    : currentLabel

  return (
    <p className="text-sm text-fg-muted">
      {`Times are in ${timeZone}${label ? ` (${label})` : ''}`}
    </p>
  )
}
