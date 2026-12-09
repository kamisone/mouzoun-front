<script setup lang="ts">
/** A report that could not load: no permission (403) or another error. */
const props = defineProps<{ error: unknown }>()
const { t } = useI18n()
const forbidden = computed(() => (props.error as { statusCode?: number } | null)?.statusCode === 403)
</script>

<template>
  <UAlert
    v-if="props.error"
    :color="forbidden ? 'warning' : 'error'"
    variant="subtle"
    :icon="forbidden ? 'i-lucide-lock' : 'i-lucide-circle-alert'"
    :title="forbidden ? t('admin.analytics.forbidden') : t('admin.analytics.loadError')"
  />
</template>
