<script setup lang="ts">
import { computed } from "vue";
import type { EvidenceSource } from "../../domain/types";
import { publicAsset } from "../../utils/publicAsset";
import { useBook } from "../context";
import AssetFacts from "./AssetFacts.vue";
import { historyOf, imagesOf, oldGem, originalOf, type Asset } from "./archive";

defineEmits<{ preview: [shot: EvidenceSource] }>();
const props = defineProps<{ asset: Asset }>();
const { book } = useBook();
const history = computed(() => historyOf(props.asset, book.value.changes, book.value.entries));
const original = computed(() => originalOf(props.asset));
</script>

<template>
  <div class="history">
    <ol v-if="history.length">
      <li v-for="{ change, fields, costs } in history" :key="change.id">
        <div class="stamp">
          <time>{{ change.date }}</time> · {{ change.taskId || change.entryId ? "养成结算" : "档案更新" }}
        </div>
        <strong>{{ change.label }}</strong> <span v-if="change.voidedAt" class="negative">已撤销</span>
        <p v-for="field in fields" :key="field.label">
          {{ field.label }}　<span class="muted">{{ field.values[0] }}</span> → {{ field.values[1] }}
        </p>
        <p v-for="(cost, i) in costs" :key="i" class="cost">关联流水　{{ cost }}</p>
      </li>
    </ol>
    <p v-else class="muted">还没有后续变更。编辑档案和养成结算都会记在这里。</p>
    <details>
      <summary>查看原始属性 · {{ original.name }}</summary>
      <p class="muted">
        {{ "gem" in original ? "初始档案保留原装备属性，宝石进度来自后续截图。" : original.meta }}
      </p>
      <AssetFacts :asset="original" />
    </details>
    <h3>历史原图</h3>
    <div class="photos">
      <a
        v-for="shot in imagesOf(original)"
        :key="shot.id"
        :href="publicAsset(shot.sourcePath)"
        @click.prevent="$emit('preview', shot)"
      >
        <time>{{ shot.capturedAt }}</time>
        <small>{{ oldGem(shot) || shot.file }}</small>
        <span>预览</span>
      </a>
    </div>
  </div>
</template>

<style scoped>
.history {
  min-width: 0;
  overflow-wrap: anywhere;
}
ol {
  margin: 0;
  list-style: none;
  padding-left: 5px;
}
li {
  border-left: 1px solid var(--line);
  padding: 0 0 20px 18px;
  position: relative;
  font-size: 14px;
}
li:last-child {
  border-color: transparent;
  padding-bottom: 0;
}
li::before {
  position: absolute;
  content: "";
  left: -5px;
  top: 5px;
  border-radius: 50%;
  background: var(--border);
  width: 9px;
  height: 9px;
}
.stamp {
  color: var(--blue);
  font-size: 13px;
  margin-bottom: 4px;
}
.cost {
  color: var(--ink);
}
p {
  margin: 6px 0;
}
details {
  margin: 20px 0;
  padding-block: 9px;
  border-block: 1px solid var(--line);
}
details p {
  margin-bottom: 14px;
}
summary {
  cursor: pointer;
  padding: 8px 0;
  color: var(--blue);
  font-weight: 600;
}
.photos {
  margin-top: 10px;
  border-top: 1px solid var(--line);
}
.photos a {
  display: grid;
  align-items: center;
  grid-template-columns: auto 1fr auto;
  gap: 14px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
  font-size: 13px;
  text-decoration: none;
}
time {
  color: var(--ink);
}
small {
  font-size: 13px;
  color: var(--muted);
}
.photos span {
  color: var(--accent);
}
@media (max-width: 500px) {
  .photos a {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 4px 8px;
  }
  .photos span {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
}
</style>
