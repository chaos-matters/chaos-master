// Who is asked before analytics starts: the stored answer, then the clock,
// then the country, and an ask whenever one of them is in doubt.
import { describe, expect, it } from 'vitest'
import { countryFromTrace, decide } from './decision'
import type { AnalyticsFacts, AnalyticsStart } from './decision'

const IN = 'Europe/Berlin'
const OUT = 'America/New_York'

describe('decide', () => {
  const table: [string, AnalyticsFacts, AnalyticsStart][] = [
    ['a stored yes counts', { answer: 'yes', timeZone: IN }, 'count'],
    ['a stored yes counts outside', { answer: 'yes', timeZone: OUT }, 'count'],
    ['a stored no declines', { answer: 'no', timeZone: IN }, 'decline'],
    [
      'a stored no declines outside too',
      { answer: 'no', timeZone: OUT, country: 'US' },
      'decline',
    ],
    [
      'a clock inside asks without a look-up',
      { answer: null, timeZone: IN },
      'ask',
    ],
    [
      'a clock with no place asks without a look-up',
      { answer: null, timeZone: 'UTC' },
      'ask',
    ],
    [
      'an unknown clock asks without a look-up',
      { answer: null, timeZone: '' },
      'ask',
    ],
    [
      'a clock inside and a country outside ask',
      { answer: null, timeZone: IN, country: 'US' },
      'ask',
    ],
    [
      'a clock outside looks the country up',
      { answer: null, timeZone: OUT },
      'look-up',
    ],
    [
      'a clock and a country outside count',
      { answer: null, timeZone: OUT, country: 'US' },
      'count',
    ],
    [
      'a code in lower case is read',
      { answer: null, timeZone: 'Asia/Tokyo', country: 'jp' },
      'count',
    ],
    [
      'a clock outside and a country inside ask',
      { answer: null, timeZone: OUT, country: 'DE' },
      'ask',
    ],
    [
      'a failed look-up asks',
      { answer: null, timeZone: OUT, country: null },
      'ask',
    ],
    [
      'an unknown country asks',
      { answer: null, timeZone: OUT, country: 'XX' },
      'ask',
    ],
    ['Tor asks', { answer: null, timeZone: OUT, country: 'T1' }, 'ask'],
    [
      'an empty country asks',
      { answer: null, timeZone: OUT, country: '' },
      'ask',
    ],
  ]

  it.each(table)('%s', (_name, facts, expected) => {
    expect(decide(facts)).toBe(expected)
  })
})

describe('countryFromTrace', () => {
  // The shape Cloudflare answers /cdn-cgi/trace with, with made-up values.
  const trace = [
    'fl=000f00',
    'h=example.test',
    'ip=203.0.113.7',
    'ts=1767000000.000',
    'visit_scheme=https',
    'colo=XYZ',
    'http=http/2',
    'loc=HR',
    'tls=TLSv1.3',
    'warp=off',
    '',
  ].join('\n')

  it('reads the loc line', () => {
    expect(countryFromTrace(trace)).toBe('HR')
  })

  it('reads it with Windows line ends and in lower case', () => {
    expect(countryFromTrace('ip=203.0.113.7\r\nloc=us\r\n')).toBe('US')
  })

  it('gives null when there is no loc line or it is empty', () => {
    expect(countryFromTrace('ip=203.0.113.7\n')).toBeNull()
    expect(countryFromTrace('loc=\n')).toBeNull()
    expect(countryFromTrace('')).toBeNull()
  })

  it('gives null for a page that is not a trace', () => {
    expect(
      countryFromTrace('<!doctype html><html><body>loc=DE</body></html>'),
    ).toBeNull()
  })
})
