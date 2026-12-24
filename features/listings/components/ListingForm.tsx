'use client'

import { useActionState, useEffect, useRef, type InputHTMLAttributes } from 'react'
import { createListingAction, updateListingAction, ListingActionState } from '../actions'
import { LISTING_CATEGORIES, BOOKING_MODES } from '@/lib/constants/listings'
import type { ListingFormValues } from '../validation'
import { DEFAULT_TIME_ZONE, findTimeZone } from '@/lib/utils/timezone'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { ImageUpload } from './ImageUpload'

interface ListingFormProps {
  /** When present, the form operates in edit mode. */
  listingId?: string
  /** Pre-populated values for edit mode. */
  initialData?: Partial<ListingFormValues & { price_cents: number }>
  /** Listed on the server: the browser's own list can differ. */
  timeZones: string[]
  /** The zone cannot change while the listing has slots. */
  timeZoneLocked?: boolean
}

/**
 * A form is reset after its action runs. Marking the selected option as the
 * default keeps the choice through that reset.
 */
function keepSelection(select: HTMLSelectElement) {
  for (const option of select.options) option.defaultSelected = option.selected
}


function centsToDollarString(cents: number): string {
  return (cents / 100).toFixed(2)
}

const req = <span className="text-danger dark:text-red-400" aria-hidden="true">*</span>

/** Number input with a leading "$" adornment; accepts native input props. */
function PriceInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 select-none text-sm text-fg-muted">
        $
      </span>
      <Input {...props} className="pl-7" />
    </div>
  )
}

const categoryLabels: Record<string, string> = {
  'photography-studio': 'Photography Studio',
  'event-venue': 'Event Venue',
  'meeting-room': 'Meeting Room',
  'activity-space': 'Activity Space',
}

export function ListingForm({
  listingId,
  initialData,
  timeZones,
  timeZoneLocked = false,
}: ListingFormProps) {
  const isEdit = !!listingId
  const action = isEdit ? updateListingAction : createListingAction

  const [state, formAction, isPending] = useActionState<ListingActionState | null, FormData>(
    action,
    null
  )

  const errors = state?.errors ?? {}

  const initialTimeZone = initialData?.time_zone ?? DEFAULT_TIME_ZONE
  // A stored zone may go by a name the server does not list
  const timeZoneOptions = timeZones.includes(initialTimeZone)
    ? timeZones
    : [initialTimeZone, ...timeZones]

  const timeZoneRef = useRef<HTMLSelectElement>(null)
  const timeZoneChosen = useRef(false)

  // The browser's zone is only known after mount. It must not replace a choice,
  // including one made before the page hydrated.
  useEffect(() => {
    const select = timeZoneRef.current
    if (isEdit || !select || timeZoneChosen.current || select.value !== DEFAULT_TIME_ZONE) return

    const browserZone = new Intl.DateTimeFormat().resolvedOptions().timeZone
    select.value = findTimeZone(browserZone, timeZones) ?? DEFAULT_TIME_ZONE
    keepSelection(select)
  }, [isEdit, timeZones])

  const defaultPrice =
    initialData?.price_cents !== undefined
      ? centsToDollarString(initialData.price_cents)
      : ''

  return (
    <form action={formAction} className="space-y-6" noValidate>
      {/* Hidden listing_id for edit mode */}
      {isEdit && <input type="hidden" name="listing_id" value={listingId} />}

      {/* General error */}
      {state?.generalError && (
        <div
          id="listing-form-general-error"
          className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300"
          role="alert"
        >
          {state.generalError}
        </div>
      )}

      <Field id="title" label={<>Listing title {req}</>} error={errors.title?.[0]}>
        <Input
          name="title"
          type="text"
          maxLength={100}
          required
          autoComplete="off"
          defaultValue={initialData?.title ?? ''}
          placeholder="e.g. Sunlit Photography Studio — Downtown"
        />
      </Field>

      <Field id="category" label={<>Category {req}</>} error={errors.category?.[0]}>
        <Select name="category" required defaultValue={initialData?.category ?? ''}>
          <option value="" disabled>
            Select a category
          </option>
          {LISTING_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {categoryLabels[cat]}
            </option>
          ))}
        </Select>
      </Field>

      <Field id="description" label="Description" error={errors.description?.[0]}>
        <Textarea
          name="description"
          rows={4}
          maxLength={2000}
          defaultValue={initialData?.description ?? ''}
          placeholder="Describe your space — amenities, rules, access details…"
        />
      </Field>

      <Field
        id="price_dollars"
        label={<>Price per slot (USD) {req}</>}
        error={errors.price_cents?.[0]}
      >
        <PriceInput
          name="price_dollars"
          type="number"
          min="0.01"
          step="0.01"
          required
          defaultValue={defaultPrice}
          placeholder="0.00"
        />
      </Field>

      {/* Images */}
      <ImageUpload initialImages={initialData?.images} />

      <Field id="location" label={<>Location {req}</>} error={errors.location?.[0]}>
        <Input
          name="location"
          type="text"
          required
          defaultValue={initialData?.location ?? ''}
          placeholder="e.g. Downtown San Francisco, CA"
        />
      </Field>

      {timeZoneLocked ? (
        <Field
          id="time_zone"
          label="Time zone"
          hint="The time zone cannot change while this listing has slots. If a slot has bookings, create a new listing instead."
          error={errors.time_zone?.[0]}
        >
          <Input name="time_zone" type="text" readOnly value={initialTimeZone} />
        </Field>
      ) : (
        <Field
          id="time_zone"
          label={<>Time zone {req}</>}
          hint="Slot times are entered and shown in this zone."
          error={errors.time_zone?.[0]}
        >
          <Select
            ref={timeZoneRef}
            name="time_zone"
            required
            defaultValue={initialTimeZone}
            onChange={(e) => {
              timeZoneChosen.current = true
              keepSelection(e.target)
            }}
          >
            {timeZoneOptions.map((timeZone) => (
              <option key={timeZone} value={timeZone}>
                {timeZone}
              </option>
            ))}
          </Select>
        </Field>
      )}

      {/* Booking mode */}
      <fieldset>
        <legend className="mb-2 block text-sm font-medium text-fg">
          Booking mode {req}
        </legend>
        <div className="flex flex-col gap-3 sm:flex-row">
          {BOOKING_MODES.map((mode) => (
            <label
              key={mode}
              className="flex flex-1 cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-primary/40 dark:border-slate-800 dark:bg-slate-900 has-[:checked]:border-primary has-[:checked]:bg-primary/10 dark:has-[:checked]:bg-primary/20"
            >
              <input
                type="radio"
                name="booking_mode"
                value={mode}
                defaultChecked={
                  initialData?.booking_mode
                    ? initialData.booking_mode === mode
                    : mode === 'request'
                }
                className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
              />
              <span>
                <span className="block text-sm font-medium text-slate-900 dark:text-white capitalize">
                  {mode === 'instant' ? 'Instant Book' : 'Request to Book'}
                </span>
                <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                  {mode === 'instant'
                    ? 'Guests can book immediately without waiting for approval'
                    : 'You approve each booking request before it is confirmed'}
                </span>
              </span>
            </label>
          ))}
        </div>
        {errors.booking_mode && (
          <p className="mt-1 text-xs text-danger dark:text-red-400" aria-live="polite">
            {errors.booking_mode[0]}
          </p>
        )}
      </fieldset>

      {/* Submit */}
      <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-6 dark:border-slate-800">
        <Button asChild href="/dashboard/listings" variant="secondary">
          Cancel
        </Button>
        <Button
          id="listing-form-submit-btn"
          type="submit"
          loading={isPending}
          loadingLabel={isEdit ? 'Saving…' : 'Creating…'}
        >
          {isEdit ? 'Save changes' : 'Create listing'}
        </Button>
      </div>
    </form>
  )
}
