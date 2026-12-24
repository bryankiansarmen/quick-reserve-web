import { randomUUID } from 'node:crypto'
import { expect, type Page } from 'playwright/test'
import Stripe from 'stripe'
import { adminClient, anonClient, createListing, createSlot, signUpUser } from '@/tests/helpers/supabase'

export const PASSWORD = 'Password123!'

export const CARDS = {
  succeeds: '4242424242424242',
  declined: '4000000000000002',
  needs3DSecure: '4000002500003155',
}

const WEBHOOK_URL = 'http://127.0.0.1:4100/webhooks/stripe'
const WEBHOOK_SECRET = 'whsec_e2e'

const DAY_MS = 24 * 60 * 60 * 1000

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

export function uniqueName(label: string): string {
  return `${label} ${randomUUID().slice(0, 8)}`
}

export async function signUp(page: Page, name: string): Promise<{ email: string }> {
  const email = `e2e-${randomUUID()}@example.com`
  await page.goto('/signup')
  await page.getByLabel('Full name').fill(name)
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Confirm Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create Account' }).click()
  await page.waitForURL('**/dashboard')
  return { email }
}

export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL('**/dashboard')
}

/** A host with a published listing and one slot in three days, plus a buyer. */
export async function seedMarketplace(bookingMode: 'instant' | 'request') {
  const { client, user: host } = await signUpUser('e2e-host')
  const { user: buyer } = await signUpUser('e2e-buyer')
  const { error } = await client
    .from('profiles')
    .update({ roles: ['buyer', 'seller'] })
    .eq('id', host.id)
  if (error) throw new Error(`seedMarketplace failed: ${error.message}`)

  const listing = await createListing(client, host.id, {
    title: uniqueName('E2E Room'),
    booking_mode: bookingMode,
  })
  await createSlot(client, listing.id, new Date(Date.now() + 3 * DAY_MS))
  return { host, buyer, listingId: listing.id }
}

/** From the listing page to the card form. */
export async function startBooking(page: Page, button: 'Book Now' | 'Request to Book') {
  await page.getByRole('radio').first().click()
  await page.getByRole('button', { name: button }).first().click()
  await page.waitForURL(/\/checkout\/[0-9a-f-]+$/)
}

/** Stripe's card form, which is a frame from its own site. */
export function cardForm(page: Page) {
  return page.frameLocator('iframe[title="Secure payment input frame"]').first()
}

/** Fill in Stripe's card form and submit it. */
export async function payWithCard(page: Page, cardNumber: string): Promise<void> {
  const form = cardForm(page)
  await form.locator('[name="number"]').fill(cardNumber)
  await form.locator('[name="expiry"]').fill('12 / 34')
  await form.locator('[name="cvc"]').fill('123')
  const postalCode = form.locator('[name="postalCode"]')
  if (await postalCode.isVisible()) await postalCode.fill('12345')
  // Stripe's form still grows here and moves the button, so a click can miss it.
  await page.getByRole('button', { name: /^(Pay|Request to book) / }).press('Enter')
}

export async function latestBooking(listingId: string) {
  const { data, error } = await adminClient()
    .from('bookings')
    .select('id, status, cancel_reason, stripe_payment_intent_id')
    .eq('listing_id', listingId)
    .order('created_at', { ascending: false })
    .limit(1)
    .single()
  if (error) throw new Error(`latestBooking failed: ${error.message}`)
  return data
}

export async function paymentIntentFor(listingId: string): Promise<string> {
  return (await latestBooking(listingId)).stripe_payment_intent_id
}

export async function expectStripeStatus(
  paymentIntentId: string,
  status: Stripe.PaymentIntent.Status,
): Promise<void> {
  await expect
    .poll(async () => (await stripe.paymentIntents.retrieve(paymentIntentId)).status, {
      timeout: 30_000,
    })
    .toBe(status)
}

/**
 * Send the webhook service the event Stripe would send. Stripe cannot reach a
 * local service, so this waits for the real payment to reach the matching
 * state, then signs and posts an event that contains it.
 */
export async function deliverStripeEvent(
  type: 'payment_intent.succeeded' | 'payment_intent.amount_capturable_updated',
  paymentIntentId: string,
): Promise<void> {
  await expectStripeStatus(
    paymentIntentId,
    type === 'payment_intent.succeeded' ? 'succeeded' : 'requires_capture',
  )

  const payload = JSON.stringify({
    id: `evt_e2e_${randomUUID()}`,
    object: 'event',
    type,
    data: { object: await stripe.paymentIntents.retrieve(paymentIntentId) },
  })
  const response = await fetch(WEBHOOK_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'stripe-signature': stripe.webhooks.generateTestHeaderString({
        payload,
        secret: WEBHOOK_SECRET,
      }),
    },
    body: payload,
  })
  expect(response.status, await response.text()).toBe(200)
}

/**
 * Collects what the app's Content-Security-Policy blocked. Expect it to stay
 * empty. Stripe's frames have policies of their own, which do not count.
 */
export function watchCspViolations(page: Page): string[] {
  const violations: string[] = []
  page.on('console', (message) => {
    const fromStripe = /^https:\/\/[^/]*\.stripe\.com\//.test(message.location().url)
    if (message.text().includes('Content Security Policy') && !fromStripe) {
      violations.push(message.text())
    }
  })
  return violations
}

export async function userIdOf(email: string): Promise<string> {
  const { data, error } = await anonClient().auth.signInWithPassword({ email, password: PASSWORD })
  if (error) throw new Error(`userIdOf failed: ${error.message}`)
  return data.user.id
}

/** Delete these users and everything they created. */
export async function cleanUp(userIds: string[]): Promise<void> {
  const admin = adminClient()
  const images = admin.storage.from('listing-images')
  // Reviews and bookings do not cascade, so they go first.
  await admin.from('reviews').delete().in('reviewer_id', userIds)
  await admin.from('bookings').delete().in('buyer_id', userIds)
  for (const id of userIds) {
    const { data: files } = await images.list(id)
    if (files?.length) await images.remove(files.map((file) => `${id}/${file.name}`))
    const { error } = await admin.auth.admin.deleteUser(id)
    if (error) throw new Error(`cleanUp failed: ${error.message}`)
  }
}
