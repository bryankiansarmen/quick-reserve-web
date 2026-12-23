import { z } from 'zod'

export const createBookingSchema = z.object({
  listing_id: z.string().uuid('listing_id must be a valid UUID'),
  slot_id: z.string().uuid('slot_id must be a valid UUID'),
})

export const updateBookingSchema = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['accept', 'decline']) }),
  z.object({
    action: z.literal('cancel'),
    /** The status the caller saw. Omitted by callers that do not check it. */
    expected_status: z.enum(['pending', 'confirmed']).optional(),
  }),
])
