<script setup lang="ts">
import type { QueueItem } from '~/composables/useUploadQueue'
import { formatBytes } from '~/utils/media-admin-api'

/**
 * The upload queue (bottom corner of the admin, on every page): each file with its progress,
 * processing, ready or failed, with Annuler, Réessayer, and for a file already in the library
 * "Utiliser l'existant" (default) or "Téléverser quand même". Collapsible.
 */
const { t, locale } = useI18n()
const queue = useUploadQueue()
const items = computed(() => queue.items.value)
// Above the editors' save bars (bottom of the page); folded once nothing is left to do.
watch(() => queue.active.value, (n, before) => {
  if (n === 0 && before > 0) queue.open.value = false
})

const icon = (i: QueueItem) => ({
  waiting: 'i-lucide-clock',
  uploading: 'i-lucide-upload',
  processing: 'i-lucide-loader-circle',
  ready: 'i-lucide-circle-check',
  failed: 'i-lucide-triangle-alert',
  duplicate: 'i-lucide-copy',
  cancelled: 'i-lucide-circle-slash',
}[i.state])
</script>

<template>
  <section
    v-if="items.length"
    class="fixed bottom-24 end-4 z-50 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-sm border border-default bg-default shadow-lg"
    :aria-label="t('admin.media.queue.title')"
    data-testid="upload-queue"
  >
    <header class="flex items-center gap-2 border-b border-default px-3 py-2">
      <p class="flex-1 text-small font-medium">
        {{ queue.active.value ? t('admin.media.queue.active', { n: queue.active.value }) : t('admin.media.queue.done') }}
      </p>
      <UButton v-if="!queue.active.value" size="xs" color="neutral" variant="ghost" :label="t('admin.media.queue.clear')" @click="queue.clearFinished()" />
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        :icon="queue.open.value ? 'i-lucide-chevron-down' : 'i-lucide-chevron-up'"
        :aria-label="queue.open.value ? t('admin.media.queue.collapse') : t('admin.media.queue.expand')"
        :aria-expanded="queue.open.value"
        @click="queue.open.value = !queue.open.value"
      />
    </header>
    <ul v-show="queue.open.value" class="max-h-80 divide-y divide-default overflow-y-auto" aria-live="polite">
      <li v-for="i in items" :key="i.key" class="flex flex-col gap-1 px-3 py-2 text-small" :data-testid="`queue-${i.name}`" :data-state="i.state">
        <div class="flex items-center gap-2">
          <UIcon :name="icon(i)" class="size-4 shrink-0" :class="[i.state === 'processing' && 'animate-spin', i.state === 'failed' && 'text-error', i.state === 'ready' && 'text-success']" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate">{{ i.name }}</span>
          <span class="text-caption text-muted">{{ formatBytes(i.size, locale) }}</span>
          <UButton v-if="['waiting', 'uploading'].includes(i.state)" size="xs" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('admin.media.queue.cancel', { name: i.name })" @click="queue.cancel(i.key)" />
        </div>
        <UProgress v-if="i.state === 'uploading'" :model-value="i.progress" size="xs" :aria-label="t('admin.media.queue.progress', { name: i.name })" />
        <p class="text-caption" :class="i.state === 'failed' ? 'text-error' : 'text-muted'">
          {{ i.state === 'failed' ? i.error : t(`admin.media.queue.state.${i.state}`) }}
        </p>
        <div v-if="i.state === 'duplicate'" class="flex flex-wrap gap-2">
          <UButton size="xs" :label="t('admin.media.queue.useExisting')" autofocus data-testid="queue-use-existing" @click="queue.useExisting(i.key)" />
          <UButton size="xs" color="neutral" variant="outline" :label="t('admin.media.queue.uploadAnyway')" @click="queue.uploadAnyway(i.key)" />
        </div>
        <div v-else-if="i.state === 'failed'" class="flex gap-2">
          <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-rotate-ccw" :label="t('admin.media.queue.retry')" @click="queue.retry(i.key)" />
        </div>
      </li>
    </ul>
  </section>
</template>
