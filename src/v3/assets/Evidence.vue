<script setup lang="ts">
import { computed, ref } from "vue";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-vue-next";
import { publicAsset } from "../../utils/publicAsset";
import { imagesOf, type Asset } from "./archive";

const props = defineProps<{ asset: Asset }>();
const selected = ref("");
const images = computed(() => imagesOf(props.asset));
const index = computed(() =>
  Math.max(
    0,
    images.value.findIndex((shot) => shot.id === selected.value),
  ),
);
const shot = computed(() => images.value[index.value]);
const source = computed(() => {
  if (!("gem" in props.asset) || images.value.length < 2) return "原图";
  return shot.value.id === props.asset.evidenceId ? "宝石原图" : "装备原图";
});
</script>

<template>
  <figure v-if="shot">
    <a
      :href="publicAsset(shot.sourcePath)"
      target="_blank"
      rel="noopener"
      aria-label="在新标签页打开原图"
      tabindex="-1"
    >
      <img :src="publicAsset(shot.sourcePath)" :alt="shot.file" />
    </a>
    <figcaption>
      <a :href="publicAsset(shot.sourcePath)" target="_blank" rel="noopener">
        {{ source }} · {{ shot.capturedAt }} <ExternalLink :size="14" />
      </a>
      <template v-if="images.length > 1">
        <button aria-label="上一张原图" :disabled="!index" @click="selected = images[index - 1].id">
          <ChevronLeft :size="17" />
        </button>
        <span aria-live="polite">{{ index + 1 }} / {{ images.length }}</span>
        <button
          aria-label="下一张原图"
          :disabled="index + 1 === images.length"
          @click="selected = images[index + 1].id"
        >
          <ChevronRight :size="17" />
        </button>
      </template>
    </figcaption>
  </figure>
</template>

<style scoped>
figure {
  min-width: 0;
}
figure > a {
  display: grid;
  place-items: center;
  border-radius: calc(var(--radius) * 0.72);
  background: var(--bg);
  overflow: hidden;
}
img {
  display: block;
  width: 100%;
  min-width: 0;
  aspect-ratio: 1.5;
  object-fit: contain;
}
figcaption,
figcaption a,
button {
  display: flex;
  align-items: center;
  gap: 6px;
}
figcaption {
  font-size: 13px;
  margin-top: 5px;
  color: var(--muted);
}
figcaption a {
  margin-right: auto;
  min-height: 36px;
}
button {
  justify-content: center;
  color: var(--ink);
  width: 36px;
  height: 36px;
  border-radius: calc(var(--radius) * 0.6);
}
button:not(:disabled):hover {
  color: var(--ink);
  background: var(--selected);
}
@media (pointer: coarse) {
  button {
    width: 42px;
    height: 42px;
  }
}
</style>
