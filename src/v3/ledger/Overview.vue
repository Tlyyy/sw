<script setup lang="ts">
import { computed, ref } from "vue";
import {
  ArrowUpRight,
  Calculator,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ClipboardList,
  Coins,
  Egg,
  Gem,
  Hourglass,
  Wallet,
  ArrowLeftRight,
  UsersRound,
} from "lucide-vue-next";
import { accountIds, type AccountId } from "../../domain/types";
import { useBook } from "../context";
import Portrait from "../assets/Portrait.vue";
import { accounts } from "../accounts";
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
const resourceIcon = computed(() => {
  if (metric.value === "innerShards") return Gem;
  if (metric.value === "dedicatedEggs" || metric.value === "regularEggs") return Egg;
  return Coins;
});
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
  avatar: accounts.find((a) => a.id === id)?.avatar,
})));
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
        <button v-if="end !== today" class="text-action reset" @click="anchor = ''">回到今天</button>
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
            <div class="meter" role="progressbar" aria-label="本期核算进度" :aria-valuenow="totals.days"
              :aria-valuemax="periodDays" :aria-valuetext="'本期 ' + periodDays + ' 天，已核算 ' + totals.days + ' 天'">
              <i :style="{width: totals.days / periodDays * 100 + '%'}" />
              <b>{{ totals.days }}/{{ periodDays }}</b>
            </div>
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
            <span><component :is="resourceIcon" :size="16" aria-hidden="true" />{{ estimated ? "估算所得" : "实际所得" }}</span>
            <div class="value"><strong :class="tone(totals.income)">{{ fmt(totals.income, true) }}</strong><small>{{ unit }}</small></div>
          </div>
          <div>
            <span><Wallet :size="16" aria-hidden="true" />发生支出</span>
            <div class="value"><strong>{{ fmt(totals.expense) }}</strong><small>{{ unit }}</small></div>
          </div>
          <div>
            <span><ArrowLeftRight :size="16" aria-hidden="true" />库存净变</span>
            <div class="value"><strong>{{ fmt(totals.net, true) }}</strong><small>{{ unit }}</small></div>
          </div>
          <div>
            <span><Hourglass :size="16" aria-hidden="true" />待核算支出</span>
            <div class="value"><strong :class="{ warning: totals.pending }">{{ fmt(totals.pending) }}</strong><small>{{ unit }}</small></div>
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
        <h2>各号收支</h2>
        <span>{{ metrics[metric].title }} · {{ unit }}</span>
      </div>
      <button
        v-for="row in rows"
        :key="row.id ?? 'all'"
        class="select-account"
        :class="{ selected: row.id === account, total: !row.id, first: row.id === 'FC' }"
        :aria-pressed="row.id === account"
        @click="selectAccount(row.id)"
      >
        <Portrait v-if="row.avatar" :asset="row.avatar" />
        <span v-else class="party"><UsersRound :size="30" /></span>
        <span class="attributes">
          <span class="account-line">
            <strong>{{ row.id ?? "五号合计" }}</strong>
            <span v-if="!empty">{{ estimated ? "估值" : "所得" }}
              <b :class="tone(row.totals.income)">{{ fmt(row.totals.income, true) }}</b>
            </span>
          </span>
          <span v-if="row.id && maximumIncome && row.totals.income !== null" class="meter"
            title="按五号中最高的所得绝对值对比" aria-hidden="true">
            <i :class="{ loss: row.totals.income < 0 }"
              :style="{ width: Math.abs(row.totals.income) / maximumIncome * 100 + '%' }" />
          </span>
          <span v-if="!empty" class="account-line">
            <span>支出 <b>{{ fmt(row.totals.expense) }}</b></span>
            <span>净变 <b>{{ fmt(row.totals.net, true) }}</b></span>
          </span>
          <span v-else>{{ row.id ? "未盘点" : "等待首次盘点" }}</span>
        </span>
      </button>
    </section>
    <Trend :ledger="ledger" :metric="metric" :end="end" :price="price" :account="account" @pick="inspectDay" />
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
  grid-template-columns: clamp(295px, 30%, 364px) minmax(0, 1fr);
  grid-auto-flow: row;
  gap: 12px;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.summary-panel {
  grid-column: 2;
  grid-row: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  background: var(--pet);
  scroll-margin-block: 20px;
  padding: 15px 18px 9px;
}
.period-controls, .dates, .notice, .section-head, .explain, .first-step {
  display: flex;
  align-items: center;
  gap: 12px;
}
.period-controls { flex-wrap: wrap; }
.period-controls .tabs { padding: 3px; }
.period-controls .tabs button { font-size: 14px; padding: 5px 17px; }
.period-controls select, .dates input { min-height: 36px; padding-block: 6px; font-size: 14px; }
.period-controls select { margin-left: auto; width: auto; }
.dates {
  display: grid;
  grid-template-columns: 35px minmax(0, 1fr) 35px;
  gap: 0;
  border-radius: calc(var(--radius) * .7);
  border: 1px solid var(--border); background: var(--wash); box-shadow: var(--inset);
}
.dates input {
  min-width: 0;
  width: 149px;
  background: transparent;
  border: none;
  padding-inline: 6px;
}
.dates button {
  height: 100%;
  min-height: 36px;
  border: 0;
  padding-inline: 4px;
  color: var(--ink);
  background: transparent;
  box-shadow: none;
}
.dates button:hover:not(:disabled) { color: var(--ink); background: var(--selected); box-shadow: inset 0 0 0 2px var(--select-line); }
.dates :focus-visible { outline-offset: -2px; }

.statement { padding: 12px 0 6px; }
.period-label, .coverage {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
  justify-content: space-between;
  font-size: 13px;
}
.coverage { white-space: nowrap; }
.meter {
  display: block;
  position: relative;
  background: var(--track);
  box-shadow: var(--inset);
  height: 10px;
  border-radius: 5px;
  overflow: hidden;
}
.meter i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--fill);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--positive) 24%, transparent);
}
.meter i.loss { background: var(--red); box-shadow: var(--inset); }
.coverage .meter { width: clamp(95px, 12cqw, 146px); height: 19px; }
.coverage .meter b {
  position: absolute;
  inset: 0;
  line-height: 19px;
  text-align: center;
  color: white;
  text-shadow: 0 1px 2px var(--blue), 0 0 2px var(--positive);
}
.figures {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: 8px 18px;
  margin: 15px 0 6px;
}
.figures > div { display: flex; align-items:center; gap: 8px; }
.figures span {
  font-weight: 600;
  color: var(--label);
  font-size: 15px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.value {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--line);
  box-shadow: var(--inset);
  background: var(--track);
  color: white;
  padding: 4px 10px;
  text-align: right;
  line-height: 1.25;
  text-shadow: var(--title);
  border-radius: 7px;
  overflow-wrap: anywhere;
}
.value strong { font-size: clamp(20px, 2cqw, 25px); font-weight: 700; }
.value small { margin-left: 4px; font-size: 13px; color: white; }
.value :is(.positive, .negative, .warning) { color: white; }
.value:has(.positive) { background: var(--fill); }
.value:has(.negative) { background: var(--red); }

.first-step {
  justify-content: space-between;
  flex-wrap: wrap;
  padding-block: 18px 7px;
}
.first-step h2 { font-family: var(--font-display); font-size: clamp(21px, 2.2cqw, 27px); }
.first-step p { color: var(--muted); font-size: 14px; margin-top: 5px; }
.notice, .estimation {
  margin-top: 14px;
  font-size: 13px;
  color: var(--muted);
  line-height: 1.6;
}
.notice { flex-wrap: wrap; gap: 4px 12px; }
.estimation { color: var(--blue); }
.explain { align-items: flex-start; justify-content: space-between; padding-bottom: 0; }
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
.by-account {
  min-width: 0;
  grid-row: 1 / 3;
  grid-column: 1;
  display: grid;
  grid-template-rows: auto repeat(6, minmax(72px,1fr));
  grid-template-columns: minmax(0,1fr);
  background: var(--line);
  box-shadow: var(--inset);
  padding: 4px;
  gap: 4px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.section-head {
  justify-content: space-between;
  min-height: 37px;
  font-size: 13px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}
.by-account .section-head {
  margin: 0;
  padding: 3px 12px;
  border-radius: 6px;
  background: var(--paper);
  box-shadow: inset 0 1px var(--wash);
}
.by-account h2 { font-size:19px; }
.select-account {
  --portrait: clamp(50px, 5.4cqw, 64px);
  background: var(--frost);
  border: 2px solid transparent;
  border-radius: 7px;
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 4px 9px 4px 5px;
  box-shadow: inset 0 1px var(--wash), 0 1px var(--border);
  text-align: left;
}
.select-account:hover { background: var(--wash); }
.select-account.selected {
  background: var(--selected);
  border-color: var(--select-line);
  box-shadow: inset 0 1px var(--soft), 0 0 0 1px var(--border);
}
.select-account:focus-visible { outline:3px solid var(--blue); outline-offset:-4px; }
.select-account .portrait, .party {
  flex: none;
  width: var(--portrait);
  aspect-ratio: 1;
  border: 2px solid var(--border);
  box-shadow: 0 1px 1px var(--wash);
  border-radius: 5px;
}
.select-account .portrait :deep(img) { width: 492%; top: -29%; left: -5%; }
.select-account.first .portrait :deep(img) { width: 575%; left: -10%; top: -64%; }
.party {
  display: grid;
  place-items: center;
  color: white;
  background: linear-gradient(var(--track),var(--blue));
  box-shadow:var(--inset);
}
.attributes {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  display: grid;
  grid-template-columns: minmax(0,1fr);
  gap: 3px;
}
.account-line { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 2px 8px; }
.account-line strong, .account-line:first-child b { font-size: 16px; }
.account-line strong { color:var(--blue); }
.account-line b { font-weight: 650; }
.account-line:last-child { color:var(--muted); }
.account-line:last-child b { color:var(--ink); }
.overview :deep(.calendar), .intervals { grid-column: 1/-1; }
.intervals { padding-block: 14px 4px;  }
.intervals summary {
  cursor: pointer;
  display: grid;
  grid-template-columns: minmax(0,1fr) auto minmax(12%,auto) auto;
  align-items: center;
  gap: 14px;
  font-size: 14px;
  padding-block: 14px;
  border-top: 1px solid var(--line);
}
.intervals summary:hover, .intervals details[open] summary { color: var(--blue); }
.intervals summary strong { text-align: right; }
.period-pair { display: flex; flex-wrap: wrap; gap: 5px; }
.period-tag { font-size: 12px; color: var(--muted); }
.period-tag.warning { color: var(--red); }
.interval-detail { padding-bottom: 12px; }
.interval-detail .text-action { margin-right: 16px; }

@container ledger (max-width: 890px) {
  .overview { grid-template-columns: minmax(0,1fr); }
  .summary-panel { grid-column: 1; }
  .by-account { grid-row: auto; grid-template-columns: repeat(2, minmax(0,1fr)); grid-template-rows: auto; }
  .by-account .section-head { grid-column: 1/-1; }
  .select-account { min-height: 78px; }
}
@container ledger (max-width: 640px) {
  .overview { gap: 10px; }
  .summary-panel { padding: 11px 11px 5px; }
  .period-controls { gap: 8px; }
  .period-controls .tabs button { padding-inline: 11px; }
  .period-controls select { max-width: 50%; padding-inline: 6px; }
  .dates { order: 2; flex: 1 1 211px; min-width: 0; }
  .dates input { width: 100%; }
  .reset { order: 3; }
  .statement { padding-block: 10px 0; }
  .period-label, .coverage { font-size: 12px; }
  .coverage { flex: 1 1 215px; }
  .coverage .meter { max-width:140px; flex: 1; }
  .figures { gap: 8px 10px; margin-top: 10px; }
  .figures > div { display: grid; grid-template-columns: minmax(0,1fr); gap: 3px; }
  .figures span { font-size: 13px; }
  .value { padding: 5px 8px; }
  .first-step { padding-block: 12px 5px; }
  .first-step p { font-size: 13px; }
  .section-head { font-size: 12px; }
  .by-account { grid-template-columns: minmax(0,1fr); }
  .select-account { min-height: 69px; gap:9px; --portrait:52px; }
  .attributes { gap: 1px; }
  .account-line:first-child b { font-size: 15px; }
  .intervals summary { grid-template-columns: minmax(0,1fr) auto auto; font-size: 13px; gap: 7px; }
  .period-pair { display: grid; }
  .period-tag { grid-row: 2; grid-column: 1/-1; }
}
@container ledger (max-width: 360px) {
  .select-account { --portrait: 43px; }
  .period-controls .tabs button { padding-inline: 8px; }
  .attributes { font-size: 12px; }
  .value strong { font-size:18px; }
  .value small { font-size:12px; }
}
</style>
