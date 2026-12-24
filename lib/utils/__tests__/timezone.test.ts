import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TIME_ZONE,
  findTimeZone,
  formatZoneLabel,
  isSupportedTimeZone,
  listTimeZones,
  localTimeToUtc,
  toLocalDate,
  toLocalDateTime,
} from '../timezone'

describe('listTimeZones', () => {
  it('lists the default zone and UTC once each, sorted', () => {
    const zones = listTimeZones()
    expect(zones).toContain(DEFAULT_TIME_ZONE)
    expect(zones).toContain('UTC')
    expect(new Set(zones).size).toBe(zones.length)
    expect(zones).toEqual([...zones].sort())
  })
})

describe('isSupportedTimeZone', () => {
  it.each(['Asia/Manila', 'UTC', 'Etc/GMT-8'])('accepts the named zone %s', (zone) => {
    expect(isSupportedTimeZone(zone)).toBe(true)
  })

  it.each(['+08:00', '-05:00', '+0800', 'Not/AZone', ''])('rejects "%s"', (value) => {
    expect(isSupportedTimeZone(value)).toBe(false)
  })
})

describe('findTimeZone', () => {
  it('returns a listed name as it is', () => {
    expect(findTimeZone('Asia/Manila', ['Asia/Manila'])).toBe('Asia/Manila')
  })

  it('returns the listed name of the same zone for an alias', () => {
    expect(findTimeZone('Asia/Calcutta', ['Asia/Kolkata'])).toBe('Asia/Kolkata')
    expect(findTimeZone('Asia/Kolkata', ['Asia/Calcutta'])).toBe('Asia/Calcutta')
  })

  it('finds nothing for offsets, unknown names and unlisted zones', () => {
    expect(findTimeZone('+08:00', listTimeZones())).toBeUndefined()
    expect(findTimeZone('Not/AZone', listTimeZones())).toBeUndefined()
    expect(findTimeZone('Asia/Tokyo', ['Asia/Manila'])).toBeUndefined()
  })
})

describe('localTimeToUtc', () => {
  it('reads the time in the given zone', () => {
    expect(localTimeToUtc('2026-12-28T10:00', 'Asia/Manila')).toBe('2026-12-28T02:00:00.000Z')
    expect(localTimeToUtc('2026-12-28T10:00', 'America/New_York')).toBe('2026-12-28T15:00:00.000Z')
  })

  it('rejects a time skipped by a daylight-saving change', () => {
    expect(localTimeToUtc('2027-03-14T02:30', 'America/New_York')).toBeNull()
  })

  it('takes the first of a time that occurs twice', () => {
    expect(localTimeToUtc('2027-11-07T01:30', 'America/New_York')).toBe('2027-11-07T05:30:00.000Z')
  })

  it('rejects impossible or badly formed input', () => {
    expect(localTimeToUtc('2027-02-31T10:00', 'Asia/Manila')).toBeNull()
    expect(localTimeToUtc('2027-13-01T10:00', 'Asia/Manila')).toBeNull()
    expect(localTimeToUtc('2026-12-28T10:00:00Z', 'Asia/Manila')).toBeNull()
    expect(localTimeToUtc('', 'Asia/Manila')).toBeNull()
  })

  it('returns null instead of throwing for a mistyped early year', () => {
    expect(localTimeToUtc('0202-12-28T10:00', 'Asia/Manila')).toBeNull()
    expect(localTimeToUtc('0000-01-01T10:00', 'Asia/Manila')).toBeNull()
    expect(() => localTimeToUtc('1000-01-01T10:00', 'Asia/Manila')).not.toThrow()
  })
})

describe('formatting an instant in a zone', () => {
  it('gives the local date and time', () => {
    expect(toLocalDateTime('2026-12-28T02:00:00Z', 'Asia/Manila')).toBe('2026-12-28T10:00')
    expect(toLocalDateTime(new Date('2026-12-27T16:00:00Z'), 'Asia/Manila')).toBe('2026-12-28T00:00')
  })

  it('gives the local date when it differs from the UTC date', () => {
    expect(toLocalDate('2026-12-27T23:00:00Z', 'Asia/Manila')).toBe('2026-12-28')
  })

  it('labels the zone by its offset at that instant', () => {
    expect(formatZoneLabel('Asia/Manila', '2026-12-28T02:00:00Z')).toBe('GMT+8')
    expect(formatZoneLabel('America/New_York', '2026-12-28T15:00:00Z')).toBe('GMT-5')
    expect(formatZoneLabel('America/New_York', new Date('2027-07-01T15:00:00Z'))).toBe('GMT-4')
  })
})
