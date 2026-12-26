<script setup lang="ts">
import { computed, ref } from "vue";
import {
  ArrowUpRight,
  Calculator,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ClipboardList,
} from "lucide-vue-next";
import { accountIds, type AccountId } from "../../domain/types";
import { useBook } from "../context";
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
const summaryPanel = ref<HTMLElement>();
const anchor = ref("");
const date = computed(() => anchor.value || today.value);
const metric = ref<Metric>("silverWan");
const price = computed(() => book.value.settings.settings.eggPriceWan);
const unit = computed(() => metrics[metric.value].unit);
const estimated = computed(() => metric.value === "equivalent");
const range = computed(() => dateRange(date.value, period.value));
const end = computed(() => (range.value.to < today.value ? range.value.to : today.value));
const periodDays = computed(() => 1 + (Date.parse(end.value) - Date.parse(range.value.from)) / 86_400_000);
const label = computed(() => (range.value.from === end.value ? end.value : range.value.from + " 至 " + end.value));
const step = (way: number) => {
  const next = way > 0 ? shiftDay(range.value.to, 1) : shiftDay(range.value.from, -1);
  anchor.value = next >= today.value ? "" : next;
};
function pickDay(value: string) {
  pickPeriod("day", value);
}
function inspectDay(value: string) {
  pickDay(value);
  summaryPanel.value?.scrollIntoView({ block: "nearest" });
}
function selectAccount(id?: AccountId) {
  emit("select", id === props.account ? undefined : id);
  summaryPanel.value?.scrollIntoView({ block: "nearest" });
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
const rows = computed(() => [...accountIds, undefined].map((id) => ({
  id,
  totals: read(id),
})));
const totals = computed(() => rows.value.find((row) => row.id === props.account)!.totals);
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
    <section ref="summaryPanel" class="panel summary-panel" aria-label="核算结果">
      <div class="period-controls">
        <div class="tabs" role="group" aria-label="统计周期">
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
        <button v-if="date !== today" class="text-action reset" @click="anchor = ''">回到今天</button>
        <select v-model="metric" aria-label="收支资源">
          <option v-for="(item, key) in metrics" :key="key" :value="key">
            {{ key === "equivalent" ? "银加蛋估值" : item.title }}
          </option>
        </select>
      </div>
      <div class="statement" aria-live="polite">
        <div class="period-label muted">
          <span>{{ label }}</span>
          <div class="coverage">
            <span>{{ account || "五号合计" }} · 已核算 {{ totals.days }} 天</span>
            <span v-if="totals.days < periodDays">共 {{ periodDays }} 天</span>
          </div>
        </div>
        <div v-if="empty" class="first-step">
          <div>
            <h2>还没有库存记录</h2>
            <p>{{ reason }}</p>
          </div>
          <button class="btn primary" @click="inventory(end)"><ClipboardList :size="16" />首次盘点</button>
        </div>
        <div v-else class="figures">
          <div>
            <span>{{ estimated ? "估算所得" : "实际所得" }}</span>
            <div class="value"><strong :class="tone(totals.income)">{{ fmt(totals.income, true) }}</strong><small>{{ unit }}</small></div>
          </div>
          <div>
            <span>发生支出</span>
            <div class="value"><strong>{{ fmt(totals.expense) }}</strong><small>{{ unit }}</small></div>
          </div>
          <div>
            <span>库存净变</span>
            <div class="value"><strong>{{ fmt(totals.net, true) }}</strong><small>{{ unit }}</small></div>
          </div>
          <div>
            <span>待核算支出</span>
            <div class="value"><strong>{{ fmt(totals.pending) }}</strong><small>{{ unit }}</small></div>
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
          {{ totals.pendingCount ? "本期待核算 " + totals.pendingCount + " 笔" : "本期流水"
          }}<ArrowUpRight :size="15" />
        </button>
      </div>
    </section>
    <section class="by-account" aria-label="五号收支对照">
      <div class="section-head">
        <h2>分账号汇总</h2>
        <span class="muted">{{ metrics[metric].title }}（{{ unit }}）</span>
      </div>
      <table aria-label="分账号收支">
        <thead>
          <tr>
            <th scope="col">账号</th>
            <th scope="col">{{ estimated ? "估值" : "所得" }}</th>
            <th scope="col">支出</th>
            <th scope="col">净变</th>
            <th scope="col">待核算</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id ?? 'all'" :class="{ selected: row.id === account, total: !row.id }">
            <th scope="row">
              <button class="select-account" :aria-pressed="row.id === account" @click="selectAccount(row.id)">
                {{ row.id || "合计" }}
              </button>
            </th>
            <td :class="tone(row.totals.income)">{{ fmt(row.totals.income, true) }}</td>
            <td>{{ empty ? "—" : fmt(row.totals.expense) }}</td>
            <td>{{ fmt(row.totals.net, true) }}</td>
            <td>{{ empty ? "—" : fmt(row.totals.pending) }}</td>
          </tr>
        </tbody>
      </table>
    </section>
    <Trend class="period-trend" :ledger="ledger" :metric="metric" :end="end" :price="price" :account="account" @pick="inspectDay" />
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
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  font-variant-numeric: tabular-nums;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 4px;
}
.summary-panel, .overview .calendar, .overview .period-trend, .intervals {
  min-width: 0;
  background: transparent;
  border: 0;
  border-radius: 0;
}
.summary-panel, .overview .calendar, .intervals { grid-column: 1/-1; }
.summary-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  scroll-margin-block: 70px;
  padding: 16px 20px 6px;
  border-bottom: 1px solid var(--line);
}
.period-controls, .notice, .section-head, .explain, .first-step, .period-label, .coverage {
  display: flex;
  align-items: center;
  gap: 12px;
}
.period-controls, .period-label { flex-wrap: wrap; }
.period-controls .tabs button { padding-inline: 17px; }
.period-controls .tabs button.active { box-shadow: none; }
.period-controls select { margin-left: auto; width: auto; }
.dates {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) 34px;
  border-radius: 4px;
  border: 1px solid var(--border);
}
.dates input[type="date"] {
  min-width: 0;
  width: 149px;
  background: transparent;
  border: 0;
  padding: 3px 6px;
  min-height: 32px;
}
.dates button {
  min-height: 32px;
  border: 0;
  padding-inline: 4px;
  color: var(--muted);
  background: transparent;
}
.dates button:hover:not(:disabled) { color: var(--accent); background: var(--wash); }
.dates :focus-visible { outline-offset: -2px; }
.statement { padding: 14px 0 4px; }
.period-label { font-size: 13px; line-height: 1.5; gap: 3px 12px; }
.coverage { white-space: nowrap; gap: 8px; }
.figures {
  display: grid;
  grid-template-columns: repeat(4, minmax(0,1fr));
  margin-block: 15px 7px;
}
.figures > div { padding-right: 10px; }
.figures > div + div { padding-left: clamp(14px, 2.6cqw, 36px); border-left: 1px solid var(--line); }
.figures span { color: var(--muted); font-size: 13px; }
.value { line-height: 1.3; margin-top: 4px; overflow-wrap: anywhere; }
.value strong { font-size: clamp(20px, 2.2cqw, 25px); font-weight: 600; }
.value small { margin-left: 5px; font-size: 13px; color: var(--muted); }
.first-step { justify-content: space-between; flex-wrap: wrap; padding-block: 12px; }
.first-step p { color: var(--muted); font-size: 14px; margin-top: 4px; }
.notice, .estimation { margin-top: 10px; font-size: 13px; color: var(--muted); line-height: 1.6; }
.notice { flex-wrap: wrap; gap: 4px 12px; }
.explain { align-items: flex-start; justify-content: space-between; }
.explain summary, .text-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 35px;
  font-size: 13px;
  font-weight: 550;
  color: var(--blue);
  white-space: nowrap;
  cursor: pointer;
}
.explain summary::-webkit-details-marker, .intervals summary::-webkit-details-marker { display: none; }
.explain details[open] summary svg:last-child, .intervals details[open] summary svg { transform: rotate(180deg); }
.explain p, .interval-detail p { font-size: 13px; line-height: 1.75; margin-block: 4px; }
.text-action:hover, .explain summary:hover { text-decoration: underline; text-underline-offset: 3px; }

.by-account { padding: 16px 20px; min-width: 0; }
.section-head {
  justify-content: space-between;
  min-height: 32px;
  font-size: 13px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.by-account table { width: 100%; table-layout: fixed; }
.by-account :is(th,td) {
  text-align: right;
  color: inherit;
  background: inherit;
  font-size: 14px;
  line-height: 1.5;
  white-space: normal;
  overflow-wrap: anywhere;
  padding: 8px;
  border-bottom: 1px solid var(--line);
}
.by-account thead th { background: var(--wash); font-size: 13px; color: var(--muted); font-weight: 500; }
.by-account th:first-child { text-align: left; width: 16%; }
.by-account tbody th { padding: 0 8px; }
.by-account tbody tr { position: relative; }
.by-account tbody .selected { background: var(--soft); }
.by-account tbody tr:hover { background: var(--wash); }
.by-account .total > * { font-weight: 600; border: none; }
.by-account .positive { color: var(--accent); }
.by-account .negative { color: var(--red); }
.select-account { min-height: 38px; text-align: left; color: var(--accent); font-weight: 600; }
.select-account::after { content: ""; position: absolute; inset: 0; }
.select-account:hover { text-decoration: underline; }
.overview .period-trend { border-left: 1px solid var(--line); padding: 16px 20px; }
.overview .calendar, .intervals { border-top: 1px solid var(--line); padding-inline: 20px; }
.intervals { padding-block: 14px 4px; }
.intervals summary {
  cursor: pointer;
  display: grid;
  grid-template-columns: minmax(0,1fr) auto minmax(12%,auto) auto;
  align-items: center;
  gap: 14px;
  font-size: 14px;
  padding-block: 11px;
  border-top: 1px solid var(--line);
}
.intervals summary:hover, .intervals details[open] summary { color: var(--blue); }
.intervals summary strong { text-align: right; }
.period-pair { display: flex; flex-wrap: wrap; gap: 5px; }
.period-tag { font-size: 12px; color: var(--muted); }
.period-tag.warning { color: var(--red); }
.interval-detail { padding-bottom: 12px; }
.interval-detail .text-action { margin-right: 16px; }


@container ledger (max-width: 880px) {
  .overview { grid-template-columns: minmax(0,1fr); }
  .overview .period-trend { border-left: none; border-top: 1px solid var(--line); }
}
@container ledger (max-width: 640px) {
  .summary-panel { padding: 12px 12px 4px; }
  .period-controls { gap: 8px; }
  .period-controls .tabs button { padding-inline: 12px; }
  .period-controls select { max-width: 50%; padding-inline: 6px; }
  .dates { order: 2; flex: 1 1 211px; min-width: 0; }
  .dates input[type="date"] { width: 100%; min-height: 36px; }
  .reset { order: 3; }
  .statement { padding-block: 10px 0; }
  .period-label { font-size: 12px; }
  .figures { grid-template-columns: repeat(2,minmax(0,1fr)); row-gap: 12px; }
  .figures > div:nth-child(3) { border-left: none; padding-left: 0; }
  .figures > div { padding-right: 3px; }
  .first-step { padding-block: 12px 5px; }
  .first-step p { font-size: 13px; }
  .section-head { font-size: 12px; }
  .by-account, .overview .period-trend, .overview .calendar, .intervals { padding-inline: 12px; }
  .by-account :is(th,td), .by-account tbody th { font-size: 13px; padding-inline: 2px; }
  .intervals summary { grid-template-columns: minmax(0,1fr) auto auto; font-size: 13px; gap: 7px; }
  .period-pair { display: grid; }
  .period-tag { grid-row: 2; grid-column: 1/-1; }
}
@container ledger (max-width: 350px) {
  .period-controls .tabs button { padding-inline: 8px; }
  .by-account :is(th,td), .by-account tbody th { font-size: 12px; }
  .value strong { font-size: 18px; }
}
</style>
