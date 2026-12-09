<script setup lang="ts">
import type { AnalyticsSettingsValues, ChannelRule } from '~/utils/analytics-admin-api'
import type { ApiError } from '~/utils/booking-types'
import { CHANNELS } from '~/utils/analytics-admin-api'
import { isExcluded, setExcluded } from '~/utils/no-analytics'

/**
 * Statistiques › Réglages (analytics.manage): the measurement switches and retention (with
 * their maxima), the referrer → channel rules, this browser's "Ne pas me compter", the optional
 * Google tags with their warning, and "Vérifier la configuration".
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.analytics.nav.settings' })

const { t } = useI18n()
const admin = useAdminApi()
const toast = useToast()
const { dateTime } = useDate()
const { number } = useNumber()
const labels = useAnalyticsLabels()
const { data, error, refresh } = await useAsyncData('analytics-settings', () => admin.analytics.settings())

const form = reactive<Required<Omit<AnalyticsSettingsValues, 'analytics.channel_rules'>> & { rules: ChannelRule[] }>({
  'analytics.enabled': true,
  'analytics.exempt_mode': true,
  'analytics.raw_retention_months': 13,
  'analytics.aggregate_retention_months': 25,
  'analytics.session_timeout_minutes': 30,
  'analytics.exclude_admins': true,
  'analytics.ga4_measurement_id': '',
  'analytics.google_ads_conversion': '',
  rules: [],
})
watch(data, (d) => {
  if (!d) return
  const v = d.values
  for (const k of Object.keys(form) as (keyof typeof form)[]) {
    if (k !== 'rules' && v[k] !== undefined) (form as Record<string, unknown>)[k] = v[k]
  }
  form.rules = (v['analytics.channel_rules'] ?? []).map(r => ({ ...r }))
}, { immediate: true })

const errors = ref<Record<string, string>>({})
const saving = ref(false)
async function save() {
  saving.value = true
  errors.value = {}
  try {
    const { rules, ...values } = form
    data.value = await admin.analytics.saveSettings({
      ...values,
      'analytics.channel_rules': rules.map(r => ({ match: r.match.trim(), ...(r.path?.trim() ? { path: r.path.trim() } : {}), channel: r.channel })),
    })
    toast.add({ title: t('admin.analytics.settings.saved'), color: 'success' })
  }
  catch (e) {
    const fields = ((e as { data?: ApiError }).data?.error.details as { fields?: Record<string, string> } | undefined)?.fields
    errors.value = fields ?? {}
    toast.add({ title: t('admin.analytics.settings.invalid'), color: 'error' })
  }
  finally {
    saving.value = false
  }
}
const fieldError = (k: string) => (errors.value[k] ? t(`admin.analytics.settings.errors.${errors.value[k]}`, errors.value[k]!) : undefined)
const channelItems = computed(() => CHANNELS.map(c => ({ label: labels.channel(c), value: c as string })))
const googleOn = computed(() => !!form['analytics.ga4_measurement_id'].trim() || !!form['analytics.google_ads_conversion'].trim())

// This browser only (strictly necessary cookie).
const excluded = ref(false)
onMounted(() => (excluded.value = isExcluded()))
watch(excluded, on => setExcluded(on))

const checks = computed(() => {
  const c = data.value?.checks
  if (!c) return []
  const today = c.today ?? {}
  return [
    { key: 'banner', ok: c.banner_has_analytics, label: t('admin.analytics.settings.check.banner') },
    { key: 'cookies', ok: c.cookie_policy_lists_cookies, label: t('admin.analytics.settings.check.cookiePolicy') },
    { key: 'salt', ok: c.salt_fresh, label: t('admin.analytics.settings.check.salt'), detail: c.salt_rotated_at ? dateTime(c.salt_rotated_at) : t('admin.analytics.overview.notes.never') },
    { key: 'rollup', ok: !!c.last_rollup, label: t('admin.analytics.settings.check.rollup'), detail: c.last_rollup ? dateTime(c.last_rollup) : t('admin.analytics.overview.notes.never') },
    { key: 'lag', ok: c.stream_lag != null && c.stream_lag < 1000, label: t('admin.analytics.settings.check.lag'), detail: c.stream_lag == null ? '—' : number(c.stream_lag) },
    {
      key: 'today',
      ok: !(today.redis_down ?? 0),
      label: t('admin.analytics.settings.check.today'),
      detail: t('admin.analytics.settings.check.todayDetail', { stored: number(today.stored ?? 0), invalid: number(today.invalid ?? 0), dropped: number(today.dropped ?? 0), redis: number(today.redis_down ?? 0) }),
    },
    { key: 'geo', ok: c.country_database, label: t('admin.analytics.settings.check.geo') },
  ]
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <MzPageHeader :title="t('admin.analytics.nav.settings')" :description="t('admin.analytics.settings.description')">
      <template #actions>
        <UButton :label="t('admin.analytics.settings.save')" icon="i-lucide-save" :loading="saving" :disabled="!data" data-testid="analytics-settings-save" @click="save" />
      </template>
    </MzPageHeader>
    <MzAnalyticsError :error="error" />

    <UCard>
      <template #header><h2 class="font-medium text-highlighted">{{ t('admin.analytics.settings.thisBrowser') }}</h2></template>
      <USwitch v-model="excluded" :label="t('admin.analytics.settings.noCount')" :description="t('admin.analytics.settings.noCountHelp')" data-testid="no-count" />
    </UCard>

    <template v-if="data">
      <UCard>
        <template #header><h2 class="font-medium text-highlighted">{{ t('admin.analytics.settings.measurement') }}</h2></template>
        <div class="flex flex-col gap-4">
          <USwitch v-model="form['analytics.enabled']" :label="t('admin.analytics.settings.enabled')" :description="t('admin.analytics.settings.enabledHelp')" />
          <USwitch v-model="form['analytics.exempt_mode']" :label="t('admin.analytics.settings.exempt')" :description="t('admin.analytics.settings.exemptHelp')" />
          <USwitch v-model="form['analytics.exclude_admins']" :label="t('admin.analytics.settings.excludeAdmins')" :description="t('admin.analytics.settings.excludeAdminsHelp')" />
          <div class="grid gap-4 sm:grid-cols-3">
            <UFormField :label="t('admin.analytics.settings.raw')" :help="t('admin.analytics.settings.rawHelp', { max: data.maxima.raw_retention_months })" :error="fieldError('analytics.raw_retention_months')">
              <UInputNumber v-model="form['analytics.raw_retention_months']" :min="1" :max="data.maxima.raw_retention_months" class="w-full" data-testid="raw-retention" />
            </UFormField>
            <UFormField :label="t('admin.analytics.settings.aggregate')" :help="t('admin.analytics.settings.aggregateHelp', { max: data.maxima.aggregate_retention_months })" :error="fieldError('analytics.aggregate_retention_months')">
              <UInputNumber v-model="form['analytics.aggregate_retention_months']" :min="1" :max="data.maxima.aggregate_retention_months" class="w-full" />
            </UFormField>
            <UFormField :label="t('admin.analytics.settings.timeout')" :help="t('admin.analytics.settings.timeoutHelp')" :error="fieldError('analytics.session_timeout_minutes')">
              <UInputNumber v-model="form['analytics.session_timeout_minutes']" :min="5" :max="240" class="w-full" />
            </UFormField>
          </div>
        </div>
      </UCard>

      <UCard>
        <template #header>
          <h2 class="font-medium text-highlighted">{{ t('admin.analytics.settings.rules') }}</h2>
          <p class="text-small text-muted">{{ t('admin.analytics.settings.rulesHelp') }}</p>
        </template>
        <UAlert v-if="fieldError('analytics.channel_rules')" color="error" variant="subtle" :title="fieldError('analytics.channel_rules')" class="mb-3" />
        <ul class="flex flex-col gap-2" data-testid="channel-rules">
          <li v-for="(r, i) in form.rules" :key="i" class="grid items-end gap-2 sm:grid-cols-[1fr_1fr_12rem_auto]">
            <UFormField :label="i === 0 ? t('admin.analytics.settings.ruleMatch') : undefined">
              <UInput v-model="r.match" class="w-full" :aria-label="t('admin.analytics.settings.ruleMatch')" placeholder="tripadvisor.*" />
            </UFormField>
            <UFormField :label="i === 0 ? t('admin.analytics.settings.rulePath') : undefined">
              <UInput v-model="r.path" class="w-full" :aria-label="t('admin.analytics.settings.rulePath')" placeholder="/maps" />
            </UFormField>
            <UFormField :label="i === 0 ? t('admin.analytics.settings.ruleChannel') : undefined">
              <USelect v-model="r.channel" :items="channelItems" class="w-full" :aria-label="t('admin.analytics.settings.ruleChannel')" />
            </UFormField>
            <UButton icon="i-lucide-trash-2" color="neutral" variant="ghost" :aria-label="t('admin.analytics.settings.ruleRemove', { match: r.match })" @click="form.rules.splice(i, 1)" />
          </li>
        </ul>
        <UButton class="mt-3" icon="i-lucide-plus" color="neutral" variant="outline" size="sm" :label="t('admin.analytics.settings.ruleAdd')" @click="form.rules.push({ match: '', channel: 'referral' })" />
      </UCard>

      <UCard>
        <template #header><h2 class="font-medium text-highlighted">{{ t('admin.analytics.settings.google') }}</h2></template>
        <div class="flex flex-col gap-4">
          <UAlert color="warning" variant="subtle" icon="i-lucide-triangle-alert" :title="t('admin.analytics.settings.googleWarningTitle')" :description="t('admin.analytics.settings.googleWarning')" data-testid="google-warning" />
          <div class="grid gap-4 sm:grid-cols-2">
            <UFormField :label="t('admin.analytics.settings.ga4')" :help="t('admin.analytics.settings.ga4Help')" :error="fieldError('analytics.ga4_measurement_id')">
              <UInput v-model="form['analytics.ga4_measurement_id']" placeholder="G-XXXXXXXXXX" class="w-full" data-testid="ga4-id" />
            </UFormField>
            <UFormField :label="t('admin.analytics.settings.ads')" :help="t('admin.analytics.settings.adsHelp')" :error="fieldError('analytics.google_ads_conversion')">
              <UInput v-model="form['analytics.google_ads_conversion']" placeholder="AW-123456789/AbCdEf" class="w-full" />
            </UFormField>
          </div>
          <p v-if="googleOn" class="text-small text-muted">{{ t('admin.analytics.settings.googleOn') }}</p>
        </div>
      </UCard>

      <UCard>
        <template #header>
          <div class="flex items-center justify-between gap-3">
            <h2 class="font-medium text-highlighted">{{ t('admin.analytics.settings.check.title') }}</h2>
            <UButton icon="i-lucide-refresh-cw" color="neutral" variant="ghost" size="sm" :label="t('admin.analytics.settings.check.run')" @click="refresh()" />
          </div>
        </template>
        <ul class="flex flex-col gap-2 text-small" data-testid="analytics-checks">
          <li v-for="c in checks" :key="c.key" class="flex items-start gap-2" :data-check="c.key" :data-ok="c.ok ? 'true' : 'false'">
            <UIcon :name="c.ok ? 'i-lucide-circle-check' : 'i-lucide-circle-alert'" class="mt-1 size-4 shrink-0" :class="c.ok ? 'text-success' : 'text-warning'" />
            <span class="sr-only">{{ c.ok ? t('admin.analytics.settings.check.ok') : t('admin.analytics.settings.check.ko') }}</span>
            <span>
              {{ c.label }}
              <span v-if="c.detail" class="block text-muted">{{ c.detail }}</span>
            </span>
          </li>
        </ul>
      </UCard>
    </template>
  </div>
</template>
