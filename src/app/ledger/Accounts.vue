<script setup lang="ts">
import type { AccountId } from "../../domain/types";
import Account from "../ui/Account.vue";
import { fmt, tone } from "./display";
import type { Statement } from "./queries";

defineProps<{ summary: Statement }>();
defineEmits<{ select: [account?: AccountId] }>();
</script>

<template>
  <section class="panel accounts" aria-label="五号收支对照">
    <header>
      <h2>分账号汇总</h2>
      <span class="muted">{{ summary.resource.title }}（{{ summary.resource.unit }}）</span>
    </header>
    <table aria-label="分账号收支">
      <thead>
        <tr>
          <th scope="col">账号</th>
          <th scope="col">{{ summary.estimated ? "估值" : "所得" }}</th>
          <th scope="col">支出</th>
          <th scope="col">净变</th>
          <th scope="col">待核算</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="{ id, totals } in summary.rows"
          :key="id ?? 'all'"
          :class="{ selected: id === summary.account, total: !id }"
        >
          <th scope="row">
            <button
              :aria-pressed="id === summary.account"
              @click="$emit('select', id === summary.account ? undefined : id)"
            >
              <Account v-if="id" :id="id" avatar :size="30" />
              <template v-else>合计</template>
            </button>
          </th>
          <td :class="tone(totals.income)">{{ fmt(totals.income, true) }}</td>
          <td :class="{ negative: totals.expense }">{{ summary.empty ? "—" : fmt(-totals.expense || 0) }}</td>
          <td>{{ fmt(totals.net, true) }}</td>
          <td>{{ summary.empty ? "—" : fmt(totals.pending) }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.accounts {
  container: accounts / inline-size;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  min-height: 33px;
  font-size: 13px;
  margin-bottom: 12px;
}
table {
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
}
th,
td {
  text-align: right;
  font-size: 14px;
  padding: 8px;
  border-bottom: 1px solid var(--line);
  background: inherit;
  white-space: normal;
  overflow-wrap: anywhere;
}
thead th {
  background: var(--soft);
  font-size: 13px;
  color: var(--label);
  font-weight: 500;
}
th:first-child {
  text-align: left;
  width: 22%;
  border-radius: 6px 0 0 6px;
}
th:last-child,
td:last-child {
  border-radius: 0 6px 6px 0;
}
tbody th {
  padding-block: 0;
}
tbody tr {
  position: relative;
}
.selected {
  background: var(--soft);
}
tbody tr:hover {
  background: var(--wash);
}
.total > * {
  font-weight: 650;
  border: none;
}
button {
  display: flex;
  align-items: center;
  min-height: 42px;
  font-weight: 650;
  color: var(--ink);
}
button::after {
  content: "";
  position: absolute;
  inset: 0;
}
@media (min-width: 1081px) {
  .accounts {
    display: grid;
    grid-template-rows: auto 1fr;
  }
  table {
    height: 100%;
  }
  th,
  td {
    padding-inline: 1rem;
    font-size: 1rem;
  }
  thead th,
  header {
    font-size: 0.9375rem;
  }
  thead {
    height: 2.75rem;
  }
  button :deep(.portrait) {
    min-width: clamp(30px, 2vw, 42px);
  }
}
@container accounts (max-width: 450px) {
  th,
  td,
  thead th {
    font-size: 13px;
    padding-inline: 3px;
  }
  th:first-child {
    width: 24%;
  }
  button :deep(.code) {
    gap: 5px;
  }
}
@container accounts (max-width: 309px) {
  th,
  td,
  thead th {
    font-size: 12px;
  }
  th:first-child {
    width: 19%;
  }
  button :deep(.code) {
    font-size: 12px;
  }
  button :deep(.portrait) {
    display: none;
  }
}
</style>
