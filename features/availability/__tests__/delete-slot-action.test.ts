import { describe, it, expect, vi, beforeEach } from 'vitest'
import { deleteSlotAction } from '@/features/availability/actions'

const m = vi.hoisted(() => ({
  mockDelete: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'seller-1' } }, error: null }),
    },
    from: (table: string) => {
      if (table === 'listings') {
        return {
          select: () => ({
            eq: () => ({
              single: () => Promise.resolve({ data: { seller_id: 'seller-1' }, error: null }),
            }),
          }),
        }
      }
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              single: () => Promise.resolve({ data: { is_booked: false }, error: null }),
            }),
          }),
        }),
        delete: () => ({ eq: () => ({ eq: m.mockDelete }) }),
      }
    },
  }),
}))

beforeEach(() => {
  m.mockDelete.mockReset()
})

describe('deleteSlotAction', () => {
  it('explains a foreign key violation (23503) as a slot with bookings', async () => {
    m.mockDelete.mockResolvedValue({
      error: { code: '23503', message: 'violates foreign key constraint' },
    })

    const result = await deleteSlotAction('listing-1', 'slot-1')

    expect(result.errors?.general).toEqual(['Cannot delete this slot because it has bookings.'])
  })

  it('reports other delete errors as they are', async () => {
    m.mockDelete.mockResolvedValue({ error: { code: '08006', message: 'connection lost' } })

    const result = await deleteSlotAction('listing-1', 'slot-1')

    expect(result.errors?.general).toEqual(['connection lost'])
  })

  it('succeeds when the slot is deleted', async () => {
    m.mockDelete.mockResolvedValue({ error: null })

    expect(await deleteSlotAction('listing-1', 'slot-1')).toEqual({ success: true })
  })
})
