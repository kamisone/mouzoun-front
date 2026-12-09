import { describe, expect, it } from 'vitest'
import { delta, heatLevel, labelIndices, linePath, niceMax, share, ticks } from '../../app/utils/chart'
import { normaliseUtm, utmLink } from '../../app/utils/utm'
import { analyticsParams } from '../../app/utils/analytics-admin-api'
import { adsAccount, allowedTags, consentStates, googleChoices } from '../../app/utils/google-tags'

describe('chart helpers', () => {
  it('rounds the axis and spreads the ticks', () => {
    expect(niceMax(0)).toBe(1)
    expect(niceMax(7)).toBe(10)
    expect(niceMax(180)).toBe(200)
    expect(niceMax(2300)).toBe(2500)
    expect(ticks(200)).toEqual([0, 50, 100, 150, 200])
  })
  it('keeps the first and last label', () => {
    expect(labelIndices(3)).toEqual([0, 1, 2])
    const i = labelIndices(31, 6)
    expect(i[0]).toBe(0)
    expect(i.at(-1)).toBe(30)
    expect(i).toHaveLength(6)
  })
  it('draws paths and safe bar shares (masked cells count as empty)', () => {
    expect(linePath([[0, 10], [5, 2.25]])).toBe('M0.0 10.0 L5.0 2.3')
    expect(share(50, 200)).toBe(0.25)
    expect(share('<5', 200)).toBe(0)
    expect(share(300, 200)).toBe(1)
    expect(heatLevel(0, 10)).toBe(0)
    expect(heatLevel(1, 10)).toBe(1)
    expect(heatLevel(10, 10)).toBe(4)
    expect(delta(120, 100)).toBeCloseTo(0.2)
    expect(delta(5, 0)).toBeNull()
  })
})

describe('campaign links', () => {
  it('normalises values so reports group them', () => {
    expect(normaliseUtm(' Printemps Été 2027 ')).toBe('printemps-ete-2027')
    expect(normaliseUtm('Insta<script>')).toBe('instascript')
  })
  it('builds the link with the utm parameters, keeping the page query', () => {
    expect(utmLink('https://mouzoun.ma/fr/stays?x=1', { source: 'Instagram', medium: 'social', campaign: 'Nuits étoilées' }))
      .toBe('https://mouzoun.ma/fr/stays?x=1&utm_source=instagram&utm_medium=social&utm_campaign=nuits-etoilees')
    expect(utmLink('javascript:alert(1)', { source: 'a' })).toBeNull()
    expect(utmLink('not a url', { source: 'a' })).toBeNull()
  })
})

describe('report parameters', () => {
  it('drops empty values and the default level', () => {
    expect(analyticsParams({ from: '2026-12-01', to: '', level: 'all', step: 2, channel: undefined })).toEqual({ from: '2026-12-01', step: 2 })
    expect(analyticsParams({ level: 'B' })).toEqual({ level: 'B' })
  })
})

describe('Google tags and consent', () => {
  const tags = { ga4: 'G-ABC123', ads: 'AW-123456789/AbCd' }
  it('allows GA4 with analytics consent and Ads with marketing consent only', () => {
    expect(allowedTags(tags, null)).toEqual({ ga4: false, ads: false })
    expect(allowedTags(tags, { analytics: true, marketing: false })).toEqual({ ga4: true, ads: false })
    expect(allowedTags(tags, { analytics: false, marketing: true })).toEqual({ ga4: false, ads: true })
    expect(allowedTags({ ga4: null, ads: null }, { analytics: true, marketing: true })).toEqual({ ga4: false, ads: false })
  })
  it('maps the choices to Consent Mode v2 states', () => {
    expect(consentStates({ analytics: true, marketing: false })).toEqual({
      analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
    })
    expect(consentStates({ analytics: false, marketing: true }).ad_personalization).toBe('granted')
  })
  it('treats Global Privacy Control as a refusal', () => {
    expect(googleChoices({ analytics: true, marketing: true }, true)).toEqual({ analytics: false, marketing: false })
    expect(googleChoices(null, false)).toBeNull()
    expect(adsAccount(tags.ads)).toBe('AW-123456789')
  })
})
