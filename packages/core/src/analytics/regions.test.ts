// The countries and the clocks where both sites ask before analytics starts.
import { describe, expect, it } from 'vitest'
import { ASKED_COUNTRIES, clockAsks, countryAsks } from './regions'

const EU = [
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'HU',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
]

describe('countryAsks', () => {
  it('asks in every EU country, the rest of the EEA, the UK and Switzerland', () => {
    for (const code of [...EU, 'IS', 'LI', 'NO', 'GB', 'CH']) {
      expect(countryAsks(code), code).toBe(true)
    }
  })

  it('asks in the EU territories with codes of their own, and Svalbard', () => {
    for (const code of ['AX', 'GF', 'GP', 'MF', 'MQ', 'RE', 'YT', 'SJ']) {
      expect(countryAsks(code), code).toBe(true)
    }
  })

  it('lists 40 countries, each once', () => {
    expect(ASKED_COUNTRIES).toHaveLength(40)
    expect(new Set(ASKED_COUNTRIES).size).toBe(40)
  })

  it('does not ask elsewhere', () => {
    for (const code of [
      'US',
      'CA',
      'BR',
      'JP',
      'AU',
      'IN',
      'RU',
      'TR',
      'UA',
      'RS',
    ]) {
      expect(countryAsks(code), code).toBe(false)
    }
  })

  it('asks when the country is unknown, Tor or missing', () => {
    expect(countryAsks('XX')).toBe(true)
    expect(countryAsks('T1')).toBe(true)
    expect(countryAsks('')).toBe(true)
    expect(countryAsks('  ')).toBe(true)
    expect(countryAsks(null)).toBe(true)
    expect(countryAsks(undefined)).toBe(true)
  })

  it('reads a code in any case and with spaces around it', () => {
    expect(countryAsks('de')).toBe(true)
    expect(countryAsks(' HR ')).toBe(true)
    expect(countryAsks('us')).toBe(false)
  })
})

describe('clockAsks', () => {
  it('asks for a European clock in the regions', () => {
    for (const zone of [
      'Europe/Berlin',
      'Europe/Zagreb',
      'Europe/Paris',
      'Europe/London',
      'Europe/Zurich',
      'Europe/Oslo',
      'Europe/Vaduz',
    ]) {
      expect(clockAsks(zone), zone).toBe(true)
    }
  })

  it('asks for the regions’ clocks outside Europe/*', () => {
    for (const zone of [
      'Atlantic/Reykjavik',
      'Asia/Nicosia',
      'Asia/Famagusta',
      'Atlantic/Canary',
      'Africa/Ceuta',
      'Atlantic/Madeira',
      'Atlantic/Azores',
      'America/Cayenne',
      'America/Guadeloupe',
      'America/Marigot',
      'America/Martinique',
      'Indian/Reunion',
      'Indian/Mayotte',
      'Arctic/Longyearbyen',
      'Atlantic/Jan_Mayen',
    ]) {
      expect(clockAsks(zone), zone).toBe(true)
    }
  })

  it('asks for a clock that names no place', () => {
    for (const zone of ['', 'UTC', 'Etc/UTC', 'GMT', 'Etc/GMT', 'Etc/Zulu']) {
      expect(clockAsks(zone), zone).toBe(true)
    }
  })

  it('does not ask for a European clock outside the regions', () => {
    for (const zone of [
      'Europe/Moscow',
      'Europe/Istanbul',
      'Europe/Minsk',
      'Europe/Kaliningrad',
      'Europe/Samara',
    ]) {
      expect(clockAsks(zone), zone).toBe(false)
    }
  })

  it('leaves an offset with no place to the country', () => {
    for (const zone of ['Etc/GMT-1', 'Etc/GMT+5', 'Etc/GMT-14']) {
      expect(clockAsks(zone), zone).toBe(false)
    }
  })

  it('does not ask for a clock elsewhere', () => {
    for (const zone of [
      'America/New_York',
      'America/Los_Angeles',
      'Asia/Tokyo',
      'Australia/Sydney',
      'Africa/Lagos',
    ]) {
      expect(clockAsks(zone), zone).toBe(false)
    }
  })
})
