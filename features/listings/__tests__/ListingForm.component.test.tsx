import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'

const m = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }))

vi.mock('../actions', () => ({ createListingAction: m.create, updateListingAction: m.update }))
vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn() }))

import { ListingForm } from '../components/ListingForm'

const ZONES = ['America/New_York', 'Asia/Kolkata', 'Asia/Manila', 'Asia/Tokyo']

const zoneSelect = () => screen.getByRole('combobox', { name: /time zone/i }) as HTMLSelectElement

/** The zone jsdom reports as the browser's own. */
const browserIn = (timeZone: string) => vi.stubEnv('TZ', timeZone)

afterEach(() => {
  vi.unstubAllEnvs()
  m.create.mockReset()
  m.update.mockReset()
})

describe('ListingForm time zone, create mode', () => {
  it.each([
    ['Asia/Tokyo', 'Asia/Tokyo'],
    ['Europe/Paris', 'Asia/Manila'],
    // Browsers and servers can name the same zone differently
    ['Asia/Calcutta', 'Asia/Kolkata'],
  ])('with the browser in %s selects %s', (browser, selected) => {
    browserIn(browser)

    render(<ListingForm timeZones={ZONES} />)

    expect(zoneSelect()).toHaveValue(selected)
  })

  it('renders the default zone on the server', () => {
    browserIn('Asia/Tokyo')
    const container = document.createElement('div')

    container.innerHTML = renderToString(<ListingForm timeZones={ZONES} />)

    expect(container.querySelector('select[name="time_zone"]')).toHaveValue('Asia/Manila')
  })

  it('keeps a zone chosen before the page hydrated', async () => {
    browserIn('Asia/Tokyo')
    const onRecoverableError = vi.fn()
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(<ListingForm timeZones={ZONES} />)
    const select = container.querySelector<HTMLSelectElement>('select[name="time_zone"]')!
    select.value = 'America/New_York'

    const root = await act(async () =>
      hydrateRoot(container, <ListingForm timeZones={ZONES} />, { onRecoverableError }),
    )

    expect(select).toHaveValue('America/New_York')
    expect(onRecoverableError).not.toHaveBeenCalled()
    act(() => root.unmount())
    container.remove()
  })

  it.each([
    ['the prefilled zone', undefined, 'Asia/Tokyo'],
    ['a chosen zone', 'America/New_York', 'America/New_York'],
  ])('keeps %s and shows the error when saving fails', async (_name, choice, expected) => {
    browserIn('Asia/Tokyo')
    m.create.mockResolvedValue({ errors: { time_zone: ['Please select a valid time zone'] } })
    render(<ListingForm timeZones={ZONES} />)
    if (choice) await userEvent.selectOptions(zoneSelect(), choice)

    await userEvent.click(screen.getByRole('button', { name: 'Create listing' }))

    expect(await screen.findByText('Please select a valid time zone')).toBeInTheDocument()
    expect(zoneSelect()).toHaveValue(expected)
    expect(zoneSelect()).toHaveAttribute('aria-invalid', 'true')
    expect((m.create.mock.calls[0][1] as FormData).get('time_zone')).toBe(expected)
  })
})

describe('ListingForm time zone, edit mode', () => {
  it('keeps the stored zone whatever the browser says', () => {
    browserIn('Asia/Tokyo')

    render(<ListingForm listingId="l1" initialData={{ time_zone: 'Asia/Manila' }} timeZones={ZONES} />)

    expect(zoneSelect()).toHaveValue('Asia/Manila')
  })

  it('offers and submits a stored zone that is not in the list', async () => {
    m.update.mockResolvedValue({})
    render(<ListingForm listingId="l1" initialData={{ time_zone: 'Asia/Calcutta' }} timeZones={ZONES} />)

    expect(zoneSelect()).toHaveValue('Asia/Calcutta')
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect((m.update.mock.calls[0][1] as FormData).get('time_zone')).toBe('Asia/Calcutta')
  })

  it('shows a locked zone as text, says why, and still submits it', async () => {
    m.update.mockResolvedValue({})
    render(
      <ListingForm
        listingId="l1"
        initialData={{ time_zone: 'Asia/Manila' }}
        timeZones={ZONES}
        timeZoneLocked
      />,
    )
    const field = screen.getByRole('textbox', { name: /time zone/i })

    expect(screen.queryByRole('combobox', { name: /time zone/i })).not.toBeInTheDocument()
    expect(field).toHaveValue('Asia/Manila')
    expect(field).toHaveAttribute('readonly')
    expect(field).toHaveAccessibleDescription(
      'The time zone cannot change while this listing has slots. If a slot has bookings, create a new listing instead.',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect((m.update.mock.calls[0][1] as FormData).get('time_zone')).toBe('Asia/Manila')
  })
})
