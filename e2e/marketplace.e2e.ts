import { expect, test } from 'playwright/test'
import { adminClient } from '@/tests/helpers/supabase'
import {
  CARDS,
  PASSWORD,
  cardForm,
  cleanUp,
  deliverStripeEvent,
  latestBooking,
  paymentIntentFor,
  payWithCard,
  seedMarketplace,
  signIn,
  signUp,
  startBooking,
  uniqueName,
  userIdOf,
  watchCspViolations,
} from './helpers'

const DAY_MS = 24 * 60 * 60 * 1000

let userIds: string[] = []

test.afterEach(async () => {
  await cleanUp(userIds)
  userIds = []
})

test('a host lists a space, a buyer books, pays and reviews it', async ({ page, browser }) => {
  const title = uniqueName('E2E Studio')
  const location = uniqueName('E2E City')
  const blocked = watchCspViolations(page)

  // The host lists the space.
  const host = await signUp(page, 'E2E Host')
  userIds.push(await userIdOf(host.email))
  await page.getByRole('button', { name: 'Become a Space Owner' }).click()
  await expect(page.getByRole('button', { name: 'Become a Space Owner' })).toBeHidden()

  await page.goto('/dashboard/listings/new')
  await page.getByLabel('Listing title').fill(title)
  await page.getByLabel('Category').selectOption('photography-studio')
  await page.getByLabel('Price per slot').fill('45')
  await page.getByLabel('Location').fill(location)
  await page.getByLabel('Time zone').selectOption('Asia/Manila')
  await page.getByRole('radio', { name: /Instant Book/ }).check()
  await page.getByLabel('Upload listing images').setInputFiles('e2e/fixtures/space.png')
  await expect(page.locator('input[type="hidden"][name="images"]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Create listing' }).click()
  await page.waitForURL('**/dashboard/listings')

  const { data: listing } = await adminClient()
    .from('listings')
    .select('id')
    .eq('title', title)
    .single()
  const listingId: string = listing!.id
  const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(
    new Date(Date.now() + DAY_MS),
  )
  await page.goto(`/dashboard/listings/${listingId}/slots`)
  await page.getByLabel('Start time').fill(`${tomorrow}T10:00`)
  await page.getByLabel('End time').fill(`${tomorrow}T11:00`)
  await page.getByRole('button', { name: 'Add Slot' }).click()
  await expect(page.getByText('Slot added successfully!')).toBeVisible()

  // Publishing needs an image and a slot.
  await page.goto('/dashboard/listings')
  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Archive' })).toBeVisible()

  // The buyer finds, books and pays for it.
  const buyerContext = await browser.newContext()
  const buyerPage = await buyerContext.newPage()
  const buyerBlocked = watchCspViolations(buyerPage)
  const buyer = await signUp(buyerPage, 'E2E Buyer')
  userIds.push(await userIdOf(buyer.email))

  await buyerPage.goto(`/search?location=${encodeURIComponent(location)}`)
  await buyerPage.getByRole('link', { name: new RegExp(title) }).click()
  await buyerPage.waitForURL(`**/listings/${listingId}`)
  await expect(buyerPage.getByRole('radio').first()).toHaveText(/10:00.*11:00/)
  await startBooking(buyerPage, 'Book Now')
  await payWithCard(buyerPage, CARDS.succeeds)
  await buyerPage.waitForURL('**/success**')
  await deliverStripeEvent('payment_intent.succeeded', await paymentIntentFor(listingId))
  await expect(buyerPage.getByRole('heading', { name: 'Booking confirmed!' })).toBeVisible()

  // Time passes; then the buyer reviews it.
  const booking = await latestBooking(listingId)
  await adminClient().from('bookings').update({ status: 'completed' }).eq('id', booking.id)
  const comment = uniqueName('Great light')
  await buyerPage.goto('/dashboard/bookings')
  await buyerPage.getByRole('button', { name: 'Leave review' }).click()
  const dialog = buyerPage.getByRole('dialog')
  await dialog.getByRole('radio', { name: '5 stars' }).check({ force: true })
  await dialog.getByLabel('Your review').fill(comment)
  await dialog.getByRole('button', { name: 'Submit review' }).click()
  await expect(buyerPage.getByRole('button', { name: 'Leave review' })).toBeHidden()

  const { data: review } = await adminClient()
    .from('reviews')
    .select('rating, comment')
    .eq('booking_id', booking.id)
    .single()
  expect(review).toEqual({ rating: 5, comment })
  await buyerPage.goto(`/search?location=${encodeURIComponent(location)}`)
  await expect(
    buyerPage.getByRole('link', { name: /rated 5\.0 out of 5 from 1 review/ }),
  ).toBeVisible()

  expect([...blocked, ...buyerBlocked]).toEqual([])
  await buyerContext.close()
})

test.describe('paying for an instant booking', () => {
  let listingId: string

  test.beforeEach(async ({ page }) => {
    const seeded = await seedMarketplace('instant')
    userIds.push(seeded.host.id, seeded.buyer.id)
    listingId = seeded.listingId

    await signIn(page, seeded.buyer.email!, PASSWORD)
    await page.goto(`/listings/${listingId}`)
    await startBooking(page, 'Book Now')
  })

  test('a declined card shows the reason and can be retried', async ({ page }) => {
    await payWithCard(page, CARDS.declined)
    await expect(
      page.getByText('Your card was declined. Please try a different payment method.'),
    ).toBeVisible()
    // Link opens its own site, which the Content-Security-Policy does not allow.
    await expect(cardForm(page).getByText(/\bLink\b/)).toHaveCount(0)

    await payWithCard(page, CARDS.succeeds)
    await page.waitForURL('**/success**')
    await deliverStripeEvent('payment_intent.succeeded', await paymentIntentFor(listingId))
    await expect(page.getByRole('heading', { name: 'Booking confirmed!' })).toBeVisible()
  })

  test('a card that needs 3D Secure can be used', async ({ page }) => {
    const blocked = watchCspViolations(page)
    await payWithCard(page, CARDS.needs3DSecure)
    const complete = page
      .frameLocator('iframe[name^="__privateStripeFrame"][src*="three-ds"]')
      .frameLocator('iframe')
      .getByRole('button', { name: 'Complete' })
    // Stripe's test page can ignore a click made while it is still loading.
    await expect(async () => {
      await complete.click({ timeout: 5_000 })
      await page.waitForURL('**/success**', { timeout: 10_000 })
    }).toPass({ timeout: 60_000 })
    await deliverStripeEvent('payment_intent.succeeded', await paymentIntentFor(listingId))
    await expect(page.getByRole('heading', { name: 'Booking confirmed!' })).toBeVisible()
    expect(blocked).toEqual([])
  })
})
