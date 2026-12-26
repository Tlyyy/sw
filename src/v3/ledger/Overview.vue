<script setup lang="ts">
import { computed, ref } from "vue";
import {
  ArrowUpRight,
  Calculator,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ClipboardList,
} from "lucide-vue-next";
import { accountIds, type AccountId } from "../../domain/types";
import { useBook } from "../context";
import Account from "../Account.vue";
import { dateRange, report, shiftDay, type Ledger, type Metric } from "./engine";
import { clock, downloadCsv, fmt, metrics, tone } from "./display";
import Trend from "./Trend.vue";
import IncomeCalendar from "./IncomeCalendar.vue";

const props = defineProps<{ ledger: Ledger; account?: AccountId }>();
const emit = defineEmits<{
  select: [account?: AccountId];
  entries: [filter: { settledOn?: string; pending?: boolean; from?: string; to?: string }];
}>();
const { book, today, inventory, toast } = useBook();
const periods = { day: "日", week: "周", month: "月" };
const period = ref<keyof typeof periods>("week");
const anchor = ref("");
const date = computed(() => anchor.value || today.value);
const metric = ref<Metric>("silverWan");
const price = computed(() => book.value.settings.settings.eggPriceWan);
const unit = computed(() => metrics[metric.value].unit);
const estimated = computed(() => metric.value === "equivalent");
const range = computed(() => dateRange(date.value, period.value));
const end = computed(() => (range.value.to < today.value ? range.value.to : today.value));
const label = computed(() => (range.value.from === end.value ? end.value : range.value.from + " 至 " + end.value));
const step = (way: number) => {
  const next = way > 0 ? shiftDay(range.value.to, 1) : shiftDay(range.value.from, -1);
  anchor.value = next >= today.value ? "" : next;
};
function pickDay(value: string) {
  pickPeriod("day", value);
}
function pickPeriod(key: keyof typeof periods, value = "") {
  period.value = key;
  anchor.value = value;
}
function setDate(event: Event) {
  const input = event.target as HTMLInputElement;
  if (!input.value || !input.validity.valid) input.value = date.value;
  else anchor.value = input.value;
}
const read = (id?: AccountId) => report(props.ledger, range.value.from, end.value, id, metric.value, price.value);
const rows = computed(() => [...accountIds, undefined].map((id) => ({ id, totals: read(id) })));
const totals = computed(() => rows.value.find((row) => row.id === props.account)!.totals);
const maximumIncome = computed(() =>
  Math.max(0, ...rows.value.filter((r) => r.id).map((r) => Math.abs(r.totals.income ?? 0))),
);
const empty = computed(() => !props.ledger.snapshots.length && !props.ledger.rows.length);
const intervals = computed(() =>
  [...totals.value.included, ...totals.value.crossing]
    .sort((a, b) => b.to.effectiveDate.localeCompare(a.to.effectiveDate))
    .map((pair) => ({
      ...pair,
      outside: totals.value.crossing.includes(pair),
      result: report(
        props.ledger,
        shiftDay(pair.from.effectiveDate, 1),
        pair.to.effectiveDate,
        props.account,
        metric.value,
        price.value,
      ),
      count: pair.entries.filter((e) => !props.account || e.accountId === props.account).length,
    })),
);
const reason = computed(() => {
  if (totals.value.days) return "盘点中有未填写的内丹碎片数量。";
  if (totals.value.crossing.length) return "盘点跨过所选时段，整段所得见下方明细。";
  if (!props.ledger.snapshots.length) return "先盘点五个账号的库存，下一次盘点后即可核算所得。";
  return "这段时间缺少可配对的盘点记录。";
});

function exportReport() {
  const chosen = rows.value.filter((row) => !props.account || row.id === props.account);
  const resource = metrics[metric.value].title + "（" + unit.value + "）";
  downloadCsv("收支-" + (props.account || "合计") + "-" + range.value.from + "-" + end.value, [
    [
      "账号",
      "开始日期",
      "结束日期",
      "资源",
      "核算天数",
      estimated.value ? "估算所得" : "实际所得",
      "发生支出",
      "库存净变",
      "待核算支出",
      "核算内支出",
      "净转入",
      "净调增",
      "其中已记收入",
      "普通蛋估价（万）",
    ],
    ...chosen.map(({ id, totals: t }) => [
      id ?? "合计",
      range.value.from,
      end.value,
      resource,
      t.days,
      t.income,
      t.expense,
      t.net,
      t.pending,
      t.applied,
      t.transfer,
      t.adjustment,
      t.marked,
      estimated.value ? price.value : null,
    ]),
    [],
    [
      "区间明细",
      "上次盘点",
      "本次盘点",
      "天数",
      "整段所得",
      "库存净变",
      "核算内支出",
      "净转入",
      "净调增",
      "其中已记收入",
    ],
    ...intervals.value.map((i) => [
      i.outside ? "跨期未计入" : "已计入",
      i.from.effectiveDate + " " + clock(i.from.recordedAt),
      i.to.effectiveDate + " " + clock(i.to.recordedAt),
      i.days,
      i.result.income,
      i.result.net,
      i.result.applied,
      i.result.transfer,
      i.result.adjustment,
      i.result.marked,
    ]),
  ]);
  toast("已导出所选时段的收支与核算明细");
}
defineExpose({ exportReport, pickDay, pickPeriod, date });
</script>

<template>
  <div class="overview">
    <section class="panel summary-panel" aria-label="核算结果">
      <div class="period-controls">
        <div class="tabs" aria-label="统计周期">
          <button
            v-for="(text, key) in periods"
            :key="key"
            :aria-pressed="key === period"
            :class="{ active: period === key }"
            @click="period = key"
          >
            {{ text }}
          </button>
        </div>
        <div class="dates">
          <button class="btn small" :aria-label="'上一' + periods[period]" @click="step(-1)">
            <ChevronLeft :size="16" />
          </button>
          <input type="date" aria-label="报表日期" :value="date" :max="today" min="1000-01-01" @change="setDate" />
          <button
            class="btn small"
            :aria-label="'下一' + periods[period]"
            :disabled="end === today"
            @click="step(1)"
          >
            <ChevronRight :size="16" />
          </button>
        </div>
        <button v-if="end !== today" class="text-action" @click="anchor = ''">回到今天</button>
        <select v-model="metric" aria-label="收支资源">
          <option v-for="(item, key) in metrics" :key="key" :value="key">
            {{ key === "equivalent" ? "银加蛋估值" : item.title }}
          </option>
        </select>
      </div>
      <div class="statement" aria-live="polite">
        <div class="period-label">
          <CalendarRange :size="15" aria-hidden="true" />{{ label }} · {{ account || "五号合计" }} · 已核算
          {{ totals.days }} 天
        </div>
        <div v-if="empty" class="first-step">
          <div>
            <h2>从第一次盘点开始</h2>
            <p>{{ reason }}</p>
          </div>
          <button class="btn" @click="inventory(end)"><ClipboardList :size="16" />首次盘点</button>
        </div>
        <div v-else class="figures">
          <div>
            <span>{{ estimated ? "估算所得" : "实际所得" }}（{{ unit }}）</span>
            <strong :class="tone(totals.income)">{{ fmt(totals.income, true) }}</strong>
          </div>
          <div>
            <span>发生支出（{{ unit }}）</span><strong>{{ fmt(totals.expense) }}</strong>
          </div>
          <div>
            <span>库存净变（{{ unit }}）</span><strong>{{ fmt(totals.net, true) }}</strong>
          </div>
          <div>
            <span>待核算支出（{{ unit }}）</span><strong>{{ fmt(totals.pending) }}</strong>
          </div>
        </div>
        <div v-if="!empty && totals.income === null" class="notice">
          <span>{{ reason }}</span>
          <button class="text-action" @click="inventory(end)">
            {{ ledger.snapshots.length ? "补录库存" : "首次盘点" }}
          </button>
        </div>
        <p v-if="estimated" class="estimation">按当前普通蛋单价 {{ fmt(price) }} 万估值，不代表实际银子收入。</p>
      </div>
      <div class="explain">
        <details>
          <summary><Calculator :size="15" />核算依据<ChevronDown :size="14" /></summary>
          <p>所得 = 库存净变 + 两次盘点间的支出 − 净转入 − 净调增。已记收入已反映在余额里，不重复相加。</p>
          <p v-if="totals.days">
            核算内支出 {{ fmt(totals.applied) }} {{ unit }}，净转入 {{ fmt(totals.transfer, true) }}
            {{ unit }}，净调增 {{ fmt(totals.adjustment, true) }} {{ unit }}。已记收入 {{ fmt(totals.marked) }}
            {{ unit }}。
          </p>
          <p>支出按发生日期统计。核算从上次盘点之后算到本次盘点时刻，跨期不拆分。转入、转出仅用于账目调整。</p>
        </details>
        <button
          class="text-action"
          @click="emit('entries', { from: range.from, to: end, pending: !!totals.pendingCount })"
        >
          {{ totals.pendingCount ? "待核算 " + totals.pendingCount + " 笔" : "本期流水"
          }}<ArrowUpRight :size="15" />
        </button>
      </div>
    </section>
    <div class="comparisons panel">
      <Trend :ledger="ledger" :metric="metric" :end="end" :price="price" :account="account" @pick="pickDay" />
      <section class="by-account">
        <div class="section-head">
          <h2>各号收支</h2>
          <span class="muted">{{ metrics[metric].title }} · {{ unit }}</span>
        </div>
        <div v-if="empty" class="accounts-empty">
          <button
            v-for="id in accountIds"
            :key="id"
            :aria-pressed="id === account"
            @click="emit('select', id === account ? undefined : id)"
          >
            <Account :id="id" />
            <span>{{ id === account ? "已选中" : "等待盘点" }}</span>
            <ChevronRight :size="14" />
          </button>
        </div>
        <table v-else>
          <thead>
            <tr>
              <th>账号</th>
              <th>{{ estimated ? "估值" : "所得" }}</th>
              <th>支出</th>
              <th>净变</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id ?? 'all'" :class="{ selected: row.id === account }">
              <td>
                <button class="select-account" :aria-pressed="row.id === account" @click="emit('select', row.id)">
                  <Account v-if="row.id" :id="row.id" /><strong v-else>合计</strong>
                </button>
              </td>
              <td :class="tone(row.totals.income)" class="income-value">
                {{ fmt(row.totals.income, true) }}
                <i
                  v-if="row.id && row.totals.income && maximumIncome"
                  aria-hidden="true"
                  :style="{ width: (Math.abs(row.totals.income) / maximumIncome) * 90 + '%' }"
                />
              </td>
              <td>{{ fmt(row.totals.expense) }}</td>
              <td>{{ fmt(row.totals.net, true) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
    <IncomeCalendar
      :ledger="ledger"
      :account="account"
      :date="date"
      :today="today"
      :metric="metric"
      :price="price"
      @pick="pickDay"
    />
    <section v-if="intervals.length" class="panel intervals">
      <div class="section-head">
        <h2>盘点核算明细</h2>
        <span class="muted">{{ account || "五号合计" }} · {{ metrics[metric].title }}</span>
      </div>
      <details v-for="item in intervals" :key="item.to.effectiveDate">
        <summary>
          <span class="period-pair">
            <span>{{ item.from.effectiveDate }} {{ clock(item.from.recordedAt) }}</span>
            <span>至 {{ item.to.effectiveDate }} {{ clock(item.to.recordedAt) }}</span>
          </span>
          <span class="period-tag" :class="{ warning: item.outside }">
            {{ item.days }} 天{{ item.outside ? " · 跨期未计入" : "" }}
          </span>
          <strong :class="tone(item.result.income)">{{ fmt(item.result.income, true) }} {{ unit }}</strong
          ><ChevronDown :size="16" />
        </summary>
        <div class="interval-detail">
          <p>
            库存净变 {{ fmt(item.result.net, true) }}，支出 {{ fmt(item.result.applied) }}，净转入
            {{ fmt(item.result.transfer, true) }}，净调增 {{ fmt(item.result.adjustment, true) }}。其中已记收入
            {{ fmt(item.result.marked) }} {{ unit }}。
          </p>
          <button class="text-action" @click="inventory(item.from.effectiveDate)">上次盘点</button>
          <button class="text-action" @click="inventory(item.to.effectiveDate)">本次盘点</button>
          <button
            v-if="item.count"
            class="text-action"
            @click="emit('entries', { settledOn: item.to.effectiveDate })"
          >
            核对 {{ item.count }} 笔流水
          </button>
        </div>
      </details>
    </section>
  </div>
</template>

<style scoped>
.overview {
  display: grid;
  gap: 20px;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.summary-panel {
  padding: 0;
  border-color: #d1dfda;
  box-shadow: 0 4px 16px #102e2508;
}
.period-controls {
  padding: 14px 20px;
}
.statement {
  color: #fff;
  background: linear-gradient(113deg, #0e332f, #124d43 68%, #16604d);
  padding: 22px clamp(20px, 2.3vw, 32px) 24px;
}
.first-step {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.first-step h2 {
  color: white;
  font-size: clamp(22px, 2.1vw, 29px);
  font-weight: 620;
}
.first-step p {
  color: #d4eae1;
  font-size: 14px;
  margin-top: 6px;
  line-height: 1.75;
}
.first-step .btn {
  background: #e4f6ec;
  color: #103d32;
  border: 0;
}
.first-step .btn:hover {
  background: white;
}
.statement :focus-visible {
  outline: 3px solid #f5ce87;
}
.period-controls,
.dates,
.notice,
.explain,
.section-head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.dates {
  gap: 5px;
  flex-wrap: nowrap;
}
.dates input {
  width: 155px;
  min-width: 0;
}
.dates button {
  min-width: 32px;
  padding-inline: 6px;
}
.period-controls select {
  margin-left: auto;
  width: auto;
}
.period-controls .tabs button {
  padding-inline: 18px;
}
.period-label {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
  color: #d0e6dd;
  font-size: 13px;
}
.period-label svg {
  color: #eac585;
}
.figures {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.figures div {
  display: grid;
  gap: 6px;
  grid-template-rows: auto 1fr;
  align-items: center;
}
.figures div + div {
  padding-left: clamp(12px, 2vw, 32px);
  border-left: 1px solid #ffffff2e;
}
.figures span {
  color: #cde1da;
  font-size: 13px;
}
.figures strong {
  font-size: clamp(23px, 2.5vw, 34px);
  font-weight: 650;
  letter-spacing: -0.025em;
  overflow-wrap: anywhere;
  line-height: 1.2;
}
.figures strong.positive {
  color: #92f1c5;
}
.figures strong.negative {
  color: #ffb09b;
}
.figures div:first-child strong {
  font-size: clamp(28px, 3.1vw, 42px);
}
.figures div:last-child strong {
  color: #f2d6a4;
}
.notice {
  margin-top: 18px;
  padding-top: 14px;
  color: #d2e9df;
  border-top: 1px solid #ffffff2e;
  justify-content: space-between;
  font-size: 14px;
}
.notice .text-action {
  color: #fece84;
}
.estimation {
  color: #f2d6a4;
  font-size: 13px;
  margin-top: 12px;
}
.explain {
  align-items: flex-start;
  flex-wrap: nowrap;
  padding: 8px 20px;
  justify-content: space-between;
}
.explain summary,
.explain .text-action {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 34px;
}
.explain summary::-webkit-details-marker {
  display: none;
}
.explain details[open] summary svg:last-child {
  transform: rotate(180deg);
}
.explain summary,
.text-action {
  font-size: 13px;
  font-weight: 600;
  color: var(--accent);
  line-height: 22px;
  cursor: pointer;
}
.text-action {
  padding: 0;
  border: 0;
  background: none;
  white-space: nowrap;
}
.text-action:hover,
.select-account:hover {
  text-decoration: underline;
}
.explain p,
.interval-detail p {
  font-size: 13px;
  line-height: 1.7;
  margin: 6px 0;
}
.comparisons {
  display: grid;
  grid-template-columns: minmax(0, 1.14fr) minmax(0, 1fr);
  padding: 0;
  gap: 0;
}
.comparisons :deep(.trend) {
  border: 0;
  background: none;
  box-shadow: none;
}
.comparisons > * {
  padding: clamp(18px, 2.2vw, 28px);
}
.section-head {
  justify-content: space-between;
  font-size: 13px;
  margin-bottom: 14px;
}
.section-head h2 {
  margin: 0;
}
.by-account {
  min-width: 0;
  border-left: 1px solid var(--line);
}
.accounts-empty button {
  width: 100%;
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  gap: 10px;
  padding: 12px 8px;
  color: var(--muted);
  font-size: 13px;
  border-bottom: 1px solid var(--line);
}
.accounts-empty button:last-child {
  border: 0;
}
.accounts-empty button:is(:hover, [aria-pressed="true"]) {
  color: var(--accent);
  background: var(--soft);
}
.by-account tbody tr:hover {
  background: #f4faf6;
}
.income-value {
  position: relative;
  font-weight: 650;
}
.income-value i {
  position: absolute;
  right: 6px;
  bottom: 3px;
  height: 3px;
  border-radius: 2px;
  background: currentColor;
  opacity: 0.42;
}
.by-account table {
  min-width: 0;
  width: 100%;
  table-layout: fixed;
}
.by-account :is(th, td) {
  padding: 9px 6px;
  text-align: right;
  white-space: normal;
  overflow-wrap: anywhere;
}
.by-account :is(th, td):first-child {
  width: 24%;
  text-align: left;
}
.by-account tr:last-child {
  font-weight: 650;
}
.by-account .selected {
  background: var(--soft);
}
.select-account {
  background: none;
  border: 0;
  padding: 0;
  color: var(--ink);
}
.intervals summary {
  cursor: pointer;
  display: grid;
  grid-template-columns: 1fr auto minmax(12%, auto) auto;
  align-items: center;
  gap: 14px;
  font-size: 14px;
  padding-block: 16px;
  border-top: 1px solid var(--line);
}
.intervals summary::-webkit-details-marker {
  display: none;
}
.intervals details[open] summary svg {
  transform: rotate(180deg);
}
.intervals summary strong {
  text-align: right;
}
.period-pair {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.period-tag {
  font-size: 12px;
  color: var(--muted);
}
.period-tag.warning {
  color: var(--red);
}
.interval-detail {
  padding: 0 0 16px;
}
.interval-detail .text-action {
  margin-right: 16px;
}
@media (max-width: 920px) {
  .comparisons {
    grid-template-columns: minmax(0, 1fr);
  }
  .by-account {
    border-left: 0;
    border-top: 1px solid var(--line);
  }
}
@media (max-width: 760px) {
  .overview {
    gap: 14px;
  }
  .period-controls {
    gap: 10px;
    padding: 12px 14px;
  }
  .comparisons > * {
    padding: 16px;
  }
  .statement {
    padding: 17px 16px;
  }
  .first-step {
    gap: 12px;
  }
  .first-step .btn {
    min-height: 38px;
  }
  .first-step p {
    font-size: 13px;
  }
  .explain {
    padding: 6px 14px;
  }
  .period-controls .tabs button {
    padding-inline: 10px;
  }
  .period-controls select {
    max-width: 53%;
    padding-inline: 6px;
  }
  .dates {
    order: 3;
    flex: 1;
  }
  .dates input {
    width: 0;
    flex: 1;
    min-width: 138px;
    padding-inline: 6px;
  }
  .dates button {
    min-width: 38px;
  }
  .period-controls > .text-action {
    order: 4;
  }
  .period-label {
    font-size: 12px;
    margin-bottom: 12px;
    line-height: 1.6;
  }
  .figures {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 16px;
  }
  .figures div:nth-child(3) {
    border-left: none;
    padding-left: 0;
  }
  .figures span,
  .notice {
    font-size: 12px;
  }
  .by-account :is(th, td) {
    font-size: 13px;
    padding-inline: 3px;
  }
  .by-account :is(th, td):first-child {
    width: 74px;
  }
  .intervals summary {
    grid-template-columns: 1fr auto auto;
    font-size: 13px;
    gap: 7px;
  }
  .period-pair {
    display: grid;
  }
  .period-tag {
    grid-row: 2;
    grid-column: 1/-1;
  }
}
</style>
