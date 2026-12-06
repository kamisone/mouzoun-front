<script setup lang="ts">
import type { ReportReason } from '~/utils/review-types'

/** "Signaler cet avis": reason, optional details and email. The team handles it in the admin. */
const props = defineProps<{ reviewId: string | null }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const api = useReviewsApi()
const captcha = useCaptcha()
const toast = useToast()
const reasons: ReportReason[] = ['fake', 'offensive', 'personal_data', 'other']
const reason = ref<ReportReason>('fake')
const details = ref('')
const email = ref('')
const sending = ref(false)

async function send() {
  if (!props.reviewId) return
  sending.value = true
  try {
    const captchaToken = await captcha.token('review-report-captcha')
    await api.report(props.reviewId, { reason: reason.value, details: details.value, email: email.value || null, captcha_token: captchaToken })
    toast.add({ title: t('reviews.report.sent'), icon: 'i-lucide-check', color: 'success' })
    open.value = false
    details.value = ''
    email.value = ''
  }
  catch {
    toast.add({ title: t('reviews.report.failed'), icon: 'i-lucide-alert-triangle', color: 'error' })
  }
  finally {
    sending.value = false
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="t('reviews.report.title')" :description="t('reviews.report.intro')">
    <template #body>
      <form id="review-report-form" class="flex flex-col gap-4" @submit.prevent="send">
        <URadioGroup v-model="reason" :legend="t('reviews.report.reason')" :items="reasons.map(r => ({ value: r, label: t(`reviews.report.reasons.${r}`) }))" />
        <UFormField :label="t('reviews.report.details')">
          <UTextarea v-model="details" :maxlength="2000" :rows="4" class="w-full" />
        </UFormField>
        <UFormField :label="t('reviews.report.email')">
          <UInput v-model="email" type="email" autocomplete="email" class="w-full" />
        </UFormField>
        <div id="review-report-captcha" />
      </form>
    </template>
    <template #footer>
      <UButton type="submit" form="review-report-form" :loading="sending" :label="t('reviews.report.send')" />
    </template>
  </UModal>
</template>
