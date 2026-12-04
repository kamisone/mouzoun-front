<script setup lang="ts">
import type { AdminLocale, LaunchCheck, PreviewLink, TranslationSummary } from '~/utils/i18n-admin-api'
import { apiError } from '~/utils/catalog-admin-api'

/**
 * Admin › Paramètres › Langues (`locales.manage`): every language with its role (default, active
 * in the admin, public, strict or fallback mode, fallback language, order, formats, launch date)
 * and how far its content is translated. Per language: preview (a personal link opened at once),
 * preview links for reviewers, launch (after the checklist) and withdrawal. Changing the default
 * language is not offered.
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.i18n.languagesTitle' })

const { t } = useI18n()
const api = useAdminApi()
const toast = useToast()
const config = useRuntimeConfig()
const { user } = useAuth()
const canManage = computed(() => user.value?.permissions.includes('locales.manage') ?? false)
const adminLocales = useAdminLocales()
const siteBase = computed(() => String((config.public.i18n as { baseUrl?: string })?.baseUrl ?? '').replace(/\/$/, ''))

const { data, refresh } = await useAsyncData('admin-locales-screen', () => api.i18n.locales.list())
const { data: summary } = await useAsyncData('admin-translations-summary', () => api.i18n.translations.summary().catch(() => null))
const locales = computed<AdminLocale[]>(() => data.value?.data ?? [])
async function reload(list?: AdminLocale[]) {
  if (list) data.value = { data: list }
  else await refresh()
  await adminLocales.refresh()
}

/** Published / total of the live entities of a language, all types together. */
function progress(code: string): { published: number, total: number } | null {
  const s = summary.value?.data as TranslationSummary | undefined
  if (!s) return null
  let published = 0
  let total = 0
  for (const g of s.groups) {
    const c = g.locales[code]
    if (!c) continue
    published += c.published
    total += c.total
  }
  return total ? { published, total } : null
}

const busy = ref<string | null>(null)
async function run<T>(key: string, fn: () => Promise<T>, success?: string): Promise<T | undefined> {
  busy.value = key
  try {
    const out = await fn()
    if (success) toast.add({ title: success, color: 'success' })
    return out
  }
  catch (e) {
    const er = apiError(e)
    toast.add({ title: t(`admin.i18n.errors.${er.code ?? 'generic'}`), color: 'error' })
    return undefined
  }
  finally {
    busy.value = null
  }
}
async function patch(l: AdminLocale, body: Parameters<typeof api.i18n.locales.patch>[1]) {
  const out = await run(`patch:${l.code}`, () => api.i18n.locales.patch(l.code, body), t('admin.i18n.saved'))
  if (out) await reload(out.data)
}
async function move(l: AdminLocale, dir: -1 | 1) {
  const list = [...locales.value].sort((a, b) => a.sort_order - b.sort_order)
  const i = list.findIndex(x => x.code === l.code)
  const other = list[i + dir]
  if (!other) return
  await run(`patch:${l.code}`, async () => {
    await api.i18n.locales.patch(l.code, { sort_order: other.sort_order })
    return api.i18n.locales.patch(other.code, { sort_order: l.sort_order })
  })
  await reload()
}

// ---- Preview ------------------------------------------------------------------------------------
async function preview(l: AdminLocale) {
  const out = await run(`preview:${l.code}`, () => api.i18n.locales.createPreviewLink(l.code, { label: t('admin.i18n.myPreview', { email: user.value?.email ?? '' }), days: 1 }))
  if (out) window.open(`${siteBase.value}/${l.code}?mz_preview=${out.token}`, '_blank', 'noopener')
}
const linksFor = ref<AdminLocale | null>(null)
const links = ref<PreviewLink[]>([])
const newLink = reactive({ label: '', days: 14 })
const created = ref<string | null>(null)
async function openLinks(l: AdminLocale) {
  linksFor.value = l
  created.value = null
  links.value = (await api.i18n.locales.previewLinks(l.code)).data
}
async function createLink() {
  const l = linksFor.value
  if (!l) return
  const out = await run('link:create', () => api.i18n.locales.createPreviewLink(l.code, { label: newLink.label || undefined, days: newLink.days }))
  if (!out) return
  created.value = `${siteBase.value}/${l.code}?mz_preview=${out.token}`
  newLink.label = ''
  links.value = (await api.i18n.locales.previewLinks(l.code)).data
}
async function revoke(link: PreviewLink) {
  const l = linksFor.value
  if (!l) return
  await run(`link:${link.id}`, () => api.i18n.locales.revokePreviewLink(l.code, link.id), t('admin.i18n.linkRevoked'))
  links.value = (await api.i18n.locales.previewLinks(l.code)).data
}
async function copy(text: string) {
  await navigator.clipboard.writeText(text)
  toast.add({ title: t('admin.i18n.linkCopied'), color: 'success' })
}

// ---- Launch and withdrawal ----------------------------------------------------------------------
const launching = ref<AdminLocale | null>(null)
const checks = ref<LaunchCheck[] | null>(null)
const ready = ref(false)
async function openLaunch(l: AdminLocale) {
  launching.value = l
  checks.value = null
  const out = await api.i18n.locales.checklist(l.code)
  checks.value = out.data.checks
  ready.value = out.data.ready
}
async function launch() {
  const l = launching.value
  if (!l) return
  const out = await run(`launch:${l.code}`, () => api.i18n.locales.launch(l.code), t('admin.i18n.launched', { language: l.native_name }))
  if (out) {
    launching.value = null
    await reload(out.data)
  }
}
const withdrawing = ref<AdminLocale | null>(null)
async function withdraw() {
  const l = withdrawing.value
  if (!l) return
  const out = await run(`withdraw:${l.code}`, () => api.i18n.locales.withdraw(l.code), t('admin.i18n.withdrawn', { language: l.native_name }))
  if (out) {
    withdrawing.value = null
    await reload(out.data)
  }
}
const itemText = (c: LaunchCheck, item: Record<string, unknown>) =>
  Object.entries(item).filter(([, v]) => v != null).map(([k, v]) => (k === 'what' || k === 'group' ? t(`admin.i18n.things.${String(v)}`) : String(v))).join(' · ')
const sorted = computed(() => [...locales.value].sort((a, b) => a.sort_order - b.sort_order))
// `none`: no fallback language (a select item cannot have an empty value).
const fallbackItems = (l: AdminLocale) => [{ label: '—', value: 'none' }, ...locales.value.filter(x => x.code !== l.code).map(x => ({ label: x.native_name, value: x.code }))]
</script>

<template>
  <div class="flex flex-col gap-6">
    <MzPageHeader :title="t('admin.i18n.languagesTitle')" :description="t('admin.i18n.languagesIntro')" />

    <div class="overflow-x-auto rounded-md border border-default">
      <table class="w-full text-small" data-testid="locales-table">
        <thead class="bg-muted text-start text-caption text-muted">
          <tr>
            <th class="p-2 text-start">{{ t('admin.i18n.columns.language') }}</th>
            <th class="p-2 text-start">{{ t('admin.i18n.columns.active') }}</th>
            <th class="p-2 text-start">{{ t('admin.i18n.columns.public') }}</th>
            <th class="p-2 text-start">{{ t('admin.i18n.columns.mode') }}</th>
            <th class="p-2 text-start">{{ t('admin.i18n.columns.fallback') }}</th>
            <th class="p-2 text-start">{{ t('admin.i18n.columns.formats') }}</th>
            <th class="p-2 text-start">{{ t('admin.i18n.columns.progress') }}</th>
            <th class="p-2 text-start">{{ t('admin.i18n.columns.order') }}</th>
            <th class="p-2" />
          </tr>
        </thead>
        <tbody>
          <tr v-for="l in sorted" :key="l.code" class="border-t border-default align-top" :data-testid="`locale-row-${l.code}`">
            <td class="p-2">
              <p class="font-medium" :lang="l.code">{{ l.native_name }}</p>
              <p class="text-caption text-muted">{{ l.name }} · <code>{{ l.code }}</code><template v-if="l.is_default"> · {{ t('admin.i18n.default') }}</template></p>
            </td>
            <td class="p-2">
              <USwitch :model-value="l.is_active" :disabled="!canManage || l.is_default || l.is_public" :aria-label="t('admin.i18n.columns.active')" @update:model-value="v => patch(l, { is_active: v })" />
            </td>
            <td class="p-2">
              <UBadge v-if="l.is_public" :label="t('admin.i18n.public')" color="success" variant="soft" size="sm" />
              <UBadge v-else-if="l.withdrawn" :label="t('admin.i18n.withdrawnBadge')" color="warning" variant="soft" size="sm" />
              <UBadge v-else :label="t('admin.i18n.notPublic')" color="neutral" variant="outline" size="sm" />
              <p v-if="l.launched_at" class="mt-1 text-caption text-muted">{{ t('admin.i18n.launchedOn', { date: new Date(l.launched_at).toLocaleDateString('fr-FR') }) }}</p>
            </td>
            <td class="p-2">
              <USelect
                :model-value="l.strict ? 'strict' : 'fallback'"
                :items="[{ label: t('admin.i18n.modes.strict'), value: 'strict' }, { label: t('admin.i18n.modes.fallback'), value: 'fallback' }]"
                :disabled="!canManage || l.is_default"
                size="sm"
                class="w-32"
                :aria-label="t('admin.i18n.columns.mode')"
                @update:model-value="v => patch(l, { publish_mode: v as 'strict' | 'fallback' })"
              />
            </td>
            <td class="p-2">
              <USelect :model-value="l.fallback_code ?? 'none'" :items="fallbackItems(l)" :disabled="!canManage" size="sm" class="w-32" :aria-label="t('admin.i18n.columns.fallback')" @update:model-value="v => patch(l, { fallback_code: v === 'none' ? '' : String(v) })" />
            </td>
            <td class="p-2">
              <UInput :model-value="l.intl_locale" :disabled="!canManage" size="sm" class="w-24" dir="ltr" :aria-label="t('admin.i18n.columns.formats')" @change="(e: Event) => patch(l, { intl_locale: (e.target as HTMLInputElement).value })" />
            </td>
            <td class="p-2">
              <template v-if="!l.is_default && progress(l.code)">
                <p>{{ progress(l.code)!.published }} / {{ progress(l.code)!.total }}</p>
                <UProgress :model-value="progress(l.code)!.published" :max="progress(l.code)!.total" size="xs" class="w-24" />
              </template>
            </td>
            <td class="p-2">
              <div class="flex gap-1">
                <UButton icon="i-lucide-arrow-up" size="xs" color="neutral" variant="ghost" :disabled="!canManage" :aria-label="t('admin.i18n.moveUp')" @click="move(l, -1)" />
                <UButton icon="i-lucide-arrow-down" size="xs" color="neutral" variant="ghost" :disabled="!canManage" :aria-label="t('admin.i18n.moveDown')" @click="move(l, 1)" />
              </div>
            </td>
            <td class="p-2">
              <div v-if="!l.is_default && canManage" class="flex flex-wrap justify-end gap-1">
                <UButton v-if="!l.is_public && l.is_active" :label="t('admin.i18n.preview')" icon="i-lucide-eye" size="xs" color="neutral" variant="outline" :loading="busy === `preview:${l.code}`" :data-testid="`preview-${l.code}`" @click="preview(l)" />
                <UButton v-if="l.is_active" :label="t('admin.i18n.previewLinks')" icon="i-lucide-link" size="xs" color="neutral" variant="ghost" @click="openLinks(l)" />
                <UButton v-if="!l.is_public && l.is_active" :label="t('admin.i18n.launch')" icon="i-lucide-rocket" size="xs" :data-testid="`launch-${l.code}`" @click="openLaunch(l)" />
                <UButton v-if="l.is_public" :label="t('admin.i18n.withdraw')" icon="i-lucide-circle-off" size="xs" color="error" variant="ghost" :data-testid="`withdraw-${l.code}`" @click="withdrawing = l" />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="text-caption text-muted">{{ t('admin.i18n.languagesHelp') }}</p>

    <!-- Launch checklist -->
    <UModal :open="!!launching" :title="t('admin.i18n.launchTitle', { language: launching?.native_name ?? '' })" @update:open="v => { if (!v) launching = null }">
      <template #body>
        <div v-if="!checks" class="text-muted">{{ t('common.loading') }}</div>
        <ul v-else class="flex flex-col gap-3" data-testid="launch-checklist">
          <li v-for="c in checks" :key="c.key" class="flex gap-2" :data-testid="`check-${c.key}`">
            <UIcon :name="c.ok ? 'i-lucide-circle-check' : c.blocking ? 'i-lucide-circle-x' : 'i-lucide-triangle-alert'" class="mt-1 size-4 shrink-0" :class="c.ok ? 'text-success' : c.blocking ? 'text-error' : 'text-warning'" />
            <div class="min-w-0">
              <p class="font-medium">{{ t(`admin.i18n.checks.${c.key}`) }}<span v-if="!c.blocking" class="text-caption text-muted"> · {{ t('admin.i18n.warningOnly') }}</span></p>
              <ul v-if="!c.ok" class="mt-1 text-caption text-muted">
                <li v-for="(item, i) in c.items.slice(0, 8)" :key="i">{{ itemText(c, item) }}</li>
                <li v-if="c.items.length > 8">… {{ t('admin.i18n.andMore', { n: c.items.length - 8 }) }}</li>
              </ul>
            </div>
          </li>
          <li class="flex gap-2">
            <UIcon name="i-lucide-circle-check" class="mt-1 size-4 shrink-0 text-success" />
            <p class="font-medium">{{ t('admin.i18n.checks.ui_strings') }}</p>
          </li>
        </ul>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton :label="t('common.cancel')" color="neutral" variant="ghost" @click="launching = null" />
          <UButton :label="t('admin.i18n.launchConfirm')" icon="i-lucide-rocket" :disabled="!ready" :loading="busy === `launch:${launching?.code}`" data-testid="launch-confirm" @click="launch" />
        </div>
      </template>
    </UModal>

    <!-- Withdrawal -->
    <UModal :open="!!withdrawing" :title="t('admin.i18n.withdrawTitle', { language: withdrawing?.native_name ?? '' })" @update:open="v => { if (!v) withdrawing = null }">
      <template #body><p>{{ t('admin.i18n.withdrawText') }}</p></template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton :label="t('common.cancel')" color="neutral" variant="ghost" @click="withdrawing = null" />
          <UButton :label="t('admin.i18n.withdraw')" color="error" :loading="busy === `withdraw:${withdrawing?.code}`" data-testid="withdraw-confirm" @click="withdraw" />
        </div>
      </template>
    </UModal>

    <!-- Preview links -->
    <UModal :open="!!linksFor" :title="t('admin.i18n.previewLinksTitle', { language: linksFor?.native_name ?? '' })" @update:open="v => { if (!v) linksFor = null }">
      <template #body>
        <div class="flex flex-col gap-4">
          <p class="text-small text-muted">{{ t('admin.i18n.previewLinksHelp') }}</p>
          <div class="flex flex-wrap items-end gap-2">
            <UFormField :label="t('admin.i18n.linkLabel')" name="link-label" class="flex-1"><UInput v-model="newLink.label" class="w-full" :placeholder="t('admin.i18n.linkLabelPlaceholder')" /></UFormField>
            <UFormField :label="t('admin.i18n.linkDays')" name="link-days"><UInputNumber v-model="newLink.days" :min="1" :max="90" class="w-24" /></UFormField>
            <UButton :label="t('admin.i18n.createLink')" :loading="busy === 'link:create'" data-testid="create-link" @click="createLink" />
          </div>
          <UAlert v-if="created" color="success" variant="soft" :title="t('admin.i18n.linkCreated')" data-testid="created-link">
            <template #description>
              <div class="flex items-center gap-2">
                <code class="min-w-0 flex-1 truncate text-caption">{{ created }}</code>
                <UButton icon="i-lucide-copy" size="xs" color="neutral" variant="ghost" :aria-label="t('admin.i18n.copy')" @click="copy(created!)" />
              </div>
            </template>
          </UAlert>
          <ul class="flex flex-col divide-y divide-default text-small">
            <li v-for="link in links" :key="link.id" class="flex items-center justify-between gap-2 py-2">
              <div class="min-w-0">
                <p class="truncate font-medium">{{ link.label ?? '—' }}</p>
                <p class="text-caption text-muted">
                  {{ link.active ? t('admin.i18n.linkUntil', { date: new Date(link.expires_at).toLocaleDateString('fr-FR') }) : link.revoked_at ? t('admin.i18n.linkRevokedOn') : t('admin.i18n.linkExpired') }}
                  <template v-if="link.created_by"> · {{ link.created_by }}</template>
                </p>
              </div>
              <UButton v-if="link.active" :label="t('admin.i18n.revoke')" size="xs" color="error" variant="ghost" :loading="busy === `link:${link.id}`" @click="revoke(link)" />
            </li>
          </ul>
        </div>
      </template>
    </UModal>
  </div>
</template>
