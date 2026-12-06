<script setup lang="ts">
import type { ReplyTemplate, ReviewSettingsResponse } from '~/utils/reviews-admin-api'
import { apiErrorCode, apiErrorDetails } from '~/composables/useBookingApi'

/**
 * Paramètres › Avis: the Google Business Profile (links and the rating copied by hand, shown
 * apart from our own reviews and never in our structured data), the reply templates and the
 * display options. Moderators can read; `settings.write` saves.
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.reviews.settings.title' })

const { t } = useI18n()
const toast = useToast()
const admin = useAdminApi()
const { user } = useAuth()
const canWrite = computed(() => user.value?.permissions.includes('settings.write') ?? false)

const { data } = await useAsyncData('admin-review-settings', () => admin.reviews.settings())

interface ReviewSettingsForm {
  place_id: string
  profile_url: string
  review_url: string
  show_link: boolean
  rating: number | null
  count: number | null
  updated_on: string | null
  templates: ReplyTemplate[]
  reply_email_enabled: boolean
  requests_enabled: boolean
  photos_enabled: boolean
  photos_max: number
  min_count: number
  edit_hours: number
}
const values = ref<ReviewSettingsForm>({
  place_id: '', profile_url: '', review_url: '', show_link: true, rating: null, count: null, updated_on: null,
  templates: [], reply_email_enabled: true, requests_enabled: false, photos_enabled: true, photos_max: 6, min_count: 3, edit_hours: 48,
})
function fill(d: ReviewSettingsResponse | null | undefined) {
  if (!d) return
  const v = d.values
  const str = (k: string) => (typeof v[k] === 'string' ? v[k] as string : '')
  const num = (k: string) => (typeof v[k] === 'number' ? v[k] as number : null)
  Object.assign(values.value, {
    place_id: str('reviews.google.place_id'),
    profile_url: str('reviews.google.profile_url'),
    review_url: str('reviews.google.review_url'),
    show_link: v['reviews.google.show_link'] !== false,
    rating: num('reviews.google.rating'),
    count: num('reviews.google.count'),
    updated_on: str('reviews.google.updated_on') || null,
    templates: Array.isArray(v['reviews.reply_templates']) ? structuredClone(v['reviews.reply_templates'] as ReplyTemplate[]) : [],
    reply_email_enabled: v['reviews.reply_email_enabled'] !== false,
    requests_enabled: v['reviews.request.enabled'] === true,
    photos_enabled: v['reviews.photos.enabled'] !== false,
    photos_max: num('reviews.photos.max') ?? 6,
    min_count: num('reviews.min_count_to_display') ?? 3,
    edit_hours: num('reviews.edit_hours') ?? 48,
  })
}
watch(data, fill, { immediate: true })

const errors = ref<Record<string, string>>({})
const saving = ref(false)
async function save() {
  errors.value = {}
  saving.value = true
  try {
    const out = await admin.reviews.saveSettings({
      'reviews.google.place_id': values.value.place_id.trim(),
      'reviews.google.profile_url': values.value.profile_url.trim(),
      'reviews.google.review_url': values.value.review_url.trim(),
      'reviews.google.show_link': values.value.show_link,
      'reviews.google.rating': values.value.rating === null || Number.isNaN(values.value.rating) ? null : Number(values.value.rating),
      'reviews.google.count': values.value.count === null || Number.isNaN(values.value.count) ? null : Number(values.value.count),
      'reviews.google.updated_on': values.value.updated_on || null,
      'reviews.reply_templates': values.value.templates,
      'reviews.reply_email_enabled': values.value.reply_email_enabled,
      'reviews.request.enabled': values.value.requests_enabled,
      'reviews.photos.enabled': values.value.photos_enabled,
      'reviews.photos.max': Number(values.value.photos_max),
      'reviews.min_count_to_display': Number(values.value.min_count),
      'reviews.edit_hours': Number(values.value.edit_hours),
    })
    data.value = out
    toast.add({ title: t('admin.reviews.settings.saved'), color: 'success' })
  }
  catch (e) {
    if (apiErrorCode(e) === 'review_launch_checks') {
      values.value.requests_enabled = false
      toast.add({ title: t('admin.reviews.settings.launchChecks'), description: t('admin.reviews.settings.launchChecksHelp'), color: 'warning' })
      return
    }
    errors.value = apiErrorDetails<{ fields?: Record<string, string> }>(e)?.fields ?? {}
    toast.add({ title: t('admin.reviews.errors.invalid_fields'), color: 'error' })
  }
  finally {
    saving.value = false
  }
}
const err = (k: string) => (errors.value[k] ? t(`admin.reviews.settings.errors.${errors.value[k]}`) : undefined)
const placeIdLink = computed(() => (values.value.place_id.trim() ? `https://search.google.com/local/writereview?placeid=${encodeURIComponent(values.value.place_id.trim())}` : null))
const testUrl = computed(() => values.value.review_url.trim() || placeIdLink.value)
const { codes: localeCodes } = useAdminLocales()
const locales = computed(() => localeCodes.value.map(l => ({ value: l, label: l.toUpperCase() })))
function addTemplate() {
  values.value.templates.push({ label: '', locale: 'fr', body: '' })
}
</script>

<template>
  <div class="flex max-w-3xl flex-col gap-6">
    <MzPageHeader :title="t('admin.reviews.settings.title')" :description="t('admin.reviews.settings.intro')" />
    <UAlert v-if="!canWrite" color="neutral" variant="subtle" icon="i-lucide-lock" :description="t('admin.reviews.settings.readOnly')" />

    <form class="flex flex-col gap-6" data-testid="review-settings" @submit.prevent="save">
      <fieldset :disabled="!canWrite" class="flex flex-col gap-4 rounded-md border border-default p-4">
        <legend class="px-2 font-semibold text-highlighted">{{ t('admin.reviews.settings.google') }}</legend>
        <p class="text-small text-muted">{{ t('admin.reviews.settings.googleIntro') }}</p>
        <UFormField label="Place ID" :help="t('admin.reviews.settings.placeIdHelp')" :error="err('reviews.google.place_id')">
          <UInput v-model="values.place_id" placeholder="ChIJ…" class="w-full" />
        </UFormField>
        <UFormField :label="t('admin.reviews.settings.reviewUrl')" :help="t('admin.reviews.settings.reviewUrlHelp')" :error="err('reviews.google.review_url')">
          <UInput v-model="values.review_url" placeholder="https://g.page/r/…/review" class="w-full" />
        </UFormField>
        <div class="flex flex-wrap items-center gap-2">
          <UButton :to="testUrl ?? undefined" :disabled="!testUrl" target="_blank" rel="noopener" icon="i-lucide-external-link" color="neutral" variant="outline" size="sm" :label="t('admin.reviews.settings.testLink')" />
          <span class="text-small text-muted">{{ testUrl ? t('admin.reviews.settings.testLinkHelp') : t('admin.reviews.settings.noLink') }}</span>
        </div>
        <UFormField :label="t('admin.reviews.settings.profileUrl')" :help="t('admin.reviews.settings.profileUrlHelp')" :error="err('reviews.google.profile_url')">
          <UInput v-model="values.profile_url" placeholder="https://maps.app.goo.gl/…" class="w-full" />
        </UFormField>
        <USwitch v-model="values.show_link" :label="t('admin.reviews.settings.showLink')" :description="t('admin.reviews.settings.showLinkHelp')" />

        <USeparator />
        <p class="text-small text-muted">{{ t('admin.reviews.settings.ratingIntro') }}</p>
        <UAlert v-if="data?.google_stale" color="warning" variant="subtle" icon="i-lucide-clock-alert" :description="t('admin.reviews.settings.stale', { days: data.stale_days })" data-testid="google-stale" />
        <div class="grid gap-4 sm:grid-cols-3">
          <UFormField :label="t('admin.reviews.settings.rating')" :error="err('reviews.google.rating')">
            <UInput v-model.number="values.rating" type="number" min="1" max="5" step="0.1" class="w-full" />
          </UFormField>
          <UFormField :label="t('admin.reviews.settings.count')" :error="err('reviews.google.count')">
            <UInput v-model.number="values.count" type="number" min="0" step="1" class="w-full" />
          </UFormField>
          <UFormField :label="t('admin.reviews.settings.updatedOn')" :error="err('reviews.google.updated_on')">
            <UInput :model-value="values.updated_on ?? undefined" type="date" class="w-full" @update:model-value="v => values.updated_on = v ? String(v) : null" />
          </UFormField>
        </div>
        <UAlert color="info" variant="subtle" icon="i-lucide-info" :description="t('admin.reviews.settings.selfServing')" />
      </fieldset>

      <fieldset :disabled="!canWrite" class="flex flex-col gap-4 rounded-md border border-default p-4">
        <legend class="px-2 font-semibold text-highlighted">{{ t('admin.reviews.settings.replies') }}</legend>
        <USwitch v-model="values.reply_email_enabled" :label="t('admin.reviews.settings.replyEmail')" :description="t('admin.reviews.settings.replyEmailHelp')" />
        <p class="text-small text-muted">{{ t('admin.reviews.settings.templatesHelp') }}</p>
        <div v-for="(tpl, i) in values.templates" :key="i" class="flex flex-col gap-2 rounded-md border border-default p-3">
          <div class="flex flex-wrap gap-2">
            <UInput v-model="tpl.label" :maxlength="60" :placeholder="t('admin.reviews.settings.templateLabel')" :aria-label="t('admin.reviews.settings.templateLabel')" class="flex-1" />
            <USelect v-model="tpl.locale" :items="locales" class="w-24" :aria-label="t('admin.reviews.reply.locale')" />
            <UButton icon="i-lucide-trash-2" color="error" variant="ghost" :aria-label="t('common.delete')" @click="values.templates.splice(i, 1)" />
          </div>
          <UTextarea v-model="tpl.body" :rows="3" :maxlength="2000" autoresize class="w-full" :dir="tpl.locale === 'ar' ? 'rtl' : 'auto'" :aria-label="t('admin.reviews.settings.templateBody')" />
        </div>
        <p v-if="err('reviews.reply_templates')" class="text-small text-error">{{ err('reviews.reply_templates') }}</p>
        <div><UButton icon="i-lucide-plus" color="neutral" variant="outline" size="sm" :label="t('admin.reviews.settings.addTemplate')" :disabled="values.templates.length >= 20" @click="addTemplate" /></div>
      </fieldset>

      <fieldset :disabled="!canWrite" class="flex flex-col gap-4 rounded-md border border-default p-4">
        <legend class="px-2 font-semibold text-highlighted">{{ t('admin.reviews.settings.display') }}</legend>
        <USwitch v-model="values.requests_enabled" :label="t('admin.reviews.settings.requestsEnabled')" :description="t('admin.reviews.settings.requestsEnabledHelp')" data-testid="requests-enabled" />
        <USwitch v-model="values.photos_enabled" :label="t('admin.reviews.settings.photosEnabled')" />
        <div class="grid gap-4 sm:grid-cols-3">
          <UFormField :label="t('admin.reviews.settings.photosMax')" :error="err('reviews.photos.max')">
            <UInput v-model.number="values.photos_max" type="number" min="1" max="12" class="w-full" />
          </UFormField>
          <UFormField :label="t('admin.reviews.settings.minCount')" :help="t('admin.reviews.settings.minCountHelp')" :error="err('reviews.min_count_to_display')">
            <UInput v-model.number="values.min_count" type="number" min="1" max="50" class="w-full" />
          </UFormField>
          <UFormField :label="t('admin.reviews.settings.editHours')" :help="t('admin.reviews.settings.editHoursHelp')" :error="err('reviews.edit_hours')">
            <UInput v-model.number="values.edit_hours" type="number" min="0" max="720" class="w-full" />
          </UFormField>
        </div>
      </fieldset>

      <div v-if="canWrite" class="flex justify-end">
        <UButton type="submit" :label="t('common.save')" :loading="saving" data-testid="review-settings-save" />
      </div>
    </form>
  </div>
</template>
