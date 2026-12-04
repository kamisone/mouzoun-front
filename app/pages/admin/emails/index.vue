<script setup lang="ts">
/**
 * Admin › E-mails: every transactional email, with its state in each editable language
 * (✓ translated, or the language it is sent in meanwhile). Staff emails stay in French.
 */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.emails.title' })
const { t } = useI18n()
const api = useAdminApi()
const { data } = await useAsyncData('admin-emails', () => api.i18n.emails.list())
const q = ref('')
const rows = computed(() => (data.value?.data ?? []).filter(r => !q.value || r.code.includes(q.value.toLowerCase()) || (r.subject ?? '').toLowerCase().includes(q.value.toLowerCase())))
</script>

<template>
  <div class="flex flex-col gap-6">
    <MzPageHeader :title="t('admin.emails.title')" :description="t('admin.emails.intro')" />
    <UInput v-model="q" icon="i-lucide-search" :placeholder="t('common.search')" class="w-72" :aria-label="t('common.search')" />
    <div class="overflow-x-auto rounded-md border border-default">
      <table class="w-full text-small" data-testid="emails-table">
        <thead class="bg-muted text-caption text-muted">
          <tr>
            <th class="p-2 text-start">{{ t('admin.emails.template') }}</th>
            <th v-for="l in data?.locales ?? []" :key="l" class="p-2 text-start uppercase">{{ l }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.code" class="border-t border-default">
            <td class="p-2">
              <ULink :to="`/admin/emails/${r.code}`" class="font-medium underline-offset-2 hover:underline">{{ r.subject || r.code }}</ULink>
              <p class="text-caption text-muted"><code>{{ r.code }}</code><template v-if="r.staff"> · {{ t('admin.emails.staff') }}</template><template v-if="!r.is_active"> · {{ t('admin.emails.inactive') }}</template></p>
            </td>
            <td v-for="l in data?.locales ?? []" :key="l" class="p-2">
              <UIcon v-if="r.locales[l]" name="i-lucide-check" class="size-4 text-success" :aria-label="t('admin.emails.translated')" />
              <span v-else-if="r.staff && l !== data?.default_locale" class="text-caption text-muted">—</span>
              <UBadge v-else :label="t('admin.emails.missing')" color="warning" variant="soft" size="sm" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
