<script setup lang="ts">
/**
 * Paramètres › Images du site: the settings that hold a media file, chosen with the shared
 * picker: the default share image (pages without their own) and the logo at the top of emails.
 * The API applies the editors' checks (ready, public, image, out of the trash).
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.media.settings.title' })

const { t } = useI18n()
const api = useAdminApi()
const toast = useToast()

const values = ref<Record<string, string | undefined>>({})
const initial = ref('')
const saving = ref(false)
onMounted(async () => {
  const r = await api.library.settings()
  values.value = Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, v ?? undefined]))
  initial.value = JSON.stringify(values.value)
})
const dirty = computed(() => JSON.stringify(values.value) !== initial.value)

async function save() {
  saving.value = true
  try {
    const r = await api.library.saveSettings(Object.fromEntries(Object.entries(values.value).map(([k, v]) => [k, v ?? null])))
    values.value = Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, v ?? undefined]))
    initial.value = JSON.stringify(values.value)
    toast.add({ title: t('admin.media.settings.saved'), color: 'success' })
  }
  catch (e) {
    toast.add({ title: (e as { data?: { error?: { message?: string } } }).data?.error?.message || t('admin.media.error'), color: 'error' })
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="flex max-w-3xl flex-col gap-6" data-testid="site-images">
    <MzPageHeader :title="t('admin.media.settings.title')" :description="t('admin.media.settings.description')" />
    <section class="flex flex-col gap-2 rounded-xs border border-default p-4">
      <MzMediaField
        v-model="values['seo.default_og_media_id']"
        purpose="ogImage"
        :label="t('admin.media.settings.og')"
        :hint="t('admin.media.settings.ogHelp')"
        data-testid="setting-og"
      />
    </section>
    <section class="flex flex-col gap-2 rounded-xs border border-default p-4">
      <MzMediaField
        v-model="values['email.logo_media_id']"
        purpose="logo"
        :label="t('admin.media.settings.logo')"
        :hint="t('admin.media.settings.logoHelp')"
        :require-alt="false"
        data-testid="setting-logo"
      />
    </section>
    <div class="flex justify-end">
      <UButton :label="t('common.save')" :disabled="!dirty" :loading="saving" data-testid="site-images-save" @click="save" />
    </div>
  </div>
</template>
