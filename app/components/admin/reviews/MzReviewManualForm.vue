<script setup lang="ts">
import type { ManualReviewInput } from '~/utils/reviews-admin-api'
import { apiErrorDetails } from '~/composables/useBookingApi'

/**
 * "Ajouter un avis": a review collected on site (guest book, card). It is shown "Avis recueilli
 * sur place", waits for moderation like any other, and needs the guest's agreement to publish.
 * A booking reference (staff with `bookings.read`) makes it "Vérifié".
 */
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ created: [id: string] }>()
const { t } = useI18n()
const toast = useToast()
const admin = useAdminApi()
const { user } = useAuth()

const blank = (): ManualReviewInput => ({
  product_id: null,
  display_name: '',
  country: null,
  locale: 'fr',
  rating: null,
  title: null,
  body: '',
  traveller_type: null,
  experience_date: null,
  booking_reference: null,
  consent: false,
})
const form = reactive<ManualReviewInput>(blank())
const errors = ref<Record<string, string>>({})
const saving = ref(false)
watch(open, (v) => {
  if (v) {
    Object.assign(form, blank())
    errors.value = {}
  }
})

const canReadBookings = computed(() => user.value?.permissions.includes('bookings.read') ?? false)
const products = ref<{ value: string, label: string }[]>([])
onMounted(async () => {
  if (!user.value?.permissions.includes('products.read')) return
  const kinds = ['stays', 'activities', 'packages'] as const
  const lists = await Promise.all(kinds.map(k => admin.catalog.list(k).catch(() => ({ data: [] }))))
  products.value = lists.flatMap(l => l.data.map(p => ({ value: p.id, label: p.name })))
})
const subjects = computed(() => [{ value: 'camp', label: t('admin.reviews.subject.camp') }, ...products.value])
const { codes: localeCodes } = useAdminLocales()
const locales = computed(() => localeCodes.value.map(l => ({ value: l, label: l.toUpperCase() })))
const travellers = ['solo', 'couple', 'family', 'friends', 'group', 'business'].map(v => ({ value: v, label: t(`reviews.traveller.${v}`) }))

async function submit() {
  errors.value = {}
  saving.value = true
  try {
    const out = await admin.reviews.create({
      ...form,
      title: form.title?.trim() || null,
      country: form.country?.trim().toUpperCase() || null,
      booking_reference: form.booking_reference?.trim() || null,
    })
    toast.add({ title: t('admin.reviews.manual.created'), color: 'success' })
    open.value = false
    emit('created', out.id)
  }
  catch (e) {
    errors.value = apiErrorDetails<{ fields?: Record<string, string> }>(e)?.fields ?? {}
    toast.add({ title: Object.keys(errors.value).length ? t('admin.reviews.errors.invalid_fields') : t('admin.reviews.errors.generic'), color: 'error' })
  }
  finally {
    saving.value = false
  }
}
const err = (f: string) => (errors.value[f] ? t('admin.reviews.manual.fieldError', { code: errors.value[f] }) : undefined)
</script>

<template>
  <MzFormDrawer v-model:open="open" :title="t('admin.reviews.manual.title')" :description="t('admin.reviews.manual.description')" form-id="manual-review" :loading="saving">
    <form id="manual-review" class="flex flex-col gap-4" data-testid="manual-review" @submit.prevent="submit">
      <UFormField :label="t('admin.reviews.manual.subject')" :error="err('product_id')">
        <USelect :model-value="form.product_id ?? 'camp'" :items="subjects" class="w-full" @update:model-value="v => form.product_id = v === 'camp' ? null : String(v)" />
      </UFormField>
      <div class="grid gap-4 sm:grid-cols-2">
        <UFormField :label="t('admin.reviews.manual.displayName')" :help="t('admin.reviews.manual.displayNameHelp')" required :error="err('display_name')">
          <UInput v-model="form.display_name" :maxlength="60" class="w-full" />
        </UFormField>
        <UFormField :label="t('admin.reviews.manual.country')" :error="err('country')">
          <UInput :model-value="form.country ?? ''" :maxlength="2" placeholder="FR" class="w-full" @update:model-value="v => form.country = String(v) || null" />
        </UFormField>
        <UFormField :label="t('admin.reviews.manual.locale')" required :error="err('locale')">
          <USelect v-model="form.locale" :items="locales" class="w-full" />
        </UFormField>
        <MzStarInput v-model="form.rating" :label="t('admin.reviews.manual.rating')" required :error="err('rating')" />
      </div>
      <UFormField :label="t('admin.reviews.manual.reviewTitle')" :error="err('title')">
        <UInput :model-value="form.title ?? ''" :maxlength="120" class="w-full" @update:model-value="v => form.title = String(v) || null" />
      </UFormField>
      <UFormField :label="t('admin.reviews.manual.body')" :help="t('admin.reviews.manual.bodyHelp')" :error="err('body')">
        <UTextarea v-model="form.body" :rows="5" :maxlength="5000" autoresize class="w-full" :dir="form.locale === 'ar' ? 'rtl' : 'auto'" />
      </UFormField>
      <div class="grid gap-4 sm:grid-cols-2">
        <UFormField :label="t('reviews.traveller.label')" :error="err('traveller_type')">
          <USelect :model-value="form.traveller_type ?? undefined" :items="travellers" :placeholder="t('admin.reviews.manual.optional')" class="w-full" @update:model-value="v => form.traveller_type = String(v)" />
        </UFormField>
        <UFormField :label="t('admin.reviews.manual.experienceDate')" :error="err('experience_date')">
          <UInput type="date" :model-value="form.experience_date ?? ''" class="w-full" @update:model-value="v => form.experience_date = String(v) || null" />
        </UFormField>
      </div>
      <UFormField v-if="canReadBookings" :label="t('admin.reviews.manual.booking')" :help="t('admin.reviews.manual.bookingHelp')" :error="err('booking_reference')">
        <UInput :model-value="form.booking_reference ?? ''" class="w-full" @update:model-value="v => form.booking_reference = String(v) || null" />
      </UFormField>
      <UFormField :error="err('consent')">
        <UCheckbox v-model="form.consent" :label="t('admin.reviews.manual.consent')" :description="t('admin.reviews.manual.consentHelp')" required data-testid="manual-consent" />
      </UFormField>
      <p class="text-small text-muted">{{ t('admin.reviews.manual.shownAs') }}</p>
    </form>
  </MzFormDrawer>
</template>
