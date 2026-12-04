import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * No hard-coded language list in the app (back/docs/i18n/README.md): the public site reads the
 * public languages from the API, the admin the active ones, so a new language needs no code
 * change. Allowed exceptions are listed, with a reason, in `locale-lists.allow`.
 */
const root = fileURLToPath(new URL('../../', import.meta.url))
const PATTERNS = [`'fr', 'en', 'ar'`, `"fr", "en", "ar"`, 'fr|en|ar', `fr: '', en: '', ar: ''`, `{ fr: '', en: ''`]

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(vue|ts)$/.test(name)) out.push(p)
  }
  return out
}

describe('language lists', () => {
  it('none is hard-coded outside the allowlist', () => {
    const allow = readFileSync(join(root, 'locale-lists.allow'), 'utf8').split('\n')
      .filter(l => l.trim() && !l.startsWith('#'))
      .map(l => l.split('\t')[0]!.trim())
    const found: string[] = []
    for (const file of [...walk(join(root, 'app')), ...walk(join(root, 'server'))]) {
      const rel = relative(root, file)
      if (allow.some(a => rel.startsWith(a))) continue
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (PATTERNS.some(p => line.includes(p))) found.push(`${rel}:${i + 1}: ${line.trim()}`)
      })
    }
    expect(found).toEqual([])
  })
})
