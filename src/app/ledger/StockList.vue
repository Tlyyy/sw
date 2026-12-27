<script setup lang="ts">
import { computed } from "vue";
import { ChevronDown } from "lucide-vue-next";
import { accountIds, type AccountId } from "../../domain/types";
import { useBook } from "../context";
import { clock, fmt } from "./display";
import type { Observation } from "./queries";
const props = defineProps<{ rows: Observation[]; account?: AccountId }>();
defineEmits<{ inspect: [day: string] }>();
const { inventory, record } = useBook();
const accounts = computed(() => (props.account ? [props.account] : accountIds));
</script>

<template>
  <details v-for="snapshot in rows" :key="snapshot.effectiveDate" class="observation">
    <summary>
      <time :datetime="snapshot.recordedAt">
        <b>{{ snapshot.effectiveDate }}</b>
        <small class="muted">{{ clock(snapshot.recordedAt) }}</small>
      </time>
      <strong>{{ fmt(snapshot.balance.silverWan) }} 万银子</strong>
      <span class="counts muted">
        普通蛋 {{ fmt(snapshot.balance.regularEggs) }} · 专用蛋 {{ fmt(snapshot.balance.dedicatedEggs) }} ·
        内丹碎片 {{ fmt(snapshot.balance.innerShards) }}
      </span>
      <ChevronDown :size="16" />
    </summary>
    <table>
      <thead>
        <tr>
          <th>账号</th>
          <th>银子（万）</th>
          <th>普通蛋</th>
          <th>专用蛋</th>
          <th>内丹碎片</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="id in accounts" :key="id">
          <td>{{ id }}</td>
          <td>{{ fmt(snapshot.accounts[id].silverWan) }}</td>
          <td>{{ fmt(snapshot.accounts[id].regularEggs) }}</td>
          <td>{{ fmt(snapshot.accounts[id].dedicatedEggs) }}</td>
          <td>{{ fmt(snapshot.accounts[id].innerShardCount) }}</td>
        </tr>
      </tbody>
    </table>
    <div class="actions">
      <button class="btn small" @click="$emit('inspect', snapshot.effectiveDate)">当日收支</button>
      <button class="btn small" @click="record(account, snapshot.effectiveDate)">补记流水</button>
      <button class="btn small" @click="inventory(snapshot.effectiveDate)">修改盘点</button>
    </div>
  </details>
</template>

<style scoped>
.observation {
  border-top: 1px solid var(--line);
}
summary {
  display: grid;
  grid-template-columns: 165px minmax(116px, 1fr) auto auto;
  align-items: center;
  gap: 16px;
  padding: 14px 10px;
  cursor: pointer;
}
summary::-webkit-details-marker {
  display: none;
}
.observation[open] summary svg {
  transform: rotate(180deg);
}
.observation[open] summary,
summary:hover {
  background: var(--wash);
}
time {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 13px;
}
small {
  font-size: 12px;
}
.counts {
  font-size: 13px;
}
table {
  min-width: 0;
  width: 100%;
  table-layout: fixed;
}
th,
td {
  text-align: right;
  white-space: normal;
  overflow-wrap: anywhere;
}
:is(th, td):first-child {
  text-align: left;
}
.actions {
  padding: 12px;
  justify-content: end;
}
@media (min-width: 1081px) {
  summary {
    grid-template-columns: minmax(12rem, 23%) 1fr minmax(22rem, 38%) auto;
    padding: 1rem;
  }
  time,
  .counts {
    font-size: 0.9375rem;
  }
  small {
    font-size: 0.875rem;
  }
}
@container ledger (max-width: 745px) {
  summary {
    font-size: 13px;
    gap: 7px;
    padding: 10px 0;
    grid-template-columns: minmax(0, 1fr) auto auto;
  }
  .counts {
    grid-column: 1/-1;
    grid-row: 2;
    font-size: 12px;
  }
  th,
  td {
    font-size: 12px;
    padding: 8px 3px;
  }
  :is(th, td):first-child {
    width: 52px;
  }
  .actions {
    gap: 6px;
    padding-inline: 0;
  }
  .actions .btn {
    font-size: 12px;
    padding-inline: 8px;
  }
}
</style>
