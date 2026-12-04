<script setup lang="ts">
import type { I18nEntity, LocaleStatus } from '~/utils/i18n-admin-api'
import { apiError } from '~/utils/catalog-admin-api'

/**
 * "Langues" block of a routable editor (stays, activities, packages, extras, shop products,
 * categories): one row per strict language with its state (Publié, Complet non publié,
 * N champs manquants, fr modifié) and its action: "Publier en espagnol", "Retirer de l'allemand",
 * "Marquer comme revu". The API enforces the rules (complete, live in the default language,
 * permission as for the default language); refusals list the missing fields.
 */
const props = withDefaults(defineProps<{
  entity: I18nEntity
  id: string
  status: LocaleStatus[] | null
  canWrite: boolean
  /** Live in the default language (a strict language can only follow). */
  live: boolean
  /** Unsaved changes: publish after saving. */
  dirty?: boolean
}>(), { dirty: false })
const emit = defineEmits<{ 'update:status': [status: LocaleStatus[]] }>()
const { t, locale: uiLocale } = useI18n()
const api = useAdminApi()
const toast = useToast()
const { defaultCode } = useAdminLocales()
const busy = ref<string | null>(null)

const strict = computed(() => (props.status ?? []).filter(s => s.strict))
const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames([uiLocale.value], { type: 'language' }).of(code) ?? code
  }
  catch {
    return code
  }
}
function state(s: LocaleStatus) {
  if (s.published && s.source_changed) return { label: t('admin.i18n.sourceChanged', { code: defaultCode.value }), color: 'warning' as const }
  if (s.published) return { label: t('admin.i18n.published'), color: 'success' as const }
  if (s.complete) return { label: t('admin.i18n.completeUnpublished'), color: 'neutral' as const }
  return { label: t('admin.i18n.missingCount', { n: s.missing.length }, s.missing.length), color: 'error' as const }
}

async function act(s: LocaleStatus, action: 'publish' | 'unpublish' | 'markReviewed') {
  if (props.dirty) {
    toast.add({ title: t('admin.catalog.saveFirst'), color: 'warning' })
    return
  }
  busy.value = `${s.locale}:${action}`
  try {
    const out = await api.i18n[action](props.entity, props.id, s.locale)
    emit('update:status', out.data)
    toast.add({ title: t(`admin.i18n.done.${action}`, { language: languageName(s.locale) }), color: 'success' })
  }
  catch (e) {
    const er = apiError(e)
    const missing = (er.details?.missing as { label: string }[] | undefined)?.map(m => m.label).join(', ')
    toast.add({ title: t(`admin.i18n.errors.${er.code ?? 'generic'}`), description: missing, color: 'error' })
  }
  finally {
    busy.value = null
  }
}
</script>

<template>
  <section v-if="strict.length" class="flex flex-col gap-3 rounded-md border border-default p-4" data-testid="locale-publication">
    <h2 class="text-small font-medium">{{ t('admin.i18n.publicationTitle') }}</h2>
    <p v-if="!props.live" class="text-caption text-muted">{{ t('admin.i18n.publishDefaultFirst', { code: defaultCode.toUpperCase() }) }}</p>
    <div v-for="s in strict" :key="s.locale" class="flex flex-col gap-2 border-t border-default pt-3 first:border-t-0 first:pt-0" :data-testid="`locale-publication-${s.locale}`">
      <div class="flex items-center justify-between gap-2">
        <span class="text-small font-medium">{{ languageName(s.locale) }}</span>
        <UBadge :label="state(s).label" :color="state(s).color" variant="soft" size="sm" />
      </div>
      <div v-if="props.canWrite" class="flex flex-wrap gap-2">
        <UButton
          v-if="!s.published"
          :label="t('admin.i18n.publishIn', { language: languageName(s.locale) })"
          size="xs"
          :disabled="!s.complete || !props.live"
          :loading="busy === `${s.locale}:publish`"
          :data-testid="`publish-${s.locale}`"
          @click="act(s, 'publish')"
        />
        <UButton
          v-else
          :label="t('admin.i18n.unpublishFrom', { language: languageName(s.locale) })"
          size="xs"
          color="neutral"
          variant="outline"
          :loading="busy === `${s.locale}:unpublish`"
          :data-testid="`unpublish-${s.locale}`"
          @click="act(s, 'unpublish')"
        />
        <UButton
          v-if="s.source_changed"
          :label="t('admin.i18n.markReviewed')"
          size="xs"
          color="neutral"
          variant="ghost"
          :loading="busy === `${s.locale}:markReviewed`"
          @click="act(s, 'markReviewed')"
        />
      </div>
    </div>
  </section>
</template>
