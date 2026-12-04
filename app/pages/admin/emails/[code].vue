<script setup lang="ts">
import type { EmailTemplateDetail } from '~/utils/i18n-admin-api'
import { apiError } from '~/utils/catalog-admin-api'

/**
 * One email template, one tab per editable language: subject, HTML body and text body (the text
 * body may stay empty: it is made from the HTML). The default language's text is shown above the
 * fields of the other tabs, with "Copier". A language left empty is sent in its fallback language
 * (es → en → fr), never mixed. "Aperçu" renders the sample data; "Envoyer un test" sends it to
 * you, subject `[TEST]` (`[DE → EN]` while German is missing).
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.emails.title' })
const { t } = useI18n()
const api = useAdminApi()
const toast = useToast()
const route = useRoute()
const { user } = useAuth()
const code = String(route.params.code)
const canWrite = computed(() => user.value?.permissions.includes('content.publish') ?? false)
const { byCode } = useAdminLocales()
const showSource = useShowSourceText()

const { data: detail } = await useAsyncData(`admin-email-${code}`, () => api.i18n.emails.get(code))
if (!detail.value) throw createError({ statusCode: 404, statusMessage: 'Not found' })
const locales = computed(() => Object.keys(detail.value?.translations ?? {}))
const def = computed(() => detail.value?.default_locale ?? 'fr')
const locale = ref<string>(typeof route.query.locale === 'string' ? route.query.locale : def.value)
const forms = ref<Record<string, { subject: string, body_html: string, body_text: string }>>({})
function reset(d: EmailTemplateDetail | null | undefined) {
  forms.value = Object.fromEntries(Object.entries(d?.translations ?? {}).map(([l, tr]) => [l, { subject: tr.subject, body_html: tr.body_html, body_text: tr.body_text }]))
}
reset(detail.value)
// Every editable language has an entry (the API lists them all).
const form = computed(() => forms.value[locale.value] ?? { subject: '', body_html: '', body_text: '' })
const varTag = (v: string) => `{{ ${v} }}`
const dirty = computed(() => {
  const saved = detail.value?.translations[locale.value]
  return !!saved && (saved.subject !== form.value.subject || saved.body_html !== form.value.body_html || saved.body_text !== form.value.body_text)
})
const tabs = computed(() => locales.value.map(l => {
  const tr = detail.value!.translations[l]!
  return {
    value: l,
    label: `${l.toUpperCase()}${l === def.value ? ' *' : ''}`,
    badge: tr.complete
      ? undefined
      : { label: tr.sent_in ? t('admin.emails.sentIn', { code: tr.sent_in.toUpperCase() }) : t('admin.emails.missing'), color: 'warning' as const, variant: 'soft' as const },
  }
}))

const busy = ref<string | null>(null)
async function save() {
  busy.value = 'save'
  try {
    detail.value = await api.i18n.emails.save(code, locale.value, form.value)
    reset(detail.value)
    toast.add({ title: t('admin.emails.saved'), color: 'success' })
  }
  catch (e) {
    const er = apiError(e)
    toast.add({ title: t('admin.emails.invalid'), description: er.message, color: 'error' })
  }
  finally {
    busy.value = null
  }
}
function copySource() {
  const src = forms.value[def.value]
  if (src) forms.value[locale.value] = { ...src }
}
const preview = ref<{ subject: string, html: string, locale_used: string | null } | null>(null)
async function openPreview() {
  busy.value = 'preview'
  try {
    preview.value = await api.i18n.emails.preview(code, locale.value)
  }
  finally {
    busy.value = null
  }
}
async function sendTest() {
  busy.value = 'test'
  try {
    const out = await api.i18n.emails.test(code, locale.value)
    toast.add({ title: t('admin.emails.testSent', { to: out.sent_to }), color: 'success' })
  }
  catch (e) {
    toast.add({ title: t('admin.emails.testFailed'), description: apiError(e).message, color: 'error' })
  }
  finally {
    busy.value = null
  }
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <MzPageHeader :title="detail?.translations[def]?.subject || code" :breadcrumbs="[{ label: t('admin.emails.title'), to: '/admin/emails' }, { label: code }]">
      <template #actions>
        <UButton :label="t('admin.emails.preview')" icon="i-lucide-eye" color="neutral" variant="outline" :loading="busy === 'preview'" data-testid="email-preview" @click="openPreview" />
        <UButton v-if="canWrite" :label="t('admin.emails.sendTest')" icon="i-lucide-send" color="neutral" variant="outline" :loading="busy === 'test'" data-testid="email-test" @click="sendTest" />
        <UButton v-if="canWrite" :label="t('common.save')" icon="i-lucide-save" :disabled="!dirty" :loading="busy === 'save'" data-testid="email-save" @click="save" />
      </template>
    </MzPageHeader>
    <UAlert v-if="detail?.staff" color="info" variant="soft" icon="i-lucide-info" :title="t('admin.emails.staffNote')" />

    <UTabs v-model="locale" :items="tabs" variant="link" :content="false" data-testid="email-locale-tabs" />
    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <fieldset :disabled="!canWrite" class="flex min-w-0 flex-col gap-4" :dir="byCode(locale)?.is_rtl ? 'rtl' : 'ltr'" :lang="locale">
        <MzSourceText
          v-if="locale !== def && forms[def]?.subject"
          v-model:shown="showSource"
          :text="forms[def]!.subject"
          :locale="def"
          @copy="copySource"
        />
        <UFormField :label="t('admin.emails.subject')" name="subject" :required="locale === def">
          <UInput v-model="form.subject" class="w-full" data-testid="email-subject" />
        </UFormField>
        <UFormField :label="t('admin.emails.bodyHtml')" name="body_html" :help="t('admin.emails.bodyHtmlHelp')" :required="locale === def">
          <UTextarea v-model="form.body_html" :rows="16" class="w-full font-mono text-caption" dir="ltr" data-testid="email-html" />
        </UFormField>
        <UFormField :label="t('admin.emails.bodyText')" name="body_text" :help="t('admin.emails.bodyTextHelp')">
          <UTextarea v-model="form.body_text" :rows="6" class="w-full font-mono text-caption" />
        </UFormField>
      </fieldset>
      <aside class="flex flex-col gap-2 rounded-md border border-default p-4 text-small">
        <h2 class="font-medium">{{ t('admin.emails.variables') }}</h2>
        <p class="text-caption text-muted">{{ t('admin.emails.variablesHelp') }}</p>
        <ul class="flex flex-wrap gap-1">
          <li v-for="v in detail?.variables ?? []" :key="v"><code class="rounded-xs bg-muted px-1 text-caption" v-text="varTag(v)" /></li>
        </ul>
      </aside>
    </div>

    <UModal :open="!!preview" :title="preview?.subject ?? ''" :ui="{ content: 'max-w-3xl' }" @update:open="v => { if (!v) preview = null }">
      <template #body>
        <p v-if="preview?.locale_used && preview.locale_used !== locale" class="mb-2 text-caption text-warning">{{ t('admin.emails.previewFallback', { code: preview.locale_used.toUpperCase() }) }}</p>
        <iframe v-if="preview" :srcdoc="preview.html" sandbox="" class="h-[32rem] w-full rounded-md border border-default" :title="t('admin.emails.preview')" />
      </template>
    </UModal>
  </div>
</template>
