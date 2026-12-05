<script setup lang="ts">
import type { MediaView } from '~/utils/page-types'
import { blurhashColor, srcsetOf } from '~/utils/page-builder'

/**
 * A media of the library (`<MzImage :media>` of the media brief): a <picture> with the
 * pre-generated AVIF and WebP variants (no processing at request time), width and height (no
 * layout shift), the dominant colour or blur-up placeholder while it loads, the focal point as
 * object-position, lazy unless `priority` (the hero: eager + fetchpriority=high + preload).
 */
const props = withDefaults(defineProps<{
  media: MediaView
  /** Text that overrides the library's description. */
  alt?: string | null
  decorative?: boolean
  ratio?: string
  fill?: boolean
  sizes?: string
  priority?: boolean
  fit?: 'cover' | 'contain'
  rounded?: boolean
}>(), { alt: null, decorative: false, ratio: undefined, fill: false, sizes: '100vw', priority: false, fit: 'cover', rounded: true }) // lint-tokens-ignore (native sizes, not @nuxt/image)

const srcset = computed(() => srcsetOf(props.media))
const avif = computed(() => props.media.srcset_avif || '')
const webp = computed(() => props.media.srcset_webp || '')
/** The plain <img> sources: older files' own variants (the WebP ones are in <source>). */
const imgSrcset = computed(() => (webp.value ? undefined : srcset.value || undefined))
const position = computed(() => props.media.position ?? (props.media.focal ? `${Math.round(props.media.focal[0] * 100)}% ${Math.round(props.media.focal[1] * 100)}%` : undefined))
const alt = computed(() => (props.decorative || props.media.decorative ? '' : (props.alt || props.media.alt || '')))
const ratio = computed(() => props.ratio ?? (props.media.width && props.media.height ? `${props.media.width}/${props.media.height}` : '3/2'))

if (props.priority) {
  useHead({
    link: [{ rel: 'preload', as: 'image', href: props.media.url, imagesrcset: webp.value || srcset.value, imagesizes: props.sizes, fetchpriority: 'high' }],
  })
}
</script>

<template>
  <div
    class="overflow-hidden bg-accented"
    :class="[props.fill ? 'absolute inset-0' : 'relative', props.rounded && !props.fill && 'rounded-sm']"
    :style="{
      aspectRatio: props.fill ? undefined : ratio,
      backgroundColor: props.media.dominant_color || blurhashColor(props.media.blurhash),
      backgroundImage: props.media.placeholder ? `url(${props.media.placeholder})` : undefined,
      backgroundSize: 'cover',
      backgroundPosition: position ?? 'center',
    }"
  >
    <picture>
      <source v-if="avif" type="image/avif" :srcset="avif" :sizes="props.sizes">
      <source v-if="webp" type="image/webp" :srcset="webp" :sizes="props.sizes">
      <img
        :src="props.media.url"
        :srcset="imgSrcset"
        :sizes="imgSrcset ? props.sizes : undefined"
        :width="props.media.width ?? undefined"
        :height="props.media.height ?? undefined"
        :alt="alt"
        :loading="props.priority ? 'eager' : 'lazy'"
        :fetchpriority="props.priority ? 'high' : 'auto'"
        decoding="async"
        class="absolute inset-0 size-full"
        :class="props.fit === 'cover' ? 'object-cover' : 'object-contain'"
        :style="{ objectPosition: position }"
      >
    </picture>
  </div>
</template>
