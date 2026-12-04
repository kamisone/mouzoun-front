/**
 * UI strings parity: every key of the reference file (fr) exists in a language's file, with a
 * non-empty value, the same placeholders (`{name}`) and the same number of plural forms
 * (`a | b | c`). The back-office namespaces are only required in the languages the admin is
 * offered in (app/utils/admin-locale.ts); public-only languages (es, de) skip them.
 * Used by tests/unit/i18n-parity.spec.ts and by the language launch checklist.
 */
export const ADMIN_NAMESPACES = ['admin', 'media']

export type Messages = { [key: string]: string | Messages }

export interface ParityProblem {
  key: string
  problem: 'missing' | 'empty' | 'placeholders' | 'plurals'
  detail?: string
}

export function flatten(messages: Messages, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(messages)) {
    if (typeof v === 'string') out[`${prefix}${k}`] = v
    else Object.assign(out, flatten(v, `${prefix}${k}.`))
  }
  return out
}

/** `{name}` placeholders, sorted (literal escapes such as `{'@'}` are not placeholders). */
export function placeholders(s: string): string[] {
  return [...new Set([...s.matchAll(/\{\s*([A-Za-z_]\w*)\s*\}/g)].map(m => m[1]!))].sort()
}

export function pluralForms(s: string): number {
  return s.split(' | ').length
}

export function checkParity(reference: Messages, target: Messages, options: { admin: boolean }): ParityProblem[] {
  const ref = flatten(reference)
  const tgt = flatten(target)
  const problems: ParityProblem[] = []
  for (const [key, source] of Object.entries(ref)) {
    if (!options.admin && ADMIN_NAMESPACES.includes(key.split('.')[0]!)) continue
    const value = tgt[key]
    if (value === undefined) {
      problems.push({ key, problem: 'missing' })
      continue
    }
    if (!value.trim()) {
      if (source.trim()) problems.push({ key, problem: 'empty' })
      continue
    }
    const [a, b] = [placeholders(source), placeholders(value)]
    if (a.join() !== b.join()) problems.push({ key, problem: 'placeholders', detail: `${a.join(', ')} ≠ ${b.join(', ')}` })
    if (pluralForms(source) !== pluralForms(value)) {
      problems.push({ key, problem: 'plurals', detail: `${pluralForms(source)} ≠ ${pluralForms(value)}` })
    }
  }
  return problems
}
