import { NextResponse } from 'next/server'
import type { ZodError, ZodType } from 'zod'

/** Server only. Client components import code types from the feature `types.ts` files. */
export type ApiErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'INVALID_ACTION'
  | 'HOLD_EXPIRED'
  | 'STATUS_CHANGED'
  | 'PAYMENT_FAILED'
  | 'SLOT_UNAVAILABLE'
  | 'BOOKING_NOT_COMPLETED'
  | 'REVIEW_ALREADY_EXISTS'
  | 'RATE_LIMIT_EXCEEDED'
  | 'INTERNAL_ERROR'

export function apiError(
  code: ApiErrorCode,
  message: string,
  status: number,
  details?: Record<string, string[]>,
): NextResponse {
  return NextResponse.json(
    { error: { code, message, ...(details ? { details } : {}) } },
    { status },
  )
}

/** Field messages keyed by dotted path, e.g. `{ 'slot.id': ['Required'] }`. */
export function zodDetails(error: ZodError): Record<string, string[]> {
  const details: Record<string, string[]> = {}
  for (const issue of error.issues) {
    const path = issue.path.join('.')
    ;(details[path] ??= []).push(issue.message)
  }
  return details
}

/** Reads and validates a JSON body, or returns the 400 to send back. */
export async function parseBody<T>(
  request: Request,
  schema: ZodType<T>,
): Promise<{ data: T } | { response: NextResponse }> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return {
      response: apiError('VALIDATION_ERROR', 'Request body must be valid JSON.', 400),
    }
  }

  const result = schema.safeParse(body)
  if (!result.success) {
    return {
      response: apiError(
        'VALIDATION_ERROR',
        'Invalid request body.',
        400,
        zodDetails(result.error),
      ),
    }
  }
  return { data: result.data }
}

/** One JSON line per failure. Callers must not pass personal data, bodies or tokens. */
export function logApiError(event: string, meta: Record<string, unknown>): void {
  console.error(
    JSON.stringify({
      level: 'error',
      timestamp: new Date().toISOString(),
      service: 'web',
      event,
      meta,
    }),
  )
}
