<script setup lang="ts">
// URL segment per language (es, de); the other languages keep the file path. Same as the
// API's route registry (back/src/modules/seo/routes.rs `segment`).
definePageMeta({ i18n: { paths: { es: '/alojamientos/[slug]', de: '/unterkuenfte/[slug]' } } })

/** Product page: everything to decide, and the booking box beside it. */
const route = useRoute()
const product = await useProductPage(() => String(route.params.slug))
</script>

<template>
  <MzProductView v-if="product" :product="product" />
</template>
