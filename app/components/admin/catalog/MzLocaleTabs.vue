<script setup lang="ts">
import type { CatalogLocale } from '~/utils/catalog-admin-api'
import type { LocaleStatus } from '~/utils/i18n-admin-api'

/**
 * One tab per editable language (`useAdminLocales`), the default one marked required. Markers:
 * - `errors`: the API refused fields of that language;
 * - with `status` (`GET /admin/i18n/{entity}/{id}/status`): ✓ complete, "N manquants" (red in a
 *   strict language, grey in a fallback one), "Publié" / "Non publié" in strict languages,
 *   "fr modifié" when the default language changed since the publication;
 * - otherwise `missing`: the languages without a name.
 * Under the tabs, the missing fields of the active language (a click focuses the field: the
 * fields carry `data-i18n-field`), and, in another language than the default one, the
 * `reference` texts of the default language with "Copier depuis le français" (`copy`).
 */
const props = withDefaults(defineProps<{
  missing?: CatalogLocale[]
  errors?: CatalogLocale[]
  status?: LocaleStatus[] | null
  /** Default-language texts shown in the other tabs. */
  reference?: { label: string, value: string, html?: boolean }[]
}>(), { missing: () => [], errors: () => [], status: null, reference: () => [] })
const emit = defineEmits<{ copy: [locale: string] }>()
const active = defineModel<CatalogLocale>({ default: 'fr' })
const { t } = useI18n()
const { active: locales, defaultCode, dir } = useAdminLocales()
const showSource = useShowSourceText()
const root = ref<HTMLElement | null>(null)

const statusOf = (code: string) => props.status?.find(s => s.locale === code)
function badge(code: string) {
  if (props.errors.includes(code)) return { label: t('admin.catalog.error'), color: 'error' as const, variant: 'soft' as const }
  const s = statusOf(code)
  if (s) {
    if (!s.complete) return { label: t('admin.i18n.missingCount', { n: s.missing.length }, s.missing.length), color: s.strict ? 'error' as const : 'neutral' as const, variant: 'soft' as const }
    if (s.strict && s.source_changed) return { label: t('admin.i18n.sourceChanged', { code: defaultCode.value }), color: 'warning' as const, variant: 'soft' as const }
    if (s.strict) return s.published
      ? { label: t('admin.i18n.published'), color: 'success' as const, variant: 'soft' as const }
      : { label: t('admin.i18n.unpublished'), color: 'neutral' as const, variant: 'outline' as const }
    return undefined
  }
  return props.missing.includes(code) ? { label: t('admin.catalog.missing'), color: 'warning' as const, variant: 'soft' as const } : undefined
}
const items = computed(() => locales.value.map(l => ({
  value: l.code,
  label: `${l.code.toUpperCase()}${l.is_default ? ' *' : statusOf(l.code)?.complete ? ' ✓' : ''}`,
  badge: badge(l.code),
  slot: 'locale' as const,
})))
const activeMissing = computed(() => statusOf(active.value)?.missing ?? [])

/** Focuses the field of a missing path (`translations.es.short_description` → `short_description`). */
function focus(path: string) {
  const field = path.split('.').at(-1) ?? path
  const el = root.value?.querySelector<HTMLElement>(`[data-i18n-field="${field}"]`)
  if (!el) return
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  el.querySelector<HTMLElement>('input, textarea, [contenteditable="true"]')?.focus()
}
defineExpose({ focus })
</script>

<template>
  <div ref="root">
    <UTabs v-model="active" :items="items" variant="link" :content="false" class="w-full" data-testid="locale-tabs" />
    <div v-if="activeMissing.length" class="mt-3 rounded-md bg-error/5 px-3 py-2 text-small" data-testid="locale-missing">
      <p class="font-medium">{{ t('admin.i18n.missingTitle') }}</p>
      <ul class="mt-1 flex flex-wrap gap-x-3 gap-y-1">
        <li v-for="m in activeMissing" :key="m.path">
          <button type="button" class="text-error underline-offset-2 hover:underline" @click="focus(m.path)">{{ m.label }}</button>
        </li>
      </ul>
    </div>
    <div v-if="active !== defaultCode && props.reference.some(r => r.value?.trim())" class="mt-3 rounded-md border border-dashed border-default bg-muted/40 px-3 py-2 text-small" data-testid="locale-reference">
      <div class="flex items-center justify-between gap-2">
        <UButton
          :label="showSource ? t('admin.i18n.hideSource', { code: defaultCode.toUpperCase() }) : t('admin.i18n.showSource', { code: defaultCode.toUpperCase() })"
          :icon="showSource ? 'i-lucide-eye-off' : 'i-lucide-eye'"
          color="neutral"
          variant="link"
          size="xs"
          class="px-0"
          @click="showSource = !showSource"
        />
        <UButton :label="t('admin.i18n.copyAll', { code: defaultCode.toUpperCase() })" icon="i-lucide-copy" color="neutral" variant="ghost" size="xs" data-testid="copy-from-default" @click="emit('copy', active)" />
      </div>
      <dl v-if="showSource" :lang="defaultCode" class="mt-2 grid gap-2">
        <template v-for="r in props.reference.filter(x => x.value?.trim())" :key="r.label">
          <dt class="text-caption font-medium text-dimmed">{{ r.label }}</dt>
          <!-- eslint-disable-next-line vue/no-v-html -- the API's sanitised rich text -->
          <dd v-if="r.html" class="prose-sm text-muted" v-html="r.value" />
          <dd v-else class="whitespace-pre-line text-muted">{{ r.value }}</dd>
        </template>
      </dl>
    </div>
    <div :dir="dir(active)" :lang="active" class="pt-4">
      <slot :locale="active" />
    </div>
  </div>
</template>
