<script setup lang="ts">
import { computed } from "vue";
import { ChevronRight, ClipboardList } from "lucide-vue-next";
import { useBook } from "../context";
import { accountIds } from "../../domain/types";
import { balanceOf, type Ledger } from "../ledger/engine";
import { fmt, tone } from "../ledger/display";
import { closingTotals } from "./balances";
const props = defineProps<{ ledger: Ledger; end: string }>();
defineEmits<{ manage: [] }>();
const { go, inventory } = useBook();
const rows = computed(() => {
  const { snapshots } = props.ledger;
  const end = snapshots.findIndex((s) => s.effectiveDate === props.end);
  return snapshots
    .slice(Math.max(0, end - 4), end + 1)
    .reverse()
    .map((s) => {
      const metrics = closingTotals(props.ledger, s);
      const { accounts } = metrics;
      const range = metrics.from && metrics.days > 1 ? metrics.days + " 天" : "";
      const scope = accounts.length === 1 ? accounts[0] : accounts.length + " 个号";
      return {
        date: s.effectiveDate,
        balance: balanceOf(s).silverWan,
        accounts: accounts.join("、"),
        scope: accounts.length === accountIds.length ? range : scope,
        net: metrics.net,
        expense: metrics.expense ? -metrics.expense : metrics.expense,
        income: metrics.income,
      };
    });
});
</script>
<template>
  <section class="panel recent">
    <header>
      <h2>近期盘点</h2>
      <button v-if="rows.length" class="text-action" @click="go('ledger', 'inventory')">
        全部记录<ChevronRight :size="14" />
      </button>
    </header>
    <table v-if="rows.length">
      <thead>
        <tr>
          <th>日期</th>
          <th>余额 (万)</th>
          <th>较上次</th>
          <th>支出</th>
          <th>所得</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row of rows" :key="row.date" @click="go('ledger', row.date)">
          <td>
            <button :aria-label="'查看 ' + row.date + ' 收支'" :title="row.accounts">
              {{ row.date.slice(5) }}<small v-if="row.scope"> · {{ row.scope }}</small>
            </button>
          </td>
          <td>{{ fmt(row.balance) }}</td>
          <td :class="tone(row.net)">{{ fmt(row.net, true) }}</td>
          <td :class="tone(row.expense)">{{ fmt(row.expense) }}</td>
          <td :class="tone(row.income)">{{ fmt(row.income, true) }}</td>
        </tr>
      </tbody>
    </table>
    <div v-else class="empty">
      <ClipboardList :size="30" />
      <p>暂无记录</p>
      <div class="actions">
        <button class="text-action" @click="inventory()">开始盘点</button
        ><button class="text-action" @click="$emit('manage')">导入账本</button>
      </div>
    </div>
  </section>
</template>
<style scoped>
.recent {
  display: flex;
  flex-direction: column;
  container-type: inline-size;
  gap: 12px;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 35px;
}
table {
  border-collapse: separate;
  border-spacing: 0;
  table-layout: fixed;
}
table:has(tbody tr:nth-child(5)) {
  flex: 1 0 auto;
}
th,
td {
  text-align: right;
  padding: 9px 10px;
}
th {
  color: var(--ink);
  background: var(--tint);
  border: none;
}
th:first-child {
  border-radius: 6px 0 0 6px;
}
th:last-child {
  border-radius: 0 6px 6px 0;
}
tr > :first-child {
  text-align: left;
  width: 24%;
}
tbody tr {
  cursor: pointer;
}
tbody tr:hover {
  background: var(--wash);
}
small {
  color: var(--muted);
}
.empty {
  display: grid;
  place-items: center;
  align-content: center;
  gap: 10px;
  flex: 1;
  color: var(--muted);
  min-height: 150px;
}
.empty svg {
  color: #79aa9c;
}
.empty .actions {
  gap: 22px;
}
@media (min-width: 1081px) and (max-height: 1140px) {
  th,
  td {
    padding-block: clamp(4px, 1.8dvh - 13px, 7px);
  }
}
@container (max-width:496px) {
  td,
  th {
    font-size: 13px;
    padding: 10px 4px;
  }
  tr > :first-child {
    width: 18%;
  }
  tr > :nth-child(2) {
    width: 24%;
  }
  td small {
    display: block;
  }
}
@container (max-width:345px) {
  td,
  th {
    font-size: 12px;
    padding-inline: 2px;
  }
}
</style>
