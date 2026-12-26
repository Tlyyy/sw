<script setup lang="ts">
import { computed } from "vue";
import { publicAsset } from "../../utils/publicAsset";
import { imagesOf, type Asset } from "./archive";
import { sourceFrames } from "./sourceFrames";

const props = defineProps<{ asset: Asset }>();
const source = computed(() => imagesOf(props.asset)[0]);
const crop = computed(() => {
  if (!("gem" in props.asset)) return;

  const frame = sourceFrames[source.value?.id];
  if (!frame) return;
  const [width, , x, y] = frame;
  const scale = 100 / 53;
  return { width: width * scale + "%", top: -y * scale + "%", left: -x * scale + "%" };
});
</script>

<template>
  <span class="portrait" :class="{ gear: 'gem' in asset }" aria-hidden="true">
    <img
      v-if="source"
      :src="publicAsset(source.sourcePath)"
      :style="crop"
      alt=""
      loading="lazy"
      decoding="async"
    />
  </span>
</template>

<style scoped>
.portrait {
  display: block;
  position: relative;
  width: var(--portrait, 50px);
  aspect-ratio: 1;
  flex: none;
  overflow: hidden;
  border-radius: 50%;
  background: var(--pet);
}
.portrait img {
  position: absolute;
  max-width: none;
  width: 452%;
  height: auto;
  top: -23%;
  left: -5%;
}
.portrait.gear {
  border-radius: 12px;
}
.portrait.gear img {
  width: 1190%;
  top: -105%;
  left: -451%;
}
</style>
