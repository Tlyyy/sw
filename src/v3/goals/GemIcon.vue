<script setup lang="ts">
import { computed } from "vue";
import { Gem } from "lucide-vue-next";
import { catalog } from "../../data/catalog";
import { publicAsset } from "../../utils/publicAsset";

const props = defineProps<{ name: string }>();
// Centre of the selected stone in the original equipment screenshots.
// The source id is fixed so later screenshots cannot change the crop.
const crops: Record<string, [string, number, number, number]> = {
  太阳石: ["LG1:equipment:武器:2026-07-13", 632, 558, 323],
  月亮石: ["FC:equipment:头盔:2026-07-13", 653, 575, 315],
  舍利子: ["FC:equipment:项链:2026-07-13", 633, 563, 322],
  黑宝石: ["FC:equipment:腰带:2026-07-13", 637, 570, 318],
  红玛瑙: ["FC:equipment:衣服:2026-07-13", 632, 556, 319],
  神秘石: ["FC:equipment:武器:2026-07-13", 640, 566, 323],
};
const crop = computed(() => {
  const frame = crops[props.name];
  if (!frame) return;
  const [id, width, x, y] = frame;
  const shot = catalog.evidence.find((row) => row.id === id);
  if (!shot) return;
  const scale = 100 / 41;
  return {
    src: publicAsset(shot.sourcePath),
    style: { width: width * scale + "%", left: 50 - x * scale + "%", top: 50 - y * scale + "%" },
  };
});
</script>

<template>
  <span class="gem-icon" aria-hidden="true">
    <img v-if="crop" :src="crop.src" :style="crop.style" alt="" decoding="async" />
    <Gem v-else :size="16" />
  </span>
</template>

<style scoped>
.gem-icon {
  display: inline-grid;
  place-items: center;
  position: relative;
  flex: none;
  overflow: hidden;
  width: var(--gem-size, 25px);
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--bg);
}
img {
  position: absolute;
  max-width: none;
  height: auto;
}
</style>
