<script setup lang="ts">
/**
 * One text in every editable language (one tab each, `useAdminLocales`), v-model
 * `{ fr, en, ar, es, de… }` — the shape of `x_translations` in the API. Right-to-left languages
 * get a right-to-left field; tabs mark missing languages. In another language than the default
 * one, the default language's text is shown above the field (toggle "Afficher le français",
 * remembered) with a "Copier" button.
 */
type Values = Partial<Record<string, string>>

const props = withDefaults(defineProps<{
  label?: string
  multiline?: boolean
  rows?: number
  /** Languages that must be filled (others may fall back to French). */
  requiredLocales?: string[]
  placeholder?: string
  disabled?: boolean
}>(), { label: undefined, multiline: false, rows: 4, requiredLocales: undefined, placeholder: undefined, disabled: false })

const model = defineModel<Values>({ default: () => ({}) })
const { t } = useI18n()
const { size } = useDensity()
const { active: locales, defaultCode } = useAdminLocales()
const active = ref<string>(defaultCode.value)
const uid = useId()
const showSource = useShowSourceText()

const required = computed(() => props.requiredLocales ?? [defaultCode.value])
const tabs = computed(() =>
  locales.value.map(l => ({
    value: l.code,
    label: l.code.toUpperCase(),
    missing: !model.value[l.code]?.trim(),
    required: required.value.includes(l.code),
    dir: (l.is_rtl ? 'rtl' : 'ltr') as 'ltr' | 'rtl',
    lang: l.code,
    name: l.native_name,
  })),
)
const source = computed(() => model.value[defaultCode.value]?.trim() ?? '')

function update(code: string, value: string | number) {
  model.value = { ...model.value, [code]: String(value) }
}
</script>

<template>
  <div class="flex flex-col gap-2" data-testid="mz-translatable-input">
    <UTabs
      v-model="active"
      :items="tabs.map(tab => ({ value: tab.value, label: tab.label, slot: 'item' as const }))"
      :content="false"
      variant="link"
      :size="size"
      :aria-label="props.label ?? t('forms.translations')"
    >
      <template #trailing="{ item }">
        <span
          v-if="tabs.find(tab => tab.value === item.value)?.missing"
          class="size-1.5 rounded-full"
          :class="tabs.find(tab => tab.value === item.value)?.required ? 'bg-error' : 'bg-warning'"
          :title="t('forms.missingTranslation')"
        >
          <span class="sr-only">{{ t('forms.missingTranslation') }}</span>
        </span>
      </template>
    </UTabs>
    <MzSourceText
      v-if="active !== defaultCode && source"
      v-model:shown="showSource"
      :text="source"
      :locale="defaultCode"
      :disabled="props.disabled"
      @copy="update(active, source)"
    />
    <template v-for="tab in tabs" :key="tab.value">
      <div v-show="active === tab.value">
        <UTextarea
          v-if="props.multiline"
          :id="`${uid}-${tab.value}`"
          :model-value="model[tab.value] ?? ''"
          :rows="props.rows"
          :dir="tab.dir"
          :lang="tab.lang"
          :placeholder="props.placeholder"
          :disabled="props.disabled"
          :size="size"
          :aria-label="`${props.label ?? t('forms.translations')} (${tab.name})`"
          :required="tab.required"
          class="w-full"
          autoresize
          @update:model-value="v => update(tab.value, v)"
        />
        <UInput
          v-else
          :id="`${uid}-${tab.value}`"
          :model-value="model[tab.value] ?? ''"
          :dir="tab.dir"
          :lang="tab.lang"
          :placeholder="props.placeholder"
          :disabled="props.disabled"
          :size="size"
          :aria-label="`${props.label ?? t('forms.translations')} (${tab.name})`"
          :required="tab.required"
          class="w-full"
          @update:model-value="v => update(tab.value, v)"
        />
      </div>
    </template>
  </div>
</template>
