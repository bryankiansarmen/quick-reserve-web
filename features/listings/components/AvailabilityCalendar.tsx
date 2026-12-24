'use client'

import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { TimeZoneNote } from '@/components/ui/TimeZoneNote'
import { BOOKING_WINDOW_DAYS } from '@/lib/constants/listings'
import { formatTimeRange, formatAvailabilityDate, groupSlotsByDate } from '@/lib/utils/time'
import type { AvailabilitySlot } from '../types'

/** Dates shown before the "Show more dates" button. */
const INITIAL_DATE_COUNT = 5

interface AvailabilityCalendarProps {
  slots: AvailabilitySlot[]
  timeZone: string // The listing's zone, which all times are shown in
  totalSlots?: number // Total slots for this listing (booked + available)
  selectedSlotId?: string | null // ID of the currently selected slot
  onSlotSelect?: (slotId: string) => void // Called when an available slot is chosen
}

/**
 * AvailabilityCalendar: Display time slots grouped by date.
 *
 * - Read-only mode (no `onSlotSelect`): one row per slot with an Available/Booked badge.
 * - Selectable mode: each date is a `radiogroup` (labelled by the date heading) of
 *   chip radios. Roving tabindex: Arrow keys move between free chips, Space/Enter
 *   selects. Booked chips are `aria-disabled` and skipped.
 * - Only the first 5 dates show until "Show more dates (N)" is pressed.
 *
 * Used in:
 * - Listing detail page (via BookingSection)
 */
export function AvailabilityCalendar({
  slots,
  timeZone,
  totalSlots = 0,
  selectedSlotId = null,
  onSlotSelect,
}: AvailabilityCalendarProps) {
  const [showAll, setShowAll] = useState(false)
  const baseId = useId()
  const headingIdFor = (index: number) => `${baseId}-date-${index}`

  if (!slots || slots.length === 0) {
    return (
      <div className="space-y-4">
        <AvailabilityHeading timeZone={timeZone} times={[]} />
        <div className="rounded-2xl border border-default bg-surface-muted p-8 text-center">
          <p className="text-fg-muted">
            {totalSlots > 0
              ? `All upcoming slots for the next ${BOOKING_WINDOW_DAYS} days are currently booked. Check back soon!`
              : `No upcoming availability for the next ${BOOKING_WINDOW_DAYS} days`}
          </p>
        </div>
      </div>
    )
  }

  const dateEntries = Array.from(groupSlotsByDate(slots, timeZone).entries())
  const visibleEntries = showAll ? dateEntries : dateEntries.slice(0, INITIAL_DATE_COUNT)
  const hiddenCount = dateEntries.length - visibleEntries.length

  return (
    <div className="space-y-6">
      <AvailabilityHeading
        timeZone={timeZone}
        times={visibleEntries.flatMap(([, dateSlots]) => dateSlots.map(slot => slot.start_time))}
      />

      <div className={onSlotSelect ? 'space-y-6' : 'space-y-4'}>
        {visibleEntries.map(([dateStr, dateSlots], index) => {
          const headingId = headingIdFor(index)
          // The first revealed heading receives focus after "Show more dates".
          const headingTabIndex = index === INITIAL_DATE_COUNT ? -1 : undefined
          const dateLabel = formatAvailabilityDate(dateSlots[0].start_time, timeZone)

          if (onSlotSelect) {
            return (
              <div key={dateStr}>
                <h3
                  id={headingId}
                  tabIndex={headingTabIndex}
                  className="mb-3 rounded font-semibold text-fg focus:outline-none focus:ring-2 focus:ring-primary-fg focus:ring-offset-2 focus:ring-offset-page"
                >
                  {dateLabel}
                </h3>
                <SlotRadioGroup
                  labelledBy={headingId}
                  slots={dateSlots}
                  timeZone={timeZone}
                  selectedSlotId={selectedSlotId}
                  onSlotSelect={onSlotSelect}
                />
              </div>
            )
          }

          return (
            <ReadOnlyDate
              key={dateStr}
              dateLabel={dateLabel}
              slots={dateSlots}
              timeZone={timeZone}
              headingId={headingId}
              headingTabIndex={headingTabIndex}
            />
          )
        })}
      </div>

      {hiddenCount > 0 && (
        <Button
          variant="ghost"
          onClick={() => {
            // The button unmounts on reveal; move focus to the first newly shown
            // date so it does not drop to <body>.
            flushSync(() => setShowAll(true))
            document.getElementById(headingIdFor(INITIAL_DATE_COUNT))?.focus()
          }}
        >
          Show more dates ({hiddenCount})
        </Button>
      )}
    </div>
  )
}

function AvailabilityHeading({ timeZone, times }: { timeZone: string; times: string[] }) {
  return (
    <div className="space-y-1">
      <h2 className="text-xl font-semibold text-fg">Availability</h2>
      <TimeZoneNote timeZone={timeZone} times={times} />
    </div>
  )
}

function SlotRadioGroup({
  labelledBy,
  slots,
  timeZone,
  selectedSlotId,
  onSlotSelect,
}: {
  labelledBy: string
  slots: AvailabilitySlot[]
  timeZone: string
  selectedSlotId: string | null
  onSlotSelect: (slotId: string) => void
}) {
  const chipRefs = useRef(new Map<string, HTMLButtonElement>())
  const freeSlots = slots.filter(slot => !slot.is_booked)
  const selectedInGroup = freeSlots.find(slot => slot.id === selectedSlotId)
  const [activeId, setActiveId] = useState<string | null>(null)

  // The single tabbable chip (APG radio group): the checked chip, else the last
  // focused free chip, else the first free one.
  const tabbableId =
    selectedInGroup?.id ??
    (activeId && freeSlots.some(slot => slot.id === activeId) ? activeId : null) ??
    freeSlots[0]?.id ??
    null

  function moveFocus(fromId: string, step: 1 | -1) {
    const index = freeSlots.findIndex(slot => slot.id === fromId)
    if (index === -1 || freeSlots.length === 0) return
    const next = freeSlots[(index + step + freeSlots.length) % freeSlots.length]
    setActiveId(next.id)
    chipRefs.current.get(next.id)?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, slot: AvailabilitySlot) {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        event.preventDefault()
        moveFocus(slot.id, 1)
        break
      case 'ArrowLeft':
      case 'ArrowUp':
        event.preventDefault()
        moveFocus(slot.id, -1)
        break
      case ' ':
      case 'Enter':
        // Handled here (not via the native click) so selection fires once, on keydown.
        event.preventDefault()
        if (!slot.is_booked) onSlotSelect(slot.id)
        break
    }
  }

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      className="grid grid-cols-2 gap-2 sm:grid-cols-3"
    >
      {slots.map(slot => {
        const isSelected = !slot.is_booked && slot.id === selectedSlotId
        const timeRange = formatTimeRange(slot.start_time, slot.end_time, timeZone)

        const stateClasses = slot.is_booked
          ? 'cursor-not-allowed border-dashed border-default bg-surface text-fg-muted'
          : isSelected
            ? 'border-primary bg-primary text-white'
            : 'border-default bg-surface text-fg hover:border-primary'

        return (
          <button
            key={slot.id}
            ref={node => {
              if (node) chipRefs.current.set(slot.id, node)
              else chipRefs.current.delete(slot.id)
            }}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-disabled={slot.is_booked || undefined}
            tabIndex={slot.id === tabbableId ? 0 : -1}
            onClick={() => {
              if (!slot.is_booked) onSlotSelect(slot.id)
            }}
            onFocus={() => {
              if (!slot.is_booked) setActiveId(slot.id)
            }}
            onKeyDown={event => handleKeyDown(event, slot)}
            className={`relative flex min-h-11 flex-col items-start rounded-lg border-2 px-3 py-2 text-left transition-colors duration-150 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-fg focus-visible:ring-offset-2 focus-visible:ring-offset-page ${stateClasses}`}
          >
            <span className={`pr-5 text-sm font-medium ${slot.is_booked ? 'line-through' : ''}`}>
              {timeRange}
            </span>
            <span className="text-xs">{slot.is_booked ? 'Booked' : 'Available'}</span>
            {isSelected && (
              <Check
                aria-hidden="true"
                className="absolute right-2 top-2 h-4 w-4 motion-safe:animate-[chip-check-in_150ms_ease-out]"
              />
            )}
          </button>
        )
      })}
    </div>
  )
}

function ReadOnlyDate({
  dateLabel,
  slots,
  timeZone,
  headingId,
  headingTabIndex,
}: {
  dateLabel: string
  slots: AvailabilitySlot[]
  timeZone: string
  headingId: string
  headingTabIndex?: number
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-default bg-surface">
      <div className="border-b border-default bg-surface-muted px-4 py-3">
        <h3
          id={headingId}
          tabIndex={headingTabIndex}
          className="rounded font-semibold text-fg focus:outline-none focus:ring-2 focus:ring-primary-fg focus:ring-offset-2 focus:ring-offset-surface-muted"
        >
          {dateLabel}
        </h3>
      </div>
      <div className="divide-y [&>*]:border-default">
        {slots.map(slot => (
          <div
            key={slot.id}
            className={`flex items-center justify-between px-4 py-3 ${
              slot.is_booked ? 'bg-surface-muted' : ''
            }`}
          >
            <span className={`font-medium ${slot.is_booked ? 'text-fg-muted line-through' : 'text-fg'}`}>
              {formatTimeRange(slot.start_time, slot.end_time, timeZone)}
            </span>
            <span
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                slot.is_booked
                  ? 'bg-surface text-fg-muted'
                  : 'bg-success/10 text-fg dark:bg-success/20'
              }`}
            >
              {slot.is_booked ? 'Booked' : 'Available'}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
