<script setup lang="ts">
import type { MediaTag } from '~/utils/media-admin-api'

/**
 * The shared tags (one "coucher de soleil" for products and photos): search, pick several,
 * "Créer le tag" when nothing matches.
 */
const props = withDefaults(defineProps<{ label?: string, disabled?: boolean }>(), { label: undefined, disabled: false })
const model = defineModel<MediaTag[]>({ default: () => [] })
const { t } = useI18n()
const api = useAdminApi()
const search = ref('')
const options = ref<MediaTag[]>([])
const loading = ref(false)

const load = useDebounceFn(async (q: string) => {
  loading.value = true
  try {
    options.value = (await api.library.tags(q || undefined)).data
  }
  finally {
    loading.value = false
  }
}, 200)
watch(search, q => load(q), { immediate: true })

const items = computed(() => {
  const all = new Map<string, MediaTag>()
  for (const tag of [...model.value, ...options.value]) all.set(tag.id, tag)
  return [...all.values()].map(tag => ({ label: tag.name, value: tag.id }))
})
const selected = computed({
  get: () => model.value.map(tag => tag.id),
  set: (ids: string[]) => {
    const known = new Map([...model.value, ...options.value].map(tag => [tag.id, tag]))
    model.value = ids.map(id => known.get(id)).filter((tag): tag is MediaTag => !!tag)
  },
})

async function create(name: string) {
  const tag = await api.library.createTag(name)
  options.value = [tag, ...options.value]
  model.value = [...model.value, tag]
  search.value = ''
}
</script>

<template>
  <USelectMenu
    v-model="selected"
    v-model:search-term="search"
    :items="items"
    value-key="value"
    multiple
    :loading="loading"
    :disabled="props.disabled"
    :create-item="{ position: 'bottom', when: 'empty' }"
    :placeholder="props.label ?? t('admin.media.tags.placeholder')"
    :aria-label="props.label ?? t('admin.media.tags.label')"
    :ignore-filter="true"
    class="w-full"
    data-testid="tag-input"
    @create="create"
  >
    <template #create-item-label="{ item }">
      {{ t('admin.media.tags.create', { name: item }) }}
    </template>
  </USelectMenu>
</template>
