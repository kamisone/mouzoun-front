import {
  CONSENT_VERSION,
  type ConsentChoice,
  type ConsentChoices,
  type StoredConsent,
  newId,
  optOutSignal,
  readChoices,
  readCookie,
  CONSENT_COOKIE,
  writeChoices,
} from '~/utils/consent'
import { applyGoogleConsent, googleChoices, googleTags } from '~/utils/google-tags'

type Source = 'banner' | 'preferences' | 'gpc' | 'withdrawal'

/** The cookie choice: banner, preferences panel (footer "Cookies"), Global Privacy Control. */
export function useConsent() {
  const choice = useState<ConsentChoice | null>('consent-choice', () => null)
  const choices = useState<StoredConsent | null>('consent-choices', () => null)
  const open = useState('consent-open', () => false)
  /** The preferences panel ("Personnaliser"), shown inside the banner. */
  const panel = useState('consent-panel', () => false)
  const ready = useState('consent-ready', () => false)
  const { locale } = useI18n()
  const apiBase = useRuntimeConfig().public.apiBase

  /** Proof of the choice (no IP, no user agent): best effort, never blocks the page. */
  function prove(c: StoredConsent, source: Source) {
    $fetch('/v1/consent', {
      baseURL: apiBase,
      method: 'POST',
      body: {
        consent_id: c.id,
        policy_version: CONSENT_VERSION,
        choices: { analytics: c.analytics, marketing: c.marketing, exempt_measurement: c.anonymous },
        source,
        locale: locale.value,
      },
    }).catch(() => {})
  }

  function store(next: ConsentChoices, source: Source) {
    const previous = choices.value
    const c: StoredConsent = { id: previous?.id ?? newId(), ...next, at: Date.now() }
    // Without the anonymous measurement, nothing is measured at all.
    if (!c.anonymous) c.analytics = false
    writeChoices(c)
    choices.value = c
    choice.value = c.analytics ? 'granted' : 'denied'
    open.value = false
    panel.value = false
    if (!c.analytics) {
      // Withdrawal: drop what the measurement may have queued.
      const w = window as unknown as { dataLayer?: unknown[] }
      w.dataLayer = []
    }
    // Google tags (when set up): loaded, updated or withdrawn at once, without a reload.
    applyGoogleConsent(googleTags.value, googleChoices(c, source === 'gpc'))
    const withdrawn = source !== 'gpc' && previous && ((previous.analytics && !c.analytics) || (previous.anonymous && !c.anonymous))
    prove(c, withdrawn ? 'withdrawal' : source)
  }

  function init() {
    if (import.meta.server || ready.value) return
    const stored = readChoices()
    ready.value = true
    if (stored) {
      choices.value = stored
      choice.value = stored.analytics ? 'granted' : 'denied'
      // A choice made before the cookie existed: mirror it for the server.
      if (!readCookie(CONSENT_COOKIE)) writeChoices(stored)
      open.value = false
      return
    }
    if (optOutSignal()) {
      // Global Privacy Control / Do Not Track: refused, without asking.
      store({ analytics: false, marketing: false, anonymous: true }, 'gpc')
      return
    }
    open.value = true
  }

  function decide(c: ConsentChoice) {
    // "Tout accepter" includes advertising only when a Google Ads conversion is set up.
    store({ analytics: c === 'granted', marketing: c === 'granted' && !!googleTags.value?.ads, anonymous: true }, 'banner')
  }

  function save(next: ConsentChoices) {
    store(next, 'preferences')
  }

  return {
    choice,
    choices,
    open,
    panel,
    init,
    decide,
    save,
    reopen: () => {
      open.value = true
      panel.value = true
    },
  }
}
