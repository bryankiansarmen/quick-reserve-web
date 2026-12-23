import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { notifyBookingCancelled } from '@/features/bookings/notifications'

const TOKEN = 'secret-internal-token'

beforeEach(() => {
  vi.stubEnv('WEBHOOK_SERVICE_URL', 'http://localhost:4000/')
  vi.stubEnv('INTERNAL_NOTIFICATION_TOKEN', TOKEN)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('notifyBookingCancelled', () => {
  it('logs the status and does not throw when the webhook service answers 401', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 401 })))

    await expect(notifyBookingCancelled('booking-1', 'buyer')).resolves.toBeUndefined()

    expect(console.error).toHaveBeenCalledTimes(1)
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls[0])
    expect(logged).toContain('"status":401')
    expect(logged).not.toContain(TOKEN)
  })

  it('does not log when the webhook service accepts the notification', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 202 })))

    await notifyBookingCancelled('booking-1', 'seller')

    expect(console.error).not.toHaveBeenCalled()
  })

  it('does not throw when the request itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))

    await expect(notifyBookingCancelled('booking-1', 'buyer')).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalledTimes(1)
  })
})
