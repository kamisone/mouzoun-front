<script setup lang="ts">
/** Statistiques › Entonnoir de réservation (components/admin/analytics/MzFunnelReport.vue). */
definePageMeta({ layout: 'admin', middleware: 'admin-auth', i18n: false, title: 'admin.analytics.nav.booking' })
</script>

<template>
  <MzFunnelReport funnel="booking" />
</template>
