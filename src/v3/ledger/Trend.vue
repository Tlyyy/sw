<script setup lang="ts">
import { computed, ref } from "vue";
import { ChartNoAxesColumn, ChevronRight } from "lucide-vue-next";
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
      ArrowUp: index - 7,
      ArrowDown: index + 7,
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
    return { date, income, expense, gap: crossing.length > 0 };
  }),
);
const hasData = computed(() => data.value.some((item) => item.income !== null || item.expense !== 0));
const current = computed(() => data.value.find((item) => item.date === hover.value) || data.value.at(-1)!);
const max = computed(() => Math.max(...data.value.map((item) => Math.max(item.income ?? 0, item.expense)), 0));
const min = computed(() => Math.min(...data.value.map((item) => item.income ?? 0), 0));
const size = (value: number) => (100 * Math.abs(value)) / (max.value - min.value || 1) + "%";
const zero = computed(() => size(min.value));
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
  <section class="panel trend">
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
    <div v-if="comparison.average !== null" class="average muted">
      <span
        >近 7 天日均 <b>{{ fmt(comparison.average) }} {{ unit }}</b></span
      >
      <span v-if="comparison.percent !== null"
        >较上周同期 <b :class="tone(comparison.percent)">{{ fmt(comparison.percent, true) }}%</b></span
      >
      <span v-else-if="comparison.days < 7">按已核算的 {{ comparison.days }} 天计算</span>
      <span v-else>上周同期暂无可比数据</span>
    </div>
    <div v-if="hasData" class="legend muted">
      <span><i />{{ metric === "equivalent" ? "估算所得" : "所得" }}</span>
      <span><i class="spend" />支出</span>
      <span>单位 · {{ unit }}</span>
    </div>
    <template v-if="hasData">
      <div class="chart" role="group" aria-label="选择日期查看当日明细" @mouseleave="hover = ''">
        <div class="axis">
          <small v-if="max > 0">{{ fmt(max) }}</small>
          <small
            v-if="max === 0 || min === 0 || Math.min(max, -min) > (max - min) * 0.13"
            :style="{ bottom: zero }"
            >0</small
          >
          <small v-if="min < 0" class="minimum">{{ fmt(min) }}</small>
        </div>
        <div class="bars">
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
            @blur="hover = ''"
            @click="$emit('pick', item.date)"
          >
            <i
              v-if="item.income !== null"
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
        {{ tip(current) }}<ChevronRight :size="15" />
      </button>
    </template>
    <div v-else class="no-trend muted">
      <div class="empty-caption">
        <ChartNoAxesColumn :size="24" />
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
          <span>{{ span === 7 ? shortDay(item.date) : Number(item.date.slice(-2)) }}</span>
          <i aria-hidden="true" />
        </button>
      </div>
      <small>实心点表示已盘点，连续两天盘点后可查单日所得。</small>
    </div>
  </section>
</template>

<style scoped>
.trend {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.trend-head,
.legend,
.legend span {
  display: flex;
  align-items: center;
  gap: 6px;
}
.trend-head {
  justify-content: space-between;
  flex-wrap: wrap;
}
.trend-head h2 {
  margin: 0;
}
.trend-head .tabs button {
  font-size: 13px;
  padding: 6px 10px;
}
.average {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  font-size: 13px;
}
.average span:first-child b {
  color: var(--ink);
  font-size: 17px;
  margin-left: 4px;
}
.legend {
  gap: 16px;
  font-size: 12px;
}
.legend i {
  width: 9px;
  height: 9px;
  border-radius: 3px;
  background: var(--accent);
}
.legend span:last-child {
  margin-left: auto;
}
.chart {
  flex: 1;
  min-height: 144px;
  display: flex;
  gap: 10px;
  margin: 8px 0 28px;
}
.axis {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  position: relative;
  color: var(--muted);
}
.chart small {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.axis small {
  text-align: right;
  line-height: 0;
  min-width: 10px;
}
.axis small[style] {
  position: absolute;
  right: 0;
}
.axis .minimum {
  margin-top: auto;
}
.bars {
  flex: 1;
  display: flex;
  position: relative;
  border-block: 1px dashed var(--line);
  background: repeating-linear-gradient(
    to bottom,
    transparent 0,
    transparent calc(25% - 1px),
    #e6ede84d calc(25% - 1px),
    #e6ede84d 25%
  );
}
.bars::before,
.zero {
  content: "";
  position: absolute;
  width: 100%;
  border-top: 1px solid var(--line);
}
.bars::before {
  top: 50%;
  border-top-style: dashed;
}
.column {
  flex: 1;
  position: relative;
  min-width: 0;
  min-height: 0;
  padding: 0;
  border: 0;
  background: none;
}
.column:hover,
.column:focus-visible,
.column.inspecting {
  background: #e4f2eb88;
}
.column.inspecting small {
  color: var(--accent);
  font-weight: 700;
}
.column:focus-visible {
  z-index: 1;
  outline: 2px solid var(--accent);
  outline-offset: 0;
}
.column i {
  position: absolute;
  display: block;
  width: min(32%, 18px);
  min-height: 2px;
  background: linear-gradient(#269c7c, var(--accent));
  border-radius: 4px 4px 0 0;
}
.column .income {
  right: 52%;
}
.column .below {
  border-radius: 0 0 3px 3px;
  background: var(--red);
}
.column .spend,
.legend .spend {
  left: 52%;
  background: #ba8538;
}
.column small {
  position: absolute;
  top: calc(100% + 9px);
  left: 50%;
  transform: translateX(-50%);
  color: var(--muted);
}
.column:last-child small {
  left: auto;
  right: 0;
  transform: none;
}
.column:first-child small {
  left: 0;
  transform: none;
}
.detail {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--soft);
  color: var(--accent);
  border-radius: 9px;
  padding: 10px 12px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.no-trend {
  flex: 1;
  min-height: 150px;
  display: grid;
  align-content: center;
  gap: 20px;
  font-size: 14px;
  text-align: center;
}
.empty-caption {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  color: var(--ink);
  font-weight: 550;
}
.empty-caption svg {
  color: var(--accent);
}
.observations {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 5px;
  font-size: 12px;
}
.observations button {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 14px 0;
  background: #f4f7f5;
  border-radius: 8px;
}
.observations.compact {
  grid-template-columns: repeat(10, minmax(0, 1fr));
}
.compact button {
  padding: 4px 0;
  gap: 4px;
}
.observations i {
  width: 8px;
  height: 8px;
  border: 1px solid #91aaa2;
  border-radius: 50%;
}
.recorded i {
  background: var(--accent);
  border-color: var(--accent);
}
.observations button:is(.last, :hover, :focus-visible) {
  color: var(--accent);
  background: var(--soft);
  font-weight: 650;
}
.observations button:is(:hover, :focus-visible) {
  box-shadow: inset 0 0 0 1px var(--accent);
}
.no-trend small {
  font-size: 12px;
}
@media (max-width: 480px) {
  .observations {
    gap: 3px;
    font-size: 11px;
  }
  .chart small {
    font-size: 10px;
  }
  .detail {
    font-size: 12px;
    gap: 6px;
  }
  .trend-head .tabs button {
    padding: 7px;
  }
  .empty-caption {
    font-size: 13px;
  }
}
.as-of {
  font-size: 12px;
  margin-left: 10px;
  color: var(--muted);
  font-weight: 500;
}
</style>
