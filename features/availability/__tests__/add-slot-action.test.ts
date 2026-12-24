import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { addSlotAction } from '@/features/availability/actions'

const LISTING_ID = '550e8400-e29b-41d4-a716-446655440000'

const m = vi.hoisted(() => ({
  mockInsert: vi.fn(),
  mockConflictSingle: vi.fn(),
  listing: { seller_id: 'seller-1', time_zone: 'Asia/Manila' },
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
              single: () => Promise.resolve({ data: m.listing, error: null }),
            }),
          }),
        }
      }
      const chain: Record<string, unknown> = {
        eq: () => chain,
        filter: () => chain,
        order: () => chain,
        limit: () => chain,
        single: m.mockConflictSingle,
      }
      return { insert: m.mockInsert, select: () => chain }
    },
  }),
}))

function slotForm(start = '2099-01-01T10:00', end = '2099-01-01T11:00') {
  const form = new FormData()
  form.set('listing_id', LISTING_ID)
  form.set('start_time', start)
  form.set('end_time', end)
  return form
}

beforeEach(() => {
  m.listing.time_zone = 'Asia/Manila'
  m.mockInsert.mockReset()
  m.mockConflictSingle.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('addSlotAction overlap handling', () => {
  it('maps an exclusion violation (23P01) to errors.overlap with the conflicting slot', async () => {
    const conflicting = { start_time: '2099-01-01T09:30:00Z', end_time: '2099-01-01T10:30:00Z' }
    m.mockInsert.mockResolvedValue({
      error: { code: '23P01', message: 'conflicting key value violates exclusion constraint' },
    })
    m.mockConflictSingle.mockResolvedValue({ data: conflicting, error: null })

    const result = await addSlotAction(null, slotForm())

    expect(result.errors?.overlap).toEqual([
      'This time slot overlaps with an existing availability window',
    ])
    expect(result.conflictingSlot).toEqual(conflicting)
  })

  it('reports other insert errors as general errors', async () => {
    m.mockInsert.mockResolvedValue({ error: { code: '08006', message: 'connection lost' } })

    const result = await addSlotAction(null, slotForm())

    expect(result.errors?.general).toEqual(['connection lost'])
    expect(result.errors?.overlap).toBeUndefined()
  })
})

describe('addSlotAction listing time zone', () => {
  it('saves the typed times as times at the venue', async () => {
    m.mockInsert.mockResolvedValue({ error: null })

    const result = await addSlotAction(null, slotForm('2099-12-28T10:00', '2099-12-28T11:00'))

    expect(result.success).toBe(true)
    expect(m.mockInsert).toHaveBeenCalledWith({
      listing_id: LISTING_ID,
      start_time: '2099-12-28T02:00:00.000Z',
      end_time: '2099-12-28T03:00:00.000Z',
    })
  })

  // 2099-03-08 is the second Sunday of March: New York skips 02:00 to 03:00
  it('rejects a start time skipped by a daylight-saving change', async () => {
    m.listing.time_zone = 'America/New_York'

    const result = await addSlotAction(null, slotForm('2099-03-08T02:30', '2099-03-08T04:00'))

    expect(result.errors).toEqual({
      start_time: ['This time does not exist in the listing’s time zone.'],
    })
    expect(m.mockInsert).not.toHaveBeenCalled()
  })

  it('rejects an end time skipped by a daylight-saving change', async () => {
    m.listing.time_zone = 'America/New_York'

    const result = await addSlotAction(null, slotForm('2099-03-08T01:30', '2099-03-08T02:30'))

    expect(result.errors).toEqual({
      end_time: ['This time does not exist in the listing’s time zone.'],
    })
    expect(m.mockInsert).not.toHaveBeenCalled()
  })

  it.each(['', '2099-01-01T10:00:00Z', '0202-12-28T10:00'])('rejects the malformed time "%s"', async (value) => {
    const result = await addSlotAction(null, slotForm(value, value))

    expect(result.errors).toEqual({
      start_time: ['Invalid start time format'],
      end_time: ['Invalid end time format'],
    })
    expect(m.mockInsert).not.toHaveBeenCalled()
  })
})
