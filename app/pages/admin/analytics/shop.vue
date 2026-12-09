<script setup lang="ts">
/** Statistiques › Entonnoir boutique (components/admin/analytics/MzFunnelReport.vue). */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.analytics.nav.shop' })
</script>

<template>
  <MzFunnelReport funnel="shop" />
</template>
