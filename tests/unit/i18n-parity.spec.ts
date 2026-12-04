import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { checkParity, type Messages, placeholders, pluralForms } from '../../server/utils/i18n-parity'
import { ADMIN_UI_LOCALES } from '../../app/utils/admin-locale'

const dir = fileURLToPath(new URL('../../i18n/locales/', import.meta.url))
const read = (file: string) => JSON.parse(readFileSync(`${dir}${file}`, 'utf8')) as Messages
const fr = read('fr.json')
const files = readdirSync(dir).filter(f => /^[a-z]{2,3}\.json$/.test(f) && f !== 'fr.json')

describe('UI strings parity with fr.json', () => {
  it.each(files)('%s has every public key, non-empty, same placeholders and plural forms', (file) => {
    const problems = checkParity(fr, read(file), { admin: false })
    expect(problems.map(p => `${p.problem}: ${p.key}${p.detail ? ` (${p.detail})` : ''}`)).toEqual([])
  })

  it.each(files)('%s declares its native name, BCP 47 tag and direction', (file) => {
    const meta = (read(file).locale ?? {}) as Record<string, string>
    expect(meta.name).toBeTruthy()
    expect(meta.language).toMatch(/^[a-z]{2,3}(-[A-Z]{2})?$/)
    expect(['ltr', 'rtl']).toContain(meta.dir)
    expect(Number(meta.order)).toBeGreaterThan(0)
  })

  it('reports missing keys, placeholders and plural forms', () => {
    const ref = { a: { b: 'Hello {name}', c: 'one | many', d: 'x' }, admin: { e: 'y' } } as Messages
    const target = { a: { b: 'Hola {nombre}', c: 'uno', d: ' ' } } as Messages
    expect(checkParity(ref, target, { admin: false }).map(p => `${p.problem}:${p.key}`))
      .toEqual(['placeholders:a.b', 'plurals:a.c', 'empty:a.d'])
    expect(checkParity(ref, target, { admin: true }).map(p => p.key)).toContain('admin.e')
    expect(placeholders('Write to you{\'@\'}mail.com, {n} times')).toEqual(['n'])
    expect(pluralForms('a | b | c')).toBe(3)
  })

  it('the back-office languages have strings files', () => {
    for (const code of ADMIN_UI_LOCALES) expect([...files, 'fr.json']).toContain(`${code}.json`)
  })
})
