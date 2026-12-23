import { describe, it, expect } from 'vitest'
import { createBookingSchema, updateBookingSchema } from '../validation'

const VALID_UUID_A = '550e8400-e29b-41d4-a716-446655440000'
const VALID_UUID_B = '550e8400-e29b-41d4-a716-446655440001'

describe('createBookingSchema', () => {
  it('accepts valid listing_id and slot_id UUIDs', () => {
    const result = createBookingSchema.safeParse({
      listing_id: VALID_UUID_A,
      slot_id: VALID_UUID_B,
    })
    expect(result.success).toBe(true)
  })

  it('rejects missing listing_id', () => {
    const result = createBookingSchema.safeParse({
      slot_id: VALID_UUID_B,
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'))
      expect(paths).toContain('listing_id')
    }
  })

  it('rejects missing slot_id', () => {
    const result = createBookingSchema.safeParse({
      listing_id: VALID_UUID_A,
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'))
      expect(paths).toContain('slot_id')
    }
  })

  it('rejects invalid listing_id format', () => {
    const result = createBookingSchema.safeParse({
      listing_id: 'not-a-uuid',
      slot_id: VALID_UUID_B,
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      const messages = result.error.issues.map((i) => i.message)
      expect(messages.some((m) => m.toLowerCase().includes('uuid'))).toBe(true)
    }
  })

  it('rejects invalid slot_id format', () => {
    const result = createBookingSchema.safeParse({
      listing_id: VALID_UUID_A,
      slot_id: 'not-a-uuid',
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      const messages = result.error.issues.map((i) => i.message)
      expect(messages.some((m) => m.toLowerCase().includes('uuid'))).toBe(true)
    }
  })

  it('rejects empty object', () => {
    const result = createBookingSchema.safeParse({})
    expect(result.success).toBe(false)
  })

  it('rejects null body', () => {
    const result = createBookingSchema.safeParse(null)
    expect(result.success).toBe(false)
  })

  it('strips extra fields by default', () => {
    const result = createBookingSchema.safeParse({
      listing_id: VALID_UUID_A,
      slot_id: VALID_UUID_B,
      extra_field: 'should be ignored',
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).not.toHaveProperty('extra_field')
    }
  })

  it('rejects numeric UUIDs', () => {
    const result = createBookingSchema.safeParse({
      listing_id: 12345,
      slot_id: VALID_UUID_B,
    })
    expect(result.success).toBe(false)
  })
})

describe('updateBookingSchema', () => {
  it('accepts a valid accept action', () => {
    const result = updateBookingSchema.safeParse({ action: 'accept' })
    expect(result.success).toBe(true)
    if (result.success) expect(result.data.action).toBe('accept')
  })

  it('accepts a valid decline action', () => {
    const result = updateBookingSchema.safeParse({ action: 'decline' })
    expect(result.success).toBe(true)
  })

  it('accepts a valid cancel action', () => {
    const result = updateBookingSchema.safeParse({ action: 'cancel' })
    expect(result.success).toBe(true)
  })

  it.each(['pending', 'confirmed'])('accepts cancel with expected_status %s', (expected_status) => {
    const result = updateBookingSchema.safeParse({ action: 'cancel', expected_status })
    expect(result.success).toBe(true)
    if (result.success) expect(result.data).toEqual({ action: 'cancel', expected_status })
  })

  it.each(['cancelled', 'completed', '', null])(
    'rejects cancel with expected_status %s',
    (expected_status) => {
      const result = updateBookingSchema.safeParse({ action: 'cancel', expected_status })
      expect(result.success).toBe(false)
    },
  )

  it('rejects an unknown action', () => {
    const result = updateBookingSchema.safeParse({ action: 'approve' })
    expect(result.success).toBe(false)
  })

  it('rejects a missing action', () => {
    const result = updateBookingSchema.safeParse({})
    expect(result.success).toBe(false)
  })

  it('rejects a non-string action', () => {
    const result = updateBookingSchema.safeParse({ action: 42 })
    expect(result.success).toBe(false)
  })

  it('strips extra fields by default', () => {
    const result = updateBookingSchema.safeParse({ action: 'accept', extra: 'ignored' })
    expect(result.success).toBe(true)
    if (result.success) expect(result.data).not.toHaveProperty('extra')
  })
})
