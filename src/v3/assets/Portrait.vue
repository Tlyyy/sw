<script setup lang="ts">
import { computed } from "vue";
import { publicAsset } from "../../utils/publicAsset";
import { imagesOf, type Asset } from "./archive";

const props = defineProps<{ asset: Asset }>();
// The July screenshots use different screen bounds. Each tuple gives the
// original image width and the top-left point of the 53px equipment icon.
const frames: Record<string, [number, number, number]> = {
  "FC:equipment:武器:2026-07-13": [640, 250, 62],
  "FC:equipment:衣服:2026-07-13": [632, 240, 58],
  "FC:equipment:项链:2026-07-13": [633, 247, 61],
  "FC:equipment:头盔:2026-07-13": [653, 258, 54],
  "FC:equipment:腰带:2026-07-13": [637, 254, 56],
  "FC:equipment:鞋子:2026-07-13": [640, 251, 54],
  "LG1:equipment:武器:2026-07-13": [632, 242, 62],
  "LG1:equipment:衣服:2026-07-13": [636, 248, 61],
  "LG1:equipment:项链:2026-07-13": [630, 242, 74],
  "LG1:equipment:头盔:2026-07-13": [644, 253, 58],
  "LG1:equipment:腰带:2026-07-13": [634, 245, 57],
  "LG1:equipment:鞋子:2026-07-13": [643, 251, 52],
  "PT:equipment:武器:2026-07-13": [637, 249, 60],
  "PT:equipment:衣服:2026-07-13": [640, 250, 58],
  "PT:equipment:项链:2026-07-13": [642, 249, 56],
  "PT:equipment:头盔:2026-07-13": [634, 248, 56],
  "PT:equipment:鞋子:2026-07-13": [637, 248, 62],
  "PT:equipment:腰带:2026-07-13": [628, 248, 55],
  "LG2:equipment:武器:2026-07-13": [640, 252, 50],
  "LG2:equipment:衣服:2026-07-13": [633, 249, 56],
  "LG2:equipment:项链:2026-07-13": [636, 245, 54],
  "LG2:equipment:头盔:2026-07-13": [641, 250, 56],
  "LG2:equipment:腰带:2026-07-13": [649, 262, 57],
  "LG2:equipment:鞋子:2026-07-13": [624, 242, 51],
  "MYT:equipment:武器:2026-07-13": [643, 249, 57],
  "MYT:equipment:衣服:2026-07-13": [643, 249, 54],
  "MYT:equipment:项链:2026-07-13": [642, 253, 55],
  "MYT:equipment:头盔:2026-07-13": [642, 249, 54],
  "MYT:equipment:腰带:2026-07-13": [641, 254, 51],
  "MYT:equipment:鞋子:2026-07-13": [639, 250, 62],
};

const source = computed(() => imagesOf(props.asset)[0]);
const crop = computed(() => {
  if (!("gem" in props.asset)) return;

  const frame = frames[source.value?.id];
  if (!frame) return;
  const [width, x, y] = frame;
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
