import type {
  FormPhoto,
  ReportReason,
  ReviewFormView,
  ReviewPage,
  ReviewQuery,
  ReviewSubmission,
  ReviewSummaryResponse,
  ReviewThanks,
} from '~/utils/review-types'

/**
 * Typed client of the public review API. The form token travels in the path only (never in a
 * query string, never logged by the API); the form page sends no referrer.
 */
export function useReviewsApi() {
  const nuxtApp = useNuxtApp()
  const locale = computed(() => (nuxtApp.$i18n as unknown as { locale: Ref<string> }).locale.value)
  const base = useApiBase()
  const http = $fetch.create({
    baseURL: `${base}/v1/public/reviews`,
    onRequest({ options }) {
      const headers = new Headers(options.headers as HeadersInit | undefined)
      headers.set('Accept-Language', locale.value)
      options.headers = headers
    },
  })
  const key = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`)
  const t = (token: string) => encodeURIComponent(token)

  return {
    summary: (query: { subject: 'camp' | 'product', product_id?: string }) => http<ReviewSummaryResponse>('/summary', { query }),
    list: (query: ReviewQuery) => http<ReviewPage>('', { query }),
    report: (id: string, body: { reason: ReportReason, details?: string, email?: string | null, captcha_token?: string | null }) =>
      http<{ received: boolean }>(`/${id}/report`, { method: 'POST', body }),

    form: {
      get: (token: string) => http<ReviewFormView>(`/request/${t(token)}`),
      /** One Idempotency-Key per attempt: a double click never submits twice. */
      submit: (token: string, body: ReviewSubmission, idempotencyKey = key()) =>
        http<ReviewThanks>(`/request/${t(token)}`, { method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }),
      update: (token: string, body: ReviewSubmission) => http<ReviewThanks>(`/request/${t(token)}`, { method: 'PUT', body }),
      photos: (token: string) => http<{ items: FormPhoto[] }>(`/${t(token)}/uploads`),
      upload: (token: string, file: File) => {
        const data = new FormData()
        data.append('file', file, file.name)
        return http<{ id: string, status: string }>(`/${t(token)}/uploads`, { method: 'POST', body: data })
      },
      removePhoto: (token: string, id: string) => http(`/${t(token)}/uploads/${id}`, { method: 'DELETE' }),
    },

    unsubscribe: {
      status: (token: string) => http<{ unsubscribed: boolean }>(`/unsubscribe/${t(token)}`),
      confirm: (token: string) => http<{ unsubscribed: boolean }>(`/unsubscribe/${t(token)}`, { method: 'POST' }),
    },
  }
}

/** `4,8` in French, `4.8` in English. */
export function formatAverage(value: number | null | undefined, locale: string): string {
  if (value == null) return ''
  return value.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

/** "mars 2027" from `2027-03`. */
export function formatMonth(month: string | null | undefined, locale: string): string {
  if (!month) return ''
  const [y, m] = month.split('-').map(Number)
  if (!y || !m) return ''
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
}
