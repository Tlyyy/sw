<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import type { AccountId } from "../../domain/types";
import { weeklyComparison, type Ledger, type Metric } from "./engine";
import { fmt, metrics, shortDay, tone } from "./display";
import { dailyTrend, makePlot, type Day } from "./trend";

const props = defineProps<{
  ledger: Ledger;
  end: string;
  asOf?: boolean;
  account?: AccountId;
  metric: Metric;
  price: number;
}>();
defineEmits<{ pick: [date: string] }>();
const id = useId();
const span = ref(7);
const hovered = ref<number>();
const cursor = ref(span.value - 1);
watch([() => props.end, span], () => {
  hovered.value = undefined;
  cursor.value = span.value - 1;
});

const data = computed(() =>
  dailyTrend(props.ledger, props.end, span.value, props.account, props.metric, props.price),
);
const populated = computed(() => data.value.some((day) => day.income !== null || day.expense !== null));
const plot = computed(() => makePlot(data.value));
const unit = computed(() => metrics[props.metric].unit);
const incomeLabel = computed(() => (props.metric === "equivalent" ? "估算所得" : "所得"));
const comparison = computed(() =>
  weeklyComparison(props.ledger, props.end, props.account, props.metric, props.price),
);

function move(event: KeyboardEvent, index: number) {
  const buttons = (event.currentTarget as HTMLElement).parentElement!.querySelectorAll("button");
  const stride = span.value === 30 && !populated.value ? 10 : 7;
  const next = (
    {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: buttons.length - 1,
      ArrowUp: index - stride,
      ArrowDown: index + stride,
    } as Record<string, number>
  )[event.key];
  if (typeof next !== "number") return;
  event.preventDefault();
  buttons[Math.max(0, Math.min(next, buttons.length - 1))]?.focus();
}
function tip(day: Day) {
  const income =
    day.income === null
      ? day.gap
        ? "跨日未拆分"
        : "暂无所得数据"
      : (day.scope ? day.scope + " " : "") +
        incomeLabel.value +
        " " +
        fmt(day.income, true) +
        " " +
        unit.value;
  return shortDay(day.date) + "　" + income + "　支出 " + fmt(day.expense ?? 0) + " " + unit.value;
}
function observationLabel(day: Day) {
  return day.observed ? (day.scope ? day.scope + " " : "") + "已盘点" : "未盘点";
}
function tick(index: number) {
  return span.value === 7 || index === 29 || (index % 7 === 0 && index < 28);
}
</script>

<template>
  <section class="panel trend-chart">
    <div class="trend-head">
      <h2>
        收支趋势<small v-if="asOf && populated">截至 {{ shortDay(end) }}</small>
      </h2>
      <div class="tabs" role="group" aria-label="趋势天数">
        <button
          v-for="n in [7, 30]"
          :key="n"
          :class="{ active: span === n }"
          :aria-pressed="span === n"
          @click="span = n"
        >
          {{ n }} 天
        </button>
      </div>
    </div>
    <template v-if="populated">
      <div class="legend">
        <span class="unit">{{ metric === "silverWan" ? "金额" : metrics[metric].title }}（{{ unit }}）</span>
        <span><i />{{ incomeLabel }}</span>
        <span><i class="expense" />支出</span>
      </div>
      <div class="chart" role="group" aria-label="选择日期查看当日明细">
        <div class="axis" aria-hidden="true">
          <span v-for="n in plot.ticks" :key="n">{{ fmt(n) }}</span>
        </div>
        <div class="plot" @mouseleave="hovered = undefined">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient :id="id" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="currentColor" stop-opacity=".19" />
                <stop offset="100%" stop-color="currentColor" stop-opacity=".02" />
              </linearGradient>
            </defs>
            <line
              v-for="n in plot.ticks"
              :key="n"
              x1="0"
              x2="100"
              :y1="plot.y(n)"
              :y2="plot.y(n)"
              :class="{ base: n === 0 }"
            />
            <g v-for="line in plot.series" :key="line.key" :class="line.key">
              <path v-if="line.fill && line.key === 'income'" :d="line.fill" :fill="'url(#' + id + ')'" />
              <path v-if="line.path" :d="line.path" stroke="currentColor" fill="none" stroke-width="2.4" />
            </g>
          </svg>
          <button
            v-for="(day, i) in data"
            :key="day.date"
            :aria-label="tip(day) + '，查看当日'"
            :tabindex="cursor === i ? 0 : -1"
            class="column"
            :class="{ active: hovered === i, compact: span === 30 }"
            :style="{
              left: plot.x(i) + '%',
              width: (i === 0 || i === span - 1 ? 50 : 100) / (span - 1) + '%',
            }"
            @mouseenter="hovered = i"
            @focus="hovered = cursor = i"
            @blur="hovered = undefined"
            @keydown="move($event, i)"
            @click="$emit('pick', day.date)"
          >
            <i v-if="day.income !== null" :style="{ top: plot.y(day.income) + '%' }" />
            <i v-if="day.expense !== null" class="expense" :style="{ top: plot.y(day.expense) + '%' }" />
            <span v-if="tick(i)" aria-hidden="true">{{ day.date.slice(5) }}</span>
          </button>
          <div v-if="hovered !== undefined" class="tooltip" aria-hidden="true">{{ tip(data[hovered]) }}</div>
        </div>
      </div>
    </template>
    <div v-else class="empty-trend muted">
      <span>{{ shortDay(data[0].date) }} 至 {{ shortDay(end) }} 暂无单日数据</span>
      <div class="observations" role="group" aria-label="查看每日盘点情况" :class="{ compact: span === 30 }">
        <button
          v-for="(day, i) in data"
          :key="day.date"
          :tabindex="cursor === i ? 0 : -1"
          :class="{ recorded: day.observed, last: day.date === end }"
          :title="observationLabel(day)"
          :aria-label="day.date + ' ' + observationLabel(day) + '，查看当日收支'"
          @focus="cursor = i"
          @keydown="move($event, i)"
          @click="$emit('pick', day.date)"
        >
          <small v-if="span === 7">周{{ day.weekday }}</small>
          {{ Number(day.date.slice(-2)) }}
          <i aria-hidden="true" />
        </button>
      </div>
    </div>
    <div v-if="comparison.average !== null" class="average muted">
      近 7 天日均 <b>{{ fmt(comparison.average) }} {{ unit }}</b>
      <span v-if="comparison.percent !== null"
        >较上周同期 <b :class="tone(comparison.percent)">{{ fmt(comparison.percent, true) }}%</b></span
      >
      <span v-else-if="comparison.days < 7">已核算 {{ comparison.days }} 天</span>
    </div>
  </section>
</template>

<style scoped>
.trend-chart {
  --income: var(--accent);
  --expense: #69bba2;
  container: trend / inline-size;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 260px;
  min-width: 0;
}
.trend-head,
.legend,
.legend span,
.average {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.trend-head {
  justify-content: space-between;
}
.trend-head h2 small {
  color: var(--muted);
  font-weight: 400;
  font: 13px var(--font-display);
  margin-left: 10px;
}
.trend-head .tabs button {
  font-size: 13px;
  padding: 4px 15px;
}
.legend {
  font-size: 13px;
  justify-content: center;
  gap: 6px 22px;
  position: relative;
}
.legend .unit {
  color: var(--label);
  position: absolute;
  left: 0;
}
.legend i,
.plot {
  color: var(--income);
}
.legend i {
  position: relative;
  width: 24px;
  height: 2px;
  background: currentColor;
}
.legend i::after,
.column i {
  content: "";
  position: absolute;
  top: 50%;
  left: var(--point, 50%);
  transform: translate(-50%, -50%);
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--paper);
  border: 2px solid currentColor;
  box-sizing: border-box;
}
.legend .expense,
.plot .expense {
  color: var(--expense);
}
.chart {
  flex: 1;
  display: flex;
  min-height: 135px;
  gap: 10px;
  padding: 5px 18px 24px 0;
  font-size: 12px;
}
.axis {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  color: var(--label);
  line-height: 0;
  text-align: right;
}
.plot {
  flex: 1;
  position: relative;
  border-left: 1px solid var(--border);
  container: plot / inline-size;
}
.plot svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.plot path,
.plot line {
  vector-effect: non-scaling-stroke;
}
.plot line {
  stroke: var(--line);
}
.plot line.base {
  stroke: var(--border);
}
.column {
  --point: 50%;
  position: absolute;
  inset-block: 0;
  transform: translateX(calc(-1 * var(--point)));
}
.column:first-of-type {
  --point: 0%;
}
.column:last-of-type {
  --point: 100%;
}
.column::before {
  content: "";
  position: absolute;
  inset-block: 0;
  left: var(--point);
  border-left: 1px dashed transparent;
}
.column.active::before {
  border-color: var(--accent);
}
.column.compact:not(.active) i {
  width: 5px;
  height: 5px;
  border-width: 1px;
}
.column.active i {
  box-shadow: 0 0 0 4px color-mix(in srgb, currentColor 16%, transparent);
}
.column span {
  position: absolute;
  top: calc(100% + 7px);
  left: var(--point);
  transform: translateX(-50%);
  white-space: nowrap;
  color: var(--label);
}
.tooltip {
  pointer-events: none;
  position: absolute;
  top: -4px;
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: 100%;
  color: white;
  background: #123b33ed;
  padding: 6px 12px;
  border-radius: 7px;
}
.average {
  font-size: 12px;
  gap: 4px 8px;
}
.average > b {
  color: var(--ink);
}
.empty-trend {
  flex: 1;
  display: grid;
  align-content: center;
  gap: 15px;
  text-align: center;
}
.observations {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
}
.observations button {
  display: grid;
  justify-items: center;
  min-height: 44px;
  padding: 10px 0;
  gap: 6px;
  border-radius: 8px;
  background: var(--wash);
  color: var(--ink);
}
.observations.compact {
  grid-template-columns: repeat(10, minmax(0, 1fr));
}
.observations.compact button {
  padding: 4px 0;
  gap: 3px;
  font-size: 13px;
}
.observations i {
  width: 6px;
  height: 6px;
  border: 1px solid var(--muted);
  border-radius: 50%;
}
.recorded i {
  background: var(--positive);
  border-color: var(--positive);
}
.observations button:is(.last, :hover, :focus-visible) {
  color: var(--accent);
  background: var(--soft);
}
@media (min-width: 1081px) {
  .trend-chart {
    min-height: clamp(260px, 25dvh, 360px);
  }
  .chart {
    min-height: 9.5rem;
    padding: 0.5rem 1.5rem 1.8rem 0;
  }
  .chart,
  .average {
    font-size: 0.875rem;
  }
  .legend,
  .trend-head .tabs button,
  .observations.compact button {
    font-size: 0.9375rem;
  }
  .empty-trend {
    grid-template-rows: auto minmax(auto, 1fr);
    max-height: clamp(178px, 18dvh, 280px);
    margin-block: auto;
    gap: 1.125rem;
  }
  .observations {
    gap: 0.5rem;
  }
  .observations button {
    align-content: center;
    font-size: 1.125rem;
  }
  .observations.compact {
    row-gap: 5px;
  }
  .observations.compact button {
    min-height: 36px;
    padding-block: 2px;
  }
  .observations small {
    font-size: 0.875rem;
  }
}
@container trend (max-width: 470px) {
  .legend .unit {
    position: static;
    margin-right: auto;
  }
  .legend {
    justify-content: start;
    gap: 6px 12px;
    font-size: 12px;
  }
  .chart {
    font-size: 11px;
    padding-right: 16px;
  }
  .trend-head .tabs button {
    padding-inline: 10px;
  }
  .trend-head h2 small {
    display: block;
    margin: 2px 0 0;
  }
}
@container plot (max-width: 250px) {
  .column:not(.compact):nth-of-type(even) span {
    display: none;
  }
}
@container plot (max-width: 165px) {
  .column.compact:nth-of-type(8) span,
  .column.compact:nth-of-type(22) span {
    display: none;
  }
}
@container trend (max-width: 310px) {
  .trend-head .tabs button {
    padding-inline: 7px;
  }
  .observations {
    gap: 2px;
  }
}
@media (prefers-color-scheme: dark) {
  .trend-chart {
    --expense: #d6b476;
  }
}
</style>
