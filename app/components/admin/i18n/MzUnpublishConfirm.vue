<script setup lang="ts">
import type { MissingField } from '~/utils/i18n-admin-api'

/**
 * The save would leave published strict-language translations incomplete: confirm taking those
 * languages offline in the same save ("Cette modification retire … de la version allemande.
 * Continuer ?"), or cancel and complete them first.
 */
const props = defineProps<{ locales: { locale: string, missing: MissingField[] }[], busy?: boolean }>()
const emit = defineEmits<{ confirm: [], cancel: [] }>()
const { t, locale } = useI18n()
const names = computed(() => {
  const dn = new Intl.DisplayNames([locale.value], { type: 'language' })
  return props.locales.map(l => dn.of(l.locale) ?? l.locale).join(', ')
})
</script>

<template>
  <UAlert color="warning" variant="soft" icon="i-lucide-languages" :title="t('admin.i18n.wouldUnpublish', { languages: names })" data-testid="would-unpublish">
    <template #description>
      <ul class="mt-1 text-small">
        <li v-for="l in props.locales" :key="l.locale">
          <span class="font-medium uppercase">{{ l.locale }}</span> : {{ l.missing.map(m => m.label).join(', ') }}
        </li>
      </ul>
    </template>
    <template #actions>
      <UButton :label="t('admin.i18n.unpublishAndSave')" color="warning" size="sm" :loading="props.busy" data-testid="confirm-unpublish" @click="emit('confirm')" />
      <UButton :label="t('common.cancel')" color="neutral" variant="ghost" size="sm" @click="emit('cancel')" />
    </template>
  </UAlert>
</template>
