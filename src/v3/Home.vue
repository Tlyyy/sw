<script setup lang="ts">
import { computed, ref } from "vue";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronRight,
  CalendarDays,
  PenLine,
  Plus,
  TableProperties,
} from "lucide-vue-next";
import { accountIds } from "../domain/types";
import AccountArchive from "./home/AccountArchive.vue";
import { balances, fields, orderedRows, type Field } from "./home/balances";
import { useBook } from "./context";
import { balanceOf, dateRange, reconcile, report, shiftDay } from "./ledger/engine";
import { fmt, tone, shortDay } from "./ledger/display";
import Trend from "./ledger/Trend.vue";
import Account from "./Account.vue";

const emit = defineEmits<{ manage: [] }>();
const { book, today, go, inventory, record } = useBook();
const series = computed(() => reconcile(book.value));
const dates = computed(() => series.value.snapshots.filter((p) => p.effectiveDate <= today.value).reverse());
const chosenDate = ref("");
const pos = computed(() =>
  Math.max(
    0,
    dates.value.findIndex((p) => p.effectiveDate === chosenDate.value),
  ),
);
const last = computed(() => dates.value[pos.value]);
const end = computed(() => last.value?.effectiveDate ?? today.value);
const previous = computed(() => dates.value[pos.value + 1]);
const hasToday = computed(() => dates.value[0]?.effectiveDate === today.value);
const selected = ref(0);
const petIndex = ref(0);
const inventoryView = computed(() => balances(series.value, last.value, previous.value));
const sum = computed(() => inventoryView.value.sum);
const pending = computed(
  () =>
    series.value.rows.filter((r) => r.status === "pending" && r.entry.effectiveDate <= today.value).length,
);
const periods = computed(() =>
  (["day", "week", "month"] as const).map((key, i) => {
    const { from } = dateRange(end.value, key);
    const m = report(series.value, from, end.value);
    return { key, caption: ["今日所得", "本周所得", "本月所得"][i], value: m.income, days: m.days };
  }),
);
const historyRows = computed(() =>
  dates.value.slice(pos.value, pos.value + 7).map((point, i) => {
    const date = point.effectiveDate;
    const prev = dates.value[pos.value + i + 1];
    const m = prev ? report(series.value, shiftDay(prev.effectiveDate, 1), date) : null;
    return {
      date,
      stock: balanceOf(point).silverWan,
      net: m?.net ?? null,
      expense: m?.applied ?? null,
      income: m?.income ?? null,
    };
  }),
);
const sortKey = ref<Field>();
const order = ref(-1);
function sort(key: Field) {
  if (sortKey.value !== key) {
    sortKey.value = key;
    order.value = -1;
  } else if (order.value === -1) order.value = 1;
  else sortKey.value = undefined;
}
const rows = computed(() => orderedRows(inventoryView.value, sortKey.value, order.value));
const showArchive = ref(false);
function pick(i: number) {
  selected.value = i;
  petIndex.value = 0;
}
function details(i: number) {
  pick(i);
  showArchive.value = true;
}
function signed(key: Field) {
  return key === "net" || key === "income";
}
</script>

<template>
  <div class="page overview">
    <div class="page-head">
      <div class="headline">
        <h1>库存总览</h1>
        <label v-if="last" class="date"
          ><CalendarDays :size="15" />
          <select
            aria-label="查看盘点日期"
            :value="end"
            @change="chosenDate = ($event.target as HTMLSelectElement).value"
          >
            <option v-for="(d, i) in dates" :key="d.effectiveDate" :value="d.effectiveDate">
              {{ d.effectiveDate }}{{ i === 0 ? " · 最近" : "" }}
            </option>
          </select></label
        >
        <span v-else class="muted">{{ today }}</span>
      </div>
      <div class="actions">
        <button
          class="btn"
          aria-label="记一笔"
          :title="'为 ' + accountIds[selected] + ' 记一笔'"
          @click="record(accountIds[selected])"
        >
          <PenLine :size="15" />记一笔
        </button>
        <button class="btn primary" @click="inventory()">
          <Plus :size="17" />{{ hasToday ? "更新今日库存" : "记录今日库存" }}
        </button>
      </div>
    </div>
    <section class="panel sheet" aria-label="五号合计">
      <header>
        <div class="label">
          <TableProperties :size="17" />
          <h2>{{ showArchive ? "五号档案" : "账号概况" }}</h2>
          <span class="unit" v-if="!showArchive">金额单位 · 万</span>
        </div>
        <div class="tabs">
          <button :class="{ active: !showArchive }" :aria-pressed="!showArchive" @click="showArchive = false">
            库存
          </button>
          <button :class="{ active: showArchive }" :aria-pressed="showArchive" @click="showArchive = true">
            档案
          </button>
        </div>
      </header>
      <template v-if="!showArchive">
        <div class="scroll">
          <table class="balance">
            <thead>
              <tr>
                <th scope="col">账号</th>
                <th
                  v-for="f in fields"
                  :key="f.key"
                  scope="col"
                  :class="f.key"
                  :aria-sort="sortKey === f.key ? (order === 1 ? 'ascending' : 'descending') : 'none'"
                >
                  <button @click="sort(f.key)">
                    {{ f.label
                    }}<component
                      :is="sortKey !== f.key ? ArrowUpDown : order === 1 ? ArrowUp : ArrowDown"
                      :size="12"
                    />
                  </button>
                </th>
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in rows" :key="r.id" :class="{ chosen: r.i === selected }" @click="pick(r.i)">
                <th scope="row">
                  <button
                    :aria-label="'切换到 ' + r.id"
                    :aria-pressed="selected === r.i"
                    @click.stop="pick(r.i)"
                  >
                    <Account :id="r.id" />
                  </button>
                </th>
                <td
                  v-for="f in fields"
                  :key="f.key"
                  :class="[f.key, signed(f.key) ? tone(r[f.key]) : '', { muted: r[f.key] === null }]"
                >
                  {{ fmt(r[f.key], signed(f.key)) }}
                </td>
                <td>
                  <button
                    class="link"
                    :aria-label="r.id + ' 记账'"
                    @click.stop="
                      pick(r.i);
                      record(r.id);
                    "
                  >
                    记账</button
                  ><button class="link" :aria-label="r.id + ' 详情'" @click.stop="details(r.i)">详情</button>
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">合计</th>
                <td v-for="f in fields" :key="f.key" :class="[f.key, signed(f.key) ? tone(sum[f.key]) : '']">
                  {{ fmt(sum[f.key], signed(f.key)) }}
                </td>
                <td><button class="link" @click="go('ledger', 'inventory')">盘点记录</button></td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div class="note">
          <span v-if="previous"
            >截至 {{ shortDay(end) }}　上次区间所得
            <b :class="tone(sum.income)">{{ fmt(sum.income, true) }} 万</b>　{{
              shortDay(previous.effectiveDate)
            }}
            至 {{ shortDay(end) }} · {{ sum.days }} 天</span
          >
          <span v-else-if="last">截至 {{ shortDay(end) }}，首次盘点为期初余额。</span>
          <span v-else>还没有盘点记录。首次盘点将建立期初余额。</span>
          <button v-if="!last" class="link" @click="emit('manage')">导入已有账本</button>
          <button v-else-if="pos" class="link" @click="chosenDate = ''">回到最近</button>
          <button class="link" v-else-if="pending" @click="go('ledger', 'pending')">
            {{ pending }} 笔待核算 <ChevronRight :size="13" />
          </button>
          <button class="link" v-else @click="go('ledger', end)">收支明细 <ChevronRight :size="13" /></button>
        </div>
      </template>
      <AccountArchive v-else v-model:selected="selected" v-model:pet-index="petIndex" />
    </section>
    <div v-if="last" class="bottom">
      <section class="panel history">
        <header>
          <h2>盘点明细</h2>
          <button class="link" @click="go('ledger', 'inventory')">
            全部记录 <ChevronRight :size="14" />
          </button>
        </header>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>日期</th>
                <th>余额</th>
                <th>净变化</th>
                <th>已核支出</th>
                <th>所得</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in historyRows" :key="row.date" @click="go('ledger', row.date)">
                <td>
                  <button :aria-label="'查看 ' + row.date + ' 收支'">{{ row.date }}</button>
                </td>
                <td>{{ fmt(row.stock) }}</td>
                <td :class="tone(row.net)">{{ fmt(row.net, true) }}</td>
                <td>{{ fmt(row.expense) }}</td>
                <td :class="tone(row.income)">{{ fmt(row.income, true) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <div class="trend">
        <Trend
          :ledger="series"
          :end="end"
          :as-of="end !== today"
          metric="silverWan"
          :price="book.settings.settings.eggPriceWan"
          @pick="(d) => go('ledger', d)"
        />
        <div v-if="end === today" class="periods panel">
          <button
            v-for="p in periods"
            :key="p.key"
            :title="'已核算 ' + p.days + ' 天'"
            @click="go('ledger', p.key)"
          >
            {{ p.caption }}<b :class="tone(p.value)">{{ fmt(p.value, true) }}</b>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.overview {
  gap: 18px;
}
.headline,
.label,
header,
.date,
.note,
.periods,
.link,
.actions,
th button {
  display: flex;
  align-items: center;
  gap: 8px;
}
.headline {
  gap: 18px;
}
.label svg,
.link {
  color: var(--accent);
}
.link {
  display: inline-flex;
  gap: 3px;
  font-weight: 500;
  white-space: nowrap;
  min-height: 28px;
}
.link:hover {
  text-decoration: underline;
}
.date {
  position: relative;
  color: var(--label);
}
.date svg {
  position: absolute;
  left: 10px;
  pointer-events: none;
}
.date select {
  font-size: 13px;
  min-height: 32px;
  padding: 4px 7px 4px 32px;
}
.panel {
  padding: 0;
  overflow: hidden;
}
header,
.note {
  justify-content: space-between;
  gap: 10px;
  padding: 10px 19px;
}
header {
  min-height: 55px;
}
header h2 {
  font-size: 16px;
}
.unit,
.note {
  font-size: 13px;
  color: var(--muted);
}
.unit {
  margin-left: 9px;
}
.tabs button {
  font-size: 13px;
  padding: 4px 15px;
}
.scroll {
  overflow-x: auto;
  scrollbar-width: thin;
}
table {
  white-space: nowrap;
  line-height: 1.5;
}
th,
td {
  text-align: right;
  vertical-align: middle;
  border-bottom: 1px solid var(--line);
  padding: 8px 18px;
  height: 46px;
}
th:first-child,
td:first-child {
  text-align: left;
}
th button {
  justify-content: flex-end;
  gap: 5px;
  width: 100%;
  font-weight: inherit;
}
th:first-child button {
  justify-content: flex-start;
  height: 100%;
}
th svg {
  opacity: 0.6;
}
thead th {
  height: 38px;
  padding-block: 6px;
  background: #f6f8f9;
  border-top: 1px solid var(--line);
  color: var(--label);
}
thead th[aria-sort="ascending"],
thead th[aria-sort="descending"] {
  color: var(--accent);
}
tbody th {
  background: transparent;
  font-size: 14px;
}
td.balance {
  font-weight: 600;
}
tbody tr {
  cursor: pointer;
}
tbody tr:hover {
  background: #f6f9fa;
}
.balance tbody tr.chosen {
  background: #f1f8f5;
}
.chosen th {
  box-shadow: inset 3px 0 var(--accent);
}
td .link {
  font-size: 13px;
}
td .link + .link {
  margin-left: 15px;
}
tfoot td,
tfoot th {
  background: #f7f9fa;
  border-top: 1px solid var(--border);
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}
tfoot td:last-child {
  font-weight: 400;
}
.note {
  border-top: 1px solid var(--line);
  flex-wrap: wrap;
  padding-block: 8px;
}
.note b {
  font-weight: 550;
  margin-left: 6px;
}
.bottom {
  display: grid;
  grid-template-columns: minmax(0, 1.14fr) minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
.history td {
  height: 39px;
  font-size: 13px;
}
.trend {
  display: grid;
  gap: 12px;
  min-width: 0;
}
.trend :deep(.trend-chart) {
  padding: 15px 18px;
}
.periods {
  justify-content: space-evenly;
  padding: 13px 0;
}
.periods button {
  font-size: 13px;
  color: var(--muted);
  flex: 1;
  border-right: 1px solid var(--line);
}
.periods button:last-child {
  border: 0;
}
.periods b {
  display: block;
  font-size: 15px;
}
@media (max-width: 1140px) {
  th,
  td {
    padding-inline: 12px;
  }
  .bottom {
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  }
}
@media (max-width: 970px) {
  .bottom {
    grid-template-columns: minmax(0, 1fr);
  }
  .balance th,
  .balance td {
    padding-inline: 8px;
  }
  .balance td .link + .link {
    margin-left: 10px;
  }
}
@media (max-width: 760px) {
  .page-head {
    gap: 12px;
  }
  .headline,
  .actions {
    width: 100%;
    justify-content: space-between;
    gap: 6px;
  }
  .actions .btn {
    flex: 1;
    min-height: 37px;
    padding: 6px 9px;
  }
  .headline h1 {
    font-size: 20px;
  }
  .date select {
    font-size: 13px !important;
    min-height: 32px;
  }
  .overview,
  .bottom {
    gap: 12px;
  }
  header,
  .note {
    padding: 9px 11px;
  }
  header {
    min-height: 46px;
  }
  header h2 {
    font-size: 15px;
  }
  .unit,
  .label svg {
    display: none;
  }
  .tabs button {
    padding: 4px 10px;
  }
  th,
  td,
  .balance th,
  .balance td {
    font-size: 13px;
    padding: 7px 10px;
  }
  .balance th:first-child {
    position: sticky;
    left: 0;
    background: white;
    border-right: 1px solid var(--line);
  }
  .balance thead th:first-child,
  .balance tfoot th:first-child {
    background: #f6f8f9;
  }
  .balance .chosen th:first-child {
    background: #f1f8f5;
  }
  .note {
    gap: 3px;
    font-size: 12px;
  }
  .history th,
  .history td {
    padding: 7px;
    font-size: 12px;
  }
}
</style>
