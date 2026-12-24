import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createListingAction, updateListingAction } from '../actions'

const m = vi.hoisted(() => ({
  error: null as { code: string; message: string } | null,
  update: vi.fn(),
  redirect: vi.fn(),
}))

vi.mock('next/navigation', () => ({ redirect: m.redirect }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'seller-1' } }, error: null }),
    },
    from: () => ({
      insert: () => Promise.resolve({ error: m.error }),
      update: (values: unknown) => {
        m.update(values)
        return { eq: () => ({ eq: () => Promise.resolve({ error: m.error }) }) }
      },
    }),
  }),
}))

function listingForm() {
  const form = new FormData()
  form.set('listing_id', 'listing-1')
  form.set('title', 'Studio')
  form.set('category', 'photography-studio')
  form.set('price_dollars', '50.00')
  form.set('location', 'Manila')
  form.set('booking_mode', 'instant')
  form.set('time_zone', 'Asia/Manila')
  return form
}

beforeEach(() => {
  m.error = null
  m.update.mockReset()
  m.redirect.mockReset()
})

describe('listing actions and the time zone', () => {
  it('saves an edit of a listing whose zone is not one the app offers', async () => {
    const form = listingForm()
    form.set('time_zone', 'Etc/GMT-8')

    await updateListingAction(null, form)

    expect(m.update).toHaveBeenCalledWith(expect.objectContaining({ time_zone: 'Etc/GMT-8' }))
    expect(m.redirect).toHaveBeenCalledWith('/dashboard/listings')
  })

  it('reports a zone change on a listing with slots as a field error', async () => {
    m.error = { code: 'LST01', message: 'time_zone_locked' }

    const result = await updateListingAction(null, listingForm())

    expect(result).toEqual({
      errors: {
        time_zone: [
          'Delete this listing’s slots before changing its time zone. If a slot has bookings, create a new listing instead.',
        ],
      },
    })
  })

  it.each([createListingAction, updateListingAction])(
    'reports a zone the database refuses as a field error (%o)',
    async (action) => {
      m.error = { code: '22023', message: 'unknown_time_zone' }

      const result = await action(null, listingForm())

      expect(result).toEqual({ errors: { time_zone: ['Please select a valid time zone'] } })
    },
  )
})
