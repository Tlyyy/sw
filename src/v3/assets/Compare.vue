<script setup lang="ts">
import { computed, ref } from "vue";
import { comparison, nameplate, type Asset } from "./archive";
import Portrait from "./Portrait.vue";

const props = defineProps<{ items: Asset[] }>();
const onlyDifferent = ref(false);
const attributes = computed(() => comparison(props.items));
const differences = computed(() => attributes.value.filter((row) => row.differs));
const rows = computed(() => (onlyDifferent.value ? differences.value : attributes.value));
</script>

<template>
  <div class="controls">
    <span>{{ items.length }} 份档案 · {{ differences.length }} 项不同</span>
    <label><input v-model="onlyDifferent" type="checkbox" />仅看不同项</label>
  </div>
  <div class="comparison">
    <table>
      <thead>
        <tr>
          <th scope="col">属性</th>
          <th v-for="item in items" :key="item.id" scope="col">
            <div class="profile">
              <Portrait :asset="item" />
              <span
                >{{ item.name }}<small>{{ item.accountId }} · {{ nameplate(item) }}</small></span
              >
            </div>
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
.controls,
.profile {
  display: flex;
  align-items: center;
  gap: 10px;
}
.controls {
  justify-content: space-between;
  margin-bottom: 15px;
  font-size: 14px;
}
.controls span {
  color: var(--muted);
}
label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  white-space: nowrap;
  cursor: pointer;
}
input {
  width: 18px;
  height: 18px;
  accent-color: var(--blue);
}
.comparison {
  overflow: auto;
  max-height: 59dvh;
  min-width: 0;
  overscroll-behavior: contain;
  border-radius: var(--radius);
  border: 1px solid var(--line);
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
  background: var(--bg);
  color: var(--ink);
  font-weight: 650;
  padding-block: 14px;
  top: 0;
  left: auto;
  z-index: 2;
}
.comparison tbody tr:hover td {
  background: var(--soft);
}
thead th:first-child {
  left: 0;
  z-index: 3;
}
small,
p {
  color: var(--muted);
  font-size: 12px;
  display: block;
  font-weight: 400;
}
p {
  padding: 14px;
}
.changed th {
  color: var(--ink);
  background: var(--selected);
  font-weight: 600;
}
.changed td {
  font-weight: 600;
  background: color-mix(in srgb, var(--soft) 40%, var(--paper));
}
@media (max-width: 570px) {
  .controls {
    font-size: 13px;
  }
  .profile {
    display: grid;
    gap: 5px;
  }
  thead th {
    --portrait: 38px;
  }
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
