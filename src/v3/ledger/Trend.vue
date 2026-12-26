<script setup lang="ts">
import { computed, ref } from "vue";
import { ChevronRight } from "lucide-vue-next";
import type { AccountId } from "../../domain/types";
import { report, shiftDay, weeklyComparison, type Ledger, type Metric } from "./engine";
import { fmt, metrics, shortDay, tone } from "./display";

const props = defineProps<{
  ledger: Ledger;
  end: string;
  asOf?: boolean;
  account?: AccountId;
  metric: Metric;
  price: number;
}>();
defineEmits<{ pick: [date: string] }>();
const span = ref(7);
const hover = ref("");
const cursor = ref("");
const observed = computed(() => new Set(props.ledger.snapshots.map((s) => s.effectiveDate)));
const activeDate = computed(() =>
  data.value.some((point) => point.date === cursor.value) ? cursor.value : props.end,
);
function move(event: KeyboardEvent, index: number) {
  const buttons = (event.currentTarget as HTMLElement).parentElement!.querySelectorAll("button");
  const next = (
    {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: buttons.length - 1,
      ArrowUp: index - (span.value === 30 && !hasData.value ? 10 : 7),
      ArrowDown: index + (span.value === 30 && !hasData.value ? 10 : 7),
    } as Record<string, number>
  )[event.key];
  if (typeof next !== "number") return;
  event.preventDefault();
  buttons[Math.max(0, Math.min(next, buttons.length - 1))]?.focus();
}
const data = computed(() =>
  Array.from({ length: span.value }, (_, index) => {
    const date = shiftDay(props.end, index - span.value + 1);
    const { income, expense, crossing } = report(
      props.ledger,
      date,
      date,
      props.account,
      props.metric,
      props.price,
    );
    return { date, income, expense, gap: crossing.length > 0, weekday: "日一二三四五六"[new Date(date).getUTCDay()] };
  }),
);
const hasData = computed(() => data.value.some((item) => item.income !== null || item.expense !== 0));
const current = computed(() => data.value.find((item) => item.date === hover.value) || data.value.at(-1)!);
const max = computed(() => Math.max(...data.value.map((item) => Math.max(item.income ?? 0, item.expense)), 0));
const min = computed(() => Math.min(...data.value.map((item) => item.income ?? 0), 0));
const size = (value: number) => (100 * Math.abs(value)) / (max.value - min.value || 1) + "%";
const zero = computed(() => size(min.value));
const midpoint = computed(() => Number(((max.value + min.value) / 2).toFixed(4)));
const showMidpoint = computed(() => Math.abs(midpoint.value) > (max.value - min.value) * 0.15);
const unit = computed(() => metrics[props.metric].unit);
const comparison = computed(() =>
  weeklyComparison(props.ledger, props.end, props.account, props.metric, props.price),
);
function tip(item: (typeof data.value)[number]) {
  const income =
    item.income === null
      ? item.gap
        ? "跨日未拆分"
        : "暂无所得数据"
      : "所得 " + fmt(item.income, true) + " " + unit.value;
  return shortDay(item.date) + "　" + income + "　支出 " + fmt(item.expense) + " " + unit.value;
}
</script>

<template>
  <section class="panel trend" @mouseleave="hover = ''">
    <div class="trend-head">
      <h2>
        每日趋势<small v-if="asOf" class="as-of">截至 {{ shortDay(end) }}</small>
      </h2>
      <div class="tabs" aria-label="趋势天数">
        <button
          v-for="n in [7, 30]"
          :key="n"
          :class="{ active: span === n }"
          :aria-pressed="span === n"
          @click="span = n"
        >
          近 {{ n }} 日
        </button>
      </div>
    </div>
    <div v-if="hasData || comparison.average !== null" class="legend muted">
      <span v-if="hasData"><i />{{ metric === "equivalent" ? "估算所得" : "所得" }}</span>
      <span v-if="hasData"><i class="spend" />支出</span>
      <span v-if="comparison.average !== null" class="average">
        近 7 天日均 <b>{{ fmt(comparison.average) }} {{ unit }}</b>
        <span v-if="comparison.percent !== null">较上周同期 <b :class="tone(comparison.percent)">{{ fmt(comparison.percent, true) }}%</b></span>
        <span v-else-if="comparison.days < 7">（已核算 {{ comparison.days }} 天）</span>
        <span v-else>上周同期暂无可比数据</span>
      </span>
      <span v-else class="average">单位 · {{ unit }}</span>
    </div>
    <template v-if="hasData">
      <div class="chart" role="group" aria-label="选择日期查看当日明细">
        <div class="axis" aria-hidden="true">
          <small v-if="max > 0" class="maximum">{{ fmt(max) }}</small>
          <small v-if="showMidpoint" class="middle">{{ fmt(midpoint) }}</small>
          <small
            v-if="max === 0 || min === 0 || Math.min(max, -min) > (max - min) * 0.13"
            :style="{ bottom: zero }"
            >0</small
          >
          <small v-if="min < 0" class="minimum">{{ fmt(min) }}</small>
        </div>
        <div class="bars" :class="{ compact: span === 30 }">
          <div class="zero" :style="{ bottom: zero }" />
          <button
            v-for="(item, i) in data"
            :key="item.date"
            class="column"
            :class="{ inspecting: current.date === item.date }"
            :tabindex="item.date === activeDate ? 0 : -1"
            :aria-label="tip(item) + '，查看当日'"
            @mouseenter="hover = item.date"
            @focus="hover = cursor = item.date"
            @keydown="move($event, i)"
            @click="$emit('pick', item.date)"
          >
            <i
              v-if="item.income"
              class="income"
              :class="{ below: item.income < 0 }"
              :style="{
                height: size(item.income),
                bottom: item.income < 0 ? 'calc(' + zero + ' - ' + size(item.income) + ')' : zero,
              }"
            />
            <i v-if="item.expense" class="spend" :style="{ height: size(item.expense), bottom: zero }" />
            <small v-if="span === 7 || i === 29 || (i % 7 === 0 && i < 28)">{{ shortDay(item.date) }}</small>
          </button>
        </div>
      </div>
      <button class="detail" @click="$emit('pick', current.date)">
        <span>{{ tip(current) }}</span><ChevronRight :size="15" aria-hidden="true" />
      </button>
    </template>
    <div v-else class="no-trend muted">
      <div class="empty-caption">
        <span>{{ shortDay(data[0].date) }} 至 {{ shortDay(end) }} 暂无单日数据</span>
      </div>
      <div class="observations" role="group" aria-label="查看每日盘点情况" :class="{ compact: span === 30 }">
        <button
          v-for="(item, i) in data"
          :key="item.date"
          :tabindex="item.date === activeDate ? 0 : -1"
          :class="{ recorded: observed.has(item.date), last: item.date === end }"
          :aria-label="item.date + (observed.has(item.date) ? ' 已盘点' : ' 未盘点') + '，查看当日收支'"
          @focus="cursor = item.date"
          @keydown="move($event, i)"
          @click="$emit('pick', item.date)"
        >
          <small v-if="span === 7">周{{ item.weekday }}</small>
          <span>{{ Number(item.date.slice(-2)) }}</span>
          <i aria-hidden="true" />
        </button>
      </div>
      <small>实心点表示已盘点，连续两天盘点后可查单日所得。</small>
    </div>
  </section>
</template>

<style scoped>
.trend {
  --income-bar: var(--fill);
  --expense-bar: linear-gradient(var(--track), var(--blue));
  container: trend / inline-size;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.trend-head, .legend, .legend span, .detail {
  display: flex;
  align-items: center;
  gap: 6px;
}
.trend-head { justify-content: space-between; flex-wrap: wrap; }
.trend-head h2 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; }
.as-of { font-weight: 400; font-family: inherit; font-size: 12px; color: var(--muted); }
.trend-head .tabs { padding: 3px; }
.trend-head .tabs button { font-size: 12px; line-height: 1.4; padding: 6px 10px; }
.legend { flex-wrap: wrap; gap: 6px 14px; font-size: 12px; }
.legend i { width: 12px; height: 12px; border-radius: 3px; background: var(--income-bar); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 35%, transparent); }
.legend .average { margin-left: auto; flex-wrap: wrap; gap: 4px; }
.average > b { color: var(--ink); font-weight: 650; }
.chart {
  display: flex;
  flex: 1;
  min-height: 180px;
  background: var(--frost);
  padding: 15px 12px 32px;
  border-radius: var(--radius);
  box-shadow: var(--inset);
  gap: 10px;
  color: var(--muted);
}
.axis { display: grid; position: relative; min-width: 12px; }
.chart small { font-size: 11px; white-space: nowrap; }
.axis small {
  grid-area: 1 / 1;
  text-align: right;
  align-self: end;
  position: relative;
  line-height: 0;
}
.axis .maximum { align-self: start; }
.axis .middle { align-self: center; }
.bars {
  display: flex;
  flex: 1;
  position: relative;
  border-block: 1px dashed var(--line);
}
.bars::before, .zero {
  content: "";
  position: absolute;
  inset-inline: 0;
  border-top: 1px solid var(--line);
}
.bars::before { top: 50%; border-top-style: dashed; }
.zero { border-top-color: color-mix(in srgb, var(--muted) 45%, var(--line)); }
.column {
  flex: 1;
  position: relative;
  min-width: 0;
  padding: 0;
  background: transparent;
}
.column:is(:hover, :focus-visible, .inspecting) { background: var(--selected); box-shadow: inset 0 0 0 2px var(--select-line); }
.column.inspecting small { color: var(--blue); font-weight: 650; }
.column:focus-visible { z-index: 1; outline: 2px solid var(--blue); outline-offset: 0; }
.column i {
  position: absolute;
  display: block;
  width: min(34%, 25px);
  min-height: 2px;
  background: var(--income-bar);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 35%, transparent), inset 0 2px 1px color-mix(in srgb, white 40%, transparent);
  border-radius: 5px 5px 0 0;
}
.column .income { right: 53%; }
.column .below { border-radius: 0 0 3px 3px; background: var(--red); }
.column .spend, .legend .spend { left: 53%; background: var(--expense-bar); }
.column small {
  position: absolute;
  top: calc(100% + 7px);
  left: 50%;
  transform: translateX(-50%);
  color: var(--muted);
}
.column:last-child small { left: auto; right: 0; transform: none; }
.compact .column:first-of-type small { left: 0; transform: none; }
.bars:not(.compact) .column:last-child small { right: 50%; transform: translateX(50%); }
.detail {
  justify-content: space-between;
  color: var(--ink);
  text-align: left;
  padding: 0 3px;
  font-weight: 600;
  font-size: 13px;
}
.detail svg { color: var(--blue); }
.detail:hover { color: var(--blue); }
.no-trend {
  flex: 1;
  display: grid;
  align-content: center;
  gap: 16px;
  padding-block: 14px;
  text-align: center;
  font-size: 14px;
}
.empty-caption { color: var(--ink); font-weight: 550; }
.observations {
  display: grid;
  grid-template-columns: repeat(7, minmax(0,1fr));
  padding: 4px;
  background: var(--line);
  box-shadow: var(--inset);
  border-radius: var(--radius);
  gap: 3px;
}
.observations button {
  display: grid;
  justify-items: center;
  gap: 7px;
  min-height: 44px;
  padding: 10px 0;
  border-radius: 5px;
  background: var(--frost);
  box-shadow: inset 0 1px var(--wash), 0 1px var(--border);
}
.observations span { font-size: 16px; font-weight: 600; }
.observations.compact { grid-template-columns: repeat(10, minmax(0,1fr)); }
.compact button { padding: 4px 0; gap: 3px; }
.compact span { font-size: 13px; }
.observations i { width: 6px; height: 6px; border: 1px solid var(--muted); border-radius: 50%; }
.recorded i { background: var(--positive); border-color: var(--positive); }
.observations button:is(.last,:hover,:focus-visible) { color: var(--blue); background: var(--selected); box-shadow: inset 0 0 0 2px var(--select-line); }
.no-trend small { font-size: 12px; }
@container trend (max-width: 390px) {
  .chart { padding-inline: 8px; }
  .chart small { font-size: 10px; }
  .trend-head .tabs button { padding-inline: 7px; }
  .legend { gap: 7px 12px; }
  .legend .average { margin-left: 0; }
  .legend .average:has(b) { flex-basis: 100%; }
  .detail { font-size: 12px; }
  .as-of { display: block; width: 100%; }
  .trend-head h2 { display: block; }
  .empty-caption { font-size: 13px; }
}
@container trend (max-width: 285px) {
  .chart { gap: 6px; }
  .bars:not(.compact) .column:nth-of-type(even) small { display: none; }
}
</style>
