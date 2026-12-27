<script setup lang="ts">
import { ref, watch } from "vue";
import type { DataConflict } from "./dataSync";

type Side = "local" | "remote";
const props = defineProps<{ row: DataConflict; online: boolean }>();
const emit = defineEmits<{ resolve: [side: Side] }>();
const choice = ref<Side>();
// A fresh read may change the underlying record even if its summary looks identical.
watch(
  () => props.row,
  () => (choice.value = undefined),
);
</script>

<template>
  <article :aria-label="row.label + ' 冲突'">
    <h4>{{ row.label }} {{ row.historical ? "历史差异" : "冲突" }}</h4>
    <dl>
      <dt>本机</dt>
      <dd>{{ row.local }}</dd>
      <dt>云端</dt>
      <dd>{{ row.remote }}</dd>
    </dl>
    <p v-if="row.key.startsWith('asset/')">选择将应用到这件资产的全部成长记录和关联流水。</p>
    <p v-if="choice === 'remote' && row.remoteVersion === 'null'">云端无此记录，确认后将从当前账本移除。</p>
    <div class="actions">
      <div class="tabs" role="group" :aria-label="'选择' + row.label">
        <button
          :aria-pressed="choice === 'local'"
          :class="{ active: choice === 'local' }"
          @click="choice = 'local'"
        >
          保留本机
        </button>
        <button
          :aria-pressed="choice === 'remote'"
          :class="{ active: choice === 'remote' }"
          @click="choice = 'remote'"
        >
          采用云端
        </button>
      </div>
      <button
        class="btn small primary"
        :disabled="!choice || !online"
        @click="choice && emit('resolve', choice)"
      >
        确认选择
      </button>
    </div>
  </article>
</template>

<style scoped>
article {
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  font-size: 13px;
}
h4 {
  font-weight: 650;
  padding: 8px 12px;
}
dl {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 6px 12px;
  color: var(--warning-text);
  background: var(--warning-bg);
  padding: 8px 12px;
}
dt {
  font-weight: 650;
}
dd {
  white-space: pre-line;
  overflow-wrap: anywhere;
}
p {
  padding: 8px 12px 0;
  color: var(--warning-text);
}
.actions {
  padding: 9px;
  justify-content: space-between;
}
.tabs button {
  font-size: 13px;
  padding-inline: 10px;
}
@media (max-width: 420px) {
  .tabs button {
    padding-inline: 7px;
  }
}
</style>
