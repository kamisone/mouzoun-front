<script setup lang="ts">
/** Thin bar on pages shown through a language preview link (not public yet, not indexed). */
const preview = useState<string | null>('locale-preview', () => null)
const { t, locale } = useI18n()
</script>

<template>
  <div v-if="preview && preview === locale" class="bg-inverted px-4 py-2 text-center text-small text-inverted" role="status" data-testid="locale-preview-banner">
    {{ t('locale.previewBanner') }}
  </div>
</template>
