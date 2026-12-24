'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { slotSchema } from '@/features/listings/validation'
import { localTimeToUtc } from '@/lib/utils/timezone'
import type { SlotActionState, AvailabilitySlot } from '@/features/listings/types'

/** The error for a typed time that could not be converted to an instant. */
function slotTimeError(value: string, field: 'start' | 'end'): string {
  // localTimeToUtc also refuses years before 1001, which exist in every zone
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) && value >= '1001'
    ? 'This time does not exist in the listing’s time zone.'
    : `Invalid ${field} time format`
}

export async function addSlotAction(
  _prevState: SlotActionState | null,
  formData: FormData
): Promise<SlotActionState> {
  const supabase = await createClient()

  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError || !user) {
    return { errors: { general: ['You must be signed in to add slots.'] } }
  }

  const listingId = formData.get('listing_id') as string
  if (!listingId) {
    return { errors: { general: ['Missing listing ID.'] } }
  }

  const { data: listing, error: listingError } = await supabase
    .from('listings')
    .select('seller_id, time_zone')
    .eq('id', listingId)
    .single()

  if (listingError || !listing) {
    return { errors: { general: ['Listing not found.'] } }
  }

  if (listing.seller_id !== user.id) {
    return { errors: { general: ['You do not have permission to add slots to this listing.'] } }
  }

  // Typed times carry no zone: they are times at the venue
  const startTimeInput = String(formData.get('start_time') ?? '')
  const endTimeInput = String(formData.get('end_time') ?? '')
  const startTime = localTimeToUtc(startTimeInput, listing.time_zone)
  const endTime = localTimeToUtc(endTimeInput, listing.time_zone)

  if (!startTime || !endTime) {
    return {
      errors: {
        ...(!startTime && { start_time: [slotTimeError(startTimeInput, 'start')] }),
        ...(!endTime && { end_time: [slotTimeError(endTimeInput, 'end')] }),
      },
    }
  }

  const result = slotSchema.safeParse({ start_time: startTime, end_time: endTime })

  if (!result.success) {
    return { errors: result.error.flatten().fieldErrors as Record<string, string[]> }
  }

  const { error: insertError } = await supabase
    .from('availability_slots')
    .insert({
      listing_id: listingId,
      start_time: result.data.start_time,
      end_time: result.data.end_time,
    })

  if (insertError) {
    if (insertError.code === '23P01') {
      const { data: conflicting } = await supabase
        .from('availability_slots')
        .select('start_time, end_time')
        .eq('listing_id', listingId)
        .filter('start_time', 'lt', result.data.end_time)
        .filter('end_time', 'gt', result.data.start_time)
        .order('start_time', { ascending: true })
        .limit(1)
        .single()

      return {
        errors: {
          overlap: ['This time slot overlaps with an existing availability window']
        },
        conflictingSlot: conflicting || undefined
      }
    }

    return { errors: { general: [insertError.message] } }
  }

  revalidatePath('/dashboard/listings')
  revalidatePath(`/dashboard/listings/${listingId}/slots`)

  return { success: true }
}

export async function deleteSlotAction(
  listingId: string,
  slotId: string
): Promise<SlotActionState> {
  const supabase = await createClient()

  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError || !user) {
    return { errors: { general: ['You must be signed in to delete slots.'] } }
  }

  const { data: listing, error: listingError } = await supabase
    .from('listings')
    .select('seller_id')
    .eq('id', listingId)
    .single()

  if (listingError || !listing) {
    return { errors: { general: ['Listing not found.'] } }
  }

  if (listing.seller_id !== user.id) {
    return { errors: { general: ['You do not have permission to delete slots from this listing.'] } }
  }

  const { data: slot, error: slotError } = await supabase
    .from('availability_slots')
    .select('is_booked')
    .eq('id', slotId)
    .eq('listing_id', listingId)
    .single()

  if (slotError || !slot) {
    return { errors: { general: ['Slot not found.'] } }
  }

  if (slot.is_booked) {
    return {
      errors: {
        general: ['Cannot delete this slot because it has an active booking.']
      }
    }
  }

  const { error: deleteError } = await supabase
    .from('availability_slots')
    .delete()
    .eq('id', slotId)
    .eq('listing_id', listingId)

  if (deleteError) {
    if (deleteError.code === '23503') {
      return { errors: { general: ['Cannot delete this slot because it has bookings.'] } }
    }
    return { errors: { general: [deleteError.message] } }
  }

  revalidatePath('/dashboard/listings')
  revalidatePath(`/dashboard/listings/${listingId}/slots`)

  return { success: true }
}

export async function fetchSlots(listingId: string): Promise<AvailabilitySlot[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('availability_slots')
    .select('*')
    .eq('listing_id', listingId)
    .order('start_time', { ascending: true })

  if (error) {
    console.error('Error fetching slots:', error)
    return []
  }

  return data || []
}
