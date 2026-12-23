import { describe, it, expect, vi, afterEach } from 'vitest'
import { z } from 'zod'
import { apiError, logApiError, parseBody, zodDetails } from '@/lib/api/responses'

function jsonRequest(body: string) {
  return new Request('http://localhost/api/x', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  })
}

describe('apiError', () => {
  it('builds the error envelope with the status', async () => {
    const response = apiError('NOT_FOUND', 'Booking not found.', 404)

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Booking not found.' },
    })
  })

  it('leaves details out when none are supplied', async () => {
    const body = await apiError('INTERNAL_ERROR', 'Oops', 500).json()

    expect('details' in body.error).toBe(false)
  })

  it('includes details when supplied', async () => {
    const body = await apiError('VALIDATION_ERROR', 'Invalid', 400, { a: ['bad'] }).json()

    expect(body.error.details).toEqual({ a: ['bad'] })
  })
})

describe('zodDetails', () => {
  it('keys messages by dotted path and groups repeats', () => {
    const schema = z.object({
      name: z.string().min(3, 'too short').regex(/^a/, 'must start with a'),
      nested: z.object({ n: z.number('must be a number') }),
    })
    const result = schema.safeParse({ name: 'x', nested: { n: 'no' } })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(zodDetails(result.error)).toEqual({
        name: ['too short', 'must start with a'],
        'nested.n': ['must be a number'],
      })
    }
  })
})

describe('parseBody', () => {
  const schema = z.object({ id: z.string().uuid('id must be a UUID') })

  it('returns the parsed data', async () => {
    const id = '550e8400-e29b-41d4-a716-446655440000'
    const result = await parseBody(jsonRequest(JSON.stringify({ id })), schema)

    expect(result).toEqual({ data: { id } })
  })

  it('answers 400 VALIDATION_ERROR for malformed JSON', async () => {
    const result = await parseBody(jsonRequest('{not-json'), schema)

    expect('response' in result).toBe(true)
    if ('response' in result) {
      expect(result.response.status).toBe(400)
      expect(await result.response.json()).toEqual({
        error: { code: 'VALIDATION_ERROR', message: 'Request body must be valid JSON.' },
      })
    }
  })

  it('answers 400 with details keyed by path when the schema fails', async () => {
    const result = await parseBody(jsonRequest(JSON.stringify({ id: 'nope' })), schema)

    expect('response' in result).toBe(true)
    if ('response' in result) {
      expect(result.response.status).toBe(400)
      expect(await result.response.json()).toEqual({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request body.',
          details: { id: ['id must be a UUID'] },
        },
      })
    }
  })

  it('gives details for a discriminated union', async () => {
    const union = z.discriminatedUnion('action', [
      z.object({ action: z.literal('a') }),
      z.object({ action: z.literal('b'), n: z.number('n must be a number') }),
    ])
    const result = await parseBody(jsonRequest(JSON.stringify({ action: 'b', n: 'x' })), union)

    expect('response' in result).toBe(true)
    if ('response' in result) {
      const body = await result.response.json()
      expect(body.error.details).toEqual({ n: ['n must be a number'] })
    }
  })
})

describe('logApiError', () => {
  afterEach(() => vi.restoreAllMocks())

  it('writes one structured line to console.error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

    logApiError('booking_update_failed', { bookingId: 'b1', code: 'BKC02' })

    expect(spy).toHaveBeenCalledTimes(1)
    const entry = JSON.parse(spy.mock.calls[0][0] as string)
    expect(entry).toMatchObject({
      level: 'error',
      service: 'web',
      event: 'booking_update_failed',
      meta: { bookingId: 'b1', code: 'BKC02' },
    })
    expect(Number.isNaN(Date.parse(entry.timestamp))).toBe(false)
  })
})
