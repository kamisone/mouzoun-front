<script setup lang="ts">
/**
 * The default language's text, read-only, above a field being translated, with "Copier" (the
 * editor overwrites the copy; the Traductions screen lists texts identical to the French ones).
 * Rich text is shown rendered.
 */
const props = withDefaults(defineProps<{ text: string, locale: string, html?: boolean, disabled?: boolean }>(), { html: false, disabled: false })
const shown = defineModel<boolean>('shown', { default: true })
const emit = defineEmits<{ copy: [] }>()
const { t } = useI18n()
</script>

<template>
  <div class="rounded-md border border-dashed border-default bg-muted/40 px-3 py-2 text-small" data-testid="source-text">
    <div class="flex items-center justify-between gap-2">
      <UButton
        :label="shown ? t('admin.i18n.hideSource', { code: props.locale.toUpperCase() }) : t('admin.i18n.showSource', { code: props.locale.toUpperCase() })"
        :icon="shown ? 'i-lucide-eye-off' : 'i-lucide-eye'"
        color="neutral"
        variant="link"
        size="xs"
        class="px-0"
        @click="shown = !shown"
      />
      <UButton
        :label="t('admin.i18n.copy')"
        icon="i-lucide-copy"
        color="neutral"
        variant="ghost"
        size="xs"
        :disabled="props.disabled"
        data-testid="copy-source"
        @click="emit('copy')"
      />
    </div>
    <template v-if="shown">
      <!-- eslint-disable-next-line vue/no-v-html -- the API's sanitised rich text -->
      <div v-if="props.html" :lang="props.locale" class="prose-sm mt-1 text-muted" v-html="props.text" />
      <p v-else :lang="props.locale" class="mt-1 whitespace-pre-line text-muted">{{ props.text }}</p>
    </template>
  </div>
</template>
