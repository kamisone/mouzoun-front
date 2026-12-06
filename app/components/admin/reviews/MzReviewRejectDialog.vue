<script setup lang="ts">
import { REJECTION_REASONS, type RejectionReason } from '~/utils/reviews-admin-api'

/**
 * Rejecting (or unpublishing) a review: a reason from the fixed list, required, and a note to
 * the author, prefilled for the reason in the author's language and editable. The rule is
 * repeated: a review is never rejected because it is negative.
 */
const props = withDefaults(defineProps<{
  /** Language of the author (the note is written in it). */
  locale?: string
  /** Prefilled note per reason, in the author's language (from the review detail). */
  notes?: Partial<Record<RejectionReason, string>>
  /** Number of reviews (bulk). */
  count?: number
  /** A published review is taken offline. */
  unpublish?: boolean
  loading?: boolean
}>(), { locale: 'fr', notes: () => ({}), count: 1, unpublish: false, loading: false })
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ confirm: [value: { reason: RejectionReason, note: string | null }] }>()
const { t } = useI18n()

const reason = ref<RejectionReason | undefined>(undefined)
const note = ref('')
/** The note as last prefilled: replaced on a reason change only if staff did not edit it. */
let prefilled = ''

watch(open, (v) => {
  if (!v) return
  reason.value = undefined
  note.value = ''
  prefilled = ''
})
watch(reason, (r) => {
  if (!r) return
  if (note.value.trim() === '' || note.value === prefilled) {
    prefilled = props.notes[r] ?? ''
    note.value = prefilled
  }
})
const items = computed(() => REJECTION_REASONS.map(r => ({ value: r, label: t(`admin.reviews.reasons.${r}`) })))
const title = computed(() => (props.unpublish
  ? t('admin.reviews.reject.unpublishTitle')
  : props.count > 1 ? t('admin.reviews.reject.bulkTitle', { n: props.count }) : t('admin.reviews.reject.title')))

function confirm() {
  if (!reason.value) return
  emit('confirm', { reason: reason.value, note: note.value.trim() || null })
}
</script>

<template>
  <UModal v-model:open="open" :title="title" :dismissible="!props.loading">
    <template #body>
      <div class="flex flex-col gap-4" data-testid="reject-dialog">
        <UAlert color="warning" variant="subtle" icon="i-lucide-scale" :title="t('admin.reviews.reject.rule')" :description="t('admin.reviews.reject.ruleText')" />
        <UFormField :label="t('admin.reviews.reject.reason')" required>
          <USelect v-model="reason" :items="items" :placeholder="t('admin.reviews.reject.choose')" class="w-full" data-testid="reject-reason" />
        </UFormField>
        <p v-if="reason" class="text-small text-muted">{{ t(`admin.reviews.reasonHints.${reason}`) }}</p>
        <UFormField :label="t('admin.reviews.reject.note')" :help="t('admin.reviews.reject.noteHelp', { locale: props.locale.toUpperCase() })">
          <UTextarea v-model="note" :rows="5" :maxlength="2000" autoresize class="w-full" :dir="props.locale === 'ar' ? 'rtl' : 'auto'" data-testid="reject-note" />
        </UFormField>
        <p class="text-small text-muted">{{ props.unpublish ? t('admin.reviews.reject.unpublishEmail') : t('admin.reviews.reject.email') }}</p>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap justify-end gap-2">
        <UButton :label="t('common.cancel')" color="neutral" variant="ghost" :disabled="props.loading" @click="open = false" />
        <UButton
          :label="props.unpublish ? t('admin.reviews.actions.unpublish') : t('admin.reviews.actions.reject')"
          color="error"
          :disabled="!reason"
          :loading="props.loading"
          data-testid="reject-confirm"
          @click="confirm"
        />
      </div>
    </template>
  </UModal>
</template>
