<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { publicAsset } from "../../utils/publicAsset";
import type { Asset } from "./archive";
import SourcePanel from "./SourcePanel.vue";
import { sourceFrames } from "./sourceFrames";
import { useBook } from "../context";

defineProps<{ asset: Asset }>();
const emit = defineEmits<{
  open: [id: string];
  gear: [id: string];
  skill: [name: string];
  upgrade: [id: string];
}>();
const panel = ref<InstanceType<typeof SourcePanel>>();
const nativeSize = ref(false);
const { book } = useBook();
const canvas = ref<HTMLElement>();
const width = ref(0);
const canScale = computed(() => {
  const id = panel.value?.shot?.id;
  const natural = id && sourceFrames[id]?.[0];
  return natural && width.value > 0 && natural > width.value;
});
let resize: ResizeObserver | undefined;
onMounted(() => {
  resize = new ResizeObserver(([entry]) => (width.value = entry.contentRect.width));
  if (canvas.value) resize.observe(canvas.value);
});
onBeforeUnmount(() => resize?.disconnect());
</script>

<template>
  <div class="source-window">
    <div ref="canvas" class="canvas" :class="{ nativeSize }">
      <SourcePanel
        ref="panel"
        :asset="asset"
        @open="emit('open', $event)"
        @gear="emit('gear', $event)"
        @skill="emit('skill', $event)"
        @upgrade="emit('upgrade', $event)"
      />
    </div>
    <div class="caption" v-if="panel?.shot">
      <a
        :href="publicAsset(panel.shot.sourcePath)"
        target="_blank"
        rel="noopener"
        :aria-label="'打开 ' + asset.name + ' 原图 ' + panel.shot.capturedAt"
      >
        {{ panel.shot.capturedAt.slice(0, 10) }} 原图
      </a>
      <span v-if="book.changes.some((row) => row.assetId === asset.id && !row.voidedAt)">档案已更新</span>
      <button v-if="canScale" :aria-pressed="nativeSize" @click="nativeSize = !nativeSize">
        {{ nativeSize ? "适应宽度" : "1:1 查看" }}
      </button>
      <slot />
    </div>
  </div>
</template>

<style scoped>
.source-window {
  min-width: 0;
}
.canvas {
  overflow-x: auto;
  scrollbar-width: thin;
  padding: 3px;
}
.source-panel {
  margin-inline: auto;
  box-shadow:
    0 0 0 1px #6198d4,
    0 0 0 2px #bce3ff,
    0 0 0 3px #78a6d6;
}
.nativeSize .source-panel {
  max-width: none;
  width: max-content;
}
.caption {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 28px;
  gap: 2px 12px;
  flex-wrap: wrap;
  font-size: 12px;
}
.caption a:hover,
.caption button {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.caption span {
  color: var(--positive);
}
.caption button {
  min-height: 32px;
}
</style>
