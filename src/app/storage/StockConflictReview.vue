<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { fields } from "../entries/draft";
import { clock, fmt } from "../ledger/display";
import { sameReading, type StockConflict } from "./stockSync";

type Side = "local" | "remote";
const props = defineProps<{ row: StockConflict; online: boolean }>();
const emit = defineEmits<{ resolve: [side: Side] }>();
const choice = ref<Side>();
watch(
  () => props.row,
  (next, prev) => {
    if (!sameReading(next.local, prev.local) || !sameReading(next.remote, prev.remote))
      choice.value = undefined;
  },
);
const values = computed(() => {
  const { local, remote } = props.row;
  const showMillis =
    remote && clock(local.at) === clock(remote.at) && Date.parse(local.at) !== Date.parse(remote.at);
  const time = (at: string) => clock(at) + (showMillis ? new Date(at).toISOString().slice(19, 23) : "");
  return [
    { label: "北京时间", left: time(local.at), right: remote ? time(remote.at) : "无记录" },
    ...fields.map(([key, label]) => ({
      label,
      left: fmt(local.balance[key]),
      right: remote ? fmt(remote.balance[key]) : "—",
    })),
  ];
});
</script>

<template>
  <article :aria-label="row.id + ' ' + row.date + ' 库存冲突'">
    <table>
      <caption>
        {{ row.id + " · " + row.date + " 库存冲突" }}
      </caption>
      <thead>
        <tr>
          <th scope="col">盘点项目</th>
          <th scope="col">本机</th>
          <th scope="col">云端</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="field in values" :key="field.label" :class="{ diff: field.left !== field.right }">
          <th scope="row">{{ field.label }}</th>
          <td>{{ field.left }}</td>
          <td>{{ field.right }}</td>
        </tr>
      </tbody>
    </table>
    <div class="actions">
      <div class="tabs" role="group" aria-label="选择盘点记录">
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
    <p v-if="choice === 'remote' && !row.remote">云端没有这条记录，确认后将移除本机这次盘点。</p>
  </article>
</template>

<style scoped>
article {
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
}
table {
  table-layout: fixed;
  font-size: 13px;
}
caption {
  text-align: left;
  font-weight: 650;
  padding: 8px 12px;
}
td,
th {
  padding: 5px 12px;
  font-size: inherit;
}
td,
th:not(:first-child) {
  text-align: right;
}
tbody th {
  background: transparent;
}
.diff {
  color: var(--warning-text);
  background: var(--warning-bg);
  font-weight: 650;
}
.actions {
  padding: 9px;
  justify-content: space-between;
  border-top: 1px solid var(--line);
}
.tabs button {
  font-size: 13px;
  padding-inline: 10px;
}
p {
  color: var(--warning-text);
  padding: 0 12px 10px;
  font-size: 13px;
}
@media (max-width: 420px) {
  td,
  th {
    padding-inline: 6px;
  }
  .tabs button {
    padding-inline: 7px;
  }
}
</style>
