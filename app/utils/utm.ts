/** Campaign values as the reports group them: lower case, no accents, spaces to dashes. */
export function normaliseUtm(v: string): string {
  return v.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '-').replace(/[^a-z0-9_-]/g, '')
}

/** The page address with the `utm_*` parameters (null for an invalid or non-http address). */
export function utmLink(address: string, fields: Partial<Record<'source' | 'medium' | 'campaign' | 'content' | 'term', string>>): string | null {
  let url: URL
  try {
    url = new URL(address.trim())
  }
  catch {
    return null
  }
  if (!/^https?:$/.test(url.protocol)) return null
  for (const k of ['source', 'medium', 'campaign', 'content', 'term'] as const) {
    const v = normaliseUtm(fields[k] ?? '')
    if (v) url.searchParams.set(`utm_${k}`, v)
    else url.searchParams.delete(`utm_${k}`)
  }
  return url.toString()
}
