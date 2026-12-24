import { expect, test, type Page } from 'playwright/test'
import {
  CARDS,
  PASSWORD,
  cleanUp,
  deliverStripeEvent,
  expectStripeStatus,
  latestBooking,
  paymentIntentFor,
  payWithCard,
  seedMarketplace,
  signIn,
  startBooking,
} from './helpers'

let userIds: string[] = []
let listingId: string
let hostPage: Page

/** A buyer has sent a request with a card hold, and the host is looking at it. */
test.beforeEach(async ({ page, browser }) => {
  const seeded = await seedMarketplace('request')
  userIds = [seeded.host.id, seeded.buyer.id]
  listingId = seeded.listingId

  await signIn(page, seeded.buyer.email!, PASSWORD)
  await page.goto(`/listings/${listingId}`)
  await startBooking(page, 'Request to Book')
  await payWithCard(page, CARDS.succeeds)
  await expect(page.getByRole('heading', { name: 'Request sent' })).toBeVisible()
  await deliverStripeEvent(
    'payment_intent.amount_capturable_updated',
    await paymentIntentFor(listingId),
  )

  hostPage = await (await browser.newContext()).newPage()
  await signIn(hostPage, seeded.host.email!, PASSWORD)
  await hostPage.goto('/dashboard/seller-bookings')
})

test.afterEach(async () => {
  await hostPage?.context().close()
  await cleanUp(userIds)
  userIds = []
})

test('a host accepts a request and the buyer is charged', async () => {
  const paymentIntentId = await paymentIntentFor(listingId)
  await hostPage.getByRole('button', { name: 'Accept' }).click()

  await deliverStripeEvent('payment_intent.succeeded', paymentIntentId)
  await expect.poll(async () => (await latestBooking(listingId)).status).toBe('confirmed')
})

test('a host declines a request and the hold is released', async () => {
  const paymentIntentId = await paymentIntentFor(listingId)
  await hostPage.getByRole('button', { name: 'Decline' }).click()

  await expectStripeStatus(paymentIntentId, 'canceled')
  expect(await latestBooking(listingId)).toMatchObject({
    status: 'cancelled',
    cancel_reason: 'declined',
  })
})
