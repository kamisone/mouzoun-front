<script setup lang="ts">
import { normaliseUtm, utmLink } from '~/utils/utm'

/**
 * "Créer un lien de campagne": a page address and the campaign fields → the link with the right
 * `utm_*` parameters, copied in one click, and its QR code (drawn in the browser; downloadable
 * as SVG for flyers). Values are normalised (lower case, dashes) so reports group them.
 */
const props = withDefaults(defineProps<{ site?: string }>(), { site: '' })
const { t } = useI18n()
const toast = useToast()
const url = ref(props.site)
const source = ref('')
const medium = ref('')
const campaign = ref('')
const content = ref('')
const MEDIUMS = ['social', 'email', 'qr', 'cpc', 'referral', 'print']

const link = computed(() => utmLink(url.value, { source: source.value, medium: medium.value, campaign: campaign.value, content: content.value }))
const ready = computed(() => !!link.value && !!normaliseUtm(source.value) && !!normaliseUtm(medium.value) && !!normaliseUtm(campaign.value))
const qr = ref<HTMLElement | null>(null)

async function copy() {
  if (!link.value) return
  await navigator.clipboard?.writeText(link.value).catch(() => {})
  toast.add({ title: t('admin.analytics.utm.copied'), color: 'success' })
}
function download() {
  const svg = qr.value?.querySelector('svg')
  if (!svg) return
  const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `qr-${normaliseUtm(campaign.value) || 'campagne'}.svg`
  a.click()
  URL.revokeObjectURL(a.href)
}
</script>

<template>
  <UCard>
    <template #header>
      <h2 class="font-medium text-highlighted">{{ t('admin.analytics.utm.title') }}</h2>
      <p class="text-small text-muted">{{ t('admin.analytics.utm.help') }}</p>
    </template>
    <div class="grid gap-6 lg:grid-cols-[1fr_16rem]">
      <div class="grid gap-3 sm:grid-cols-2" data-testid="utm-builder">
        <UFormField :label="t('admin.analytics.utm.url')" name="url" class="sm:col-span-2" :error="url && !link ? t('admin.analytics.utm.invalid') : undefined">
          <UInput v-model="url" type="url" class="w-full" placeholder="https://" data-testid="utm-url" />
        </UFormField>
        <UFormField :label="t('admin.analytics.utm.source')" :help="t('admin.analytics.utm.sourceHelp')" name="source" required>
          <UInput v-model="source" class="w-full" data-testid="utm-source" />
        </UFormField>
        <UFormField :label="t('admin.analytics.utm.medium')" :help="t('admin.analytics.utm.mediumHelp')" name="medium" required>
          <UInput v-model="medium" class="w-full" list="utm-mediums" data-testid="utm-medium" />
          <datalist id="utm-mediums"><option v-for="m in MEDIUMS" :key="m" :value="m" /></datalist>
        </UFormField>
        <UFormField :label="t('admin.analytics.utm.campaign')" :help="t('admin.analytics.utm.campaignHelp')" name="campaign" required>
          <UInput v-model="campaign" class="w-full" data-testid="utm-campaign" />
        </UFormField>
        <UFormField :label="t('admin.analytics.utm.content')" name="content">
          <UInput v-model="content" class="w-full" />
        </UFormField>
        <UFormField :label="t('admin.analytics.utm.result')" name="result" class="sm:col-span-2">
          <div class="flex gap-2">
            <UInput :model-value="ready ? link! : ''" readonly class="w-full font-mono" :placeholder="t('admin.analytics.utm.incomplete')" data-testid="utm-result" />
            <UButton icon="i-lucide-copy" :label="t('admin.analytics.utm.copy')" :disabled="!ready" @click="copy" />
          </div>
        </UFormField>
      </div>
      <div v-if="ready" ref="qr" class="flex flex-col items-center gap-2" data-testid="utm-qr">
        <MzQrCode :value="link!" :label="t('admin.analytics.utm.qr')" />
        <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-download" :label="t('admin.analytics.utm.download')" @click="download" />
      </div>
    </div>
  </UCard>
</template>
