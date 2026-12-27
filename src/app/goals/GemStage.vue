<script setup lang="ts">
import { computed } from "vue";
import { catalog } from "../../data/catalog";
import { formatGemLevel } from "../../domain/gems";
import type { EquipmentAsset } from "../../domain/types";
import { amount, ratio } from "./figures";

const props = defineProps<{ gem: EquipmentAsset["gem"] | null; forecast?: boolean }>();
const progress = computed(() => {
  const gem = props.gem;
  if (!gem) return null;
  const step = catalog.gemUpgradeSteps.find((s) => s.from === gem.level);
  if (!step) return gem.level === catalog.gemUpgradeSteps.at(-1)?.to ? { percent: 100, title: "已满段" } : null;
  const current = gem.progress?.current;
  if (current == null) return null;
  return {
    percent: ratio(current, step.cost),
    title: gem.name + " · " + amount(current) + " / " + amount(step.cost) + " 颗",
  };
});
</script>

<template>
  <div class="stage" :class="{ forecast }" :title="progress?.title">
    <b>{{ gem ? formatGemLevel(gem.level) : "—" }}</b>
    <span v-if="progress" class="gauge" :aria-label="'段内进度 ' + progress.percent + '%'">
      <span><i :style="{ width: progress.percent + '%' }" /></span>{{ progress.percent }}%
    </span>
  </div>
</template>

<style scoped>
.stage {
  display: inline-flex;
  vertical-align: middle;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  white-space: nowrap;
  line-height: 1.4;
  font-size: 14px;
}
.stage b { font-weight: 600; }
.gauge {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--muted);
  font-size: 12px;
}
.gauge > span {
  background: var(--track);
  border-radius: 3px;
  width: clamp(29px, 4vw, 50px);
  height: 6px;
  overflow: hidden;
}
.gauge i { display: block; height: 100%; background: var(--stone, var(--accent)); }
.forecast .gauge i {
  background: repeating-linear-gradient(120deg, transparent 0 2px, var(--stone, var(--accent)) 2px 4px);
}
@media (max-width: 900px) {
  .stage { font-size: 13px; }
  .gauge { gap: 3px; }
}
@media (max-width: 450px) {
  .stage { font-size: 12px; }
  .gauge > span { width: 24px; }
}
</style>
