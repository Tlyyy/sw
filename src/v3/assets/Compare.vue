<script setup lang="ts">
import { computed, ref } from "vue";
import { comparison, nameplate, type Asset } from "./archive";
import Portrait from "./Portrait.vue";

const props = defineProps<{ items: Asset[] }>();
const onlyDifferent = ref(false);
const rows = computed(() => comparison(props.items).filter((row) => !onlyDifferent.value || row.differs));
</script>

<template>
  <label><input v-model="onlyDifferent" type="checkbox" />仅看不同项</label>
  <div class="comparison">
    <table>
      <thead>
        <tr>
          <th scope="col">属性</th>
          <th v-for="item in items" :key="item.id" scope="col">
            <Portrait :asset="item" />
            {{ item.name }}<small>{{ item.accountId }} · {{ nameplate(item) }}</small>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.label" :class="{ changed: row.differs }">
          <th scope="row">{{ row.label }}</th>
          <td v-for="(value, index) in row.values" :key="items[index].id">{{ value }}</td>
        </tr>
      </tbody>
    </table>
    <p v-if="!rows.length" class="muted">所选档案的属性相同。</p>
  </div>
</template>

<style scoped>
label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 14px;
  cursor: pointer;
}
input {
  width: 18px;
  height: 18px;
  accent-color: var(--accent);
}
.comparison {
  overflow: auto;
  max-height: 59dvh;
  min-width: 0;
  overscroll-behavior: contain;
}
table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-variant-numeric: tabular-nums;
}
th,
td {
  text-align: left;
  font-size: 14px;
  padding: 10px;
  min-width: 132px;
  max-width: 220px;
  white-space: normal;
  overflow-wrap: anywhere;
}
th {
  background: var(--bg);
  position: sticky;
  left: 0;
  color: var(--ink);
  z-index: 1;
}
th:first-child {
  min-width: 90px;
  width: 100px;
}
thead th {
  --portrait: 48px;
  background: #123f38;
  color: #fff;
  top: 0;
  left: auto;
  z-index: 2;
}
thead th :deep(.portrait) {
  margin-bottom: 6px;
}
.comparison {
  border-radius: 12px;
  border: 1px solid var(--line);
}
.comparison tbody tr:hover td {
  background: #f6faf6;
}
thead th:first-child {
  left: 0;
  z-index: 3;
}
small {
  color: #cbe2d8;
  font-size: 12px;
  display: block;
}
.changed th {
  color: var(--accent);
  background: var(--soft);
}
.changed td {
  font-weight: 600;
  color: var(--accent);
}
@media (max-width: 570px) {
  th,
  td {
    min-width: 103px;
    font-size: 13px;
    padding: 8px;
  }
  th:first-child {
    min-width: 72px;
    width: 72px;
  }
}
</style>
