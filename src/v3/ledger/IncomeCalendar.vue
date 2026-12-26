<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-vue-next";
import type { AccountId } from "../../domain/types";
import { dateRange, report, shiftDay, type Ledger, type Metric } from "./engine";
import { fmt, metrics, tone } from "./display";

const props = defineProps<{
  ledger: Ledger;
  account?: AccountId;
  date: string;
  today: string;
  metric: Metric;
  price: number;
}>();
const emit = defineEmits<{ pick: [date: string] }>();
const expanded = ref(false);
const disclosure = ref<HTMLButtonElement>();
const cursor = ref("");
const anchor = ref(props.date);
async function toggleCalendar() {
  expanded.value = !expanded.value;
  if (!expanded.value) return;
  await nextTick();
  disclosure.value?.parentElement?.scrollIntoView({ block: "nearest" });
}
watch(
  () => props.date,
  (value) => {
    anchor.value = value;
  },
);
const month = computed(() => dateRange(anchor.value, "month"));
const offset = computed(() => (new Date(month.value.from).getUTCDay() + 6) % 7);
const days = computed(() => {
  const recorded = new Set(props.ledger.snapshots.map((s) => s.effectiveDate));
  return Array.from({ length: Number(month.value.to.slice(-2)) }, (_, i) => {
    const date = shiftDay(month.value.from, i);
    const { income, crossing } = report(props.ledger, date, date, props.account, props.metric, props.price);
    const label =
      date > props.today
        ? ""
        : income !== null
          ? fmt(income, true)
          : !recorded.has(date)
            ? "缺盘"
            : crossing.length
              ? "跨日"
              : props.ledger.snapshots[0]?.effectiveDate === date
                ? "期初"
                : "缺数";
    return { date, label, income, day: i + 1 };
  });
});
function choose(date: string) {
  expanded.value = false;
  emit("pick", date);
  window.scrollTo(0, 0);
}
function move(event: KeyboardEvent, index: number) {
  const grid = (event.currentTarget as HTMLElement).parentElement!;
  const buttons = grid.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
  if (event.key === "Escape") {
    expanded.value = false;
    disclosure.value?.focus();
    return;
  }
  const next = (
    {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index - 7,
      ArrowDown: index + 7,
      Home: 0,
      End: buttons.length - 1,
    } as Record<string, number>
  )[event.key];
  if (typeof next !== "number") return;
  event.preventDefault();
  buttons[Math.max(0, Math.min(next, buttons.length - 1))]?.focus();
}
const focusedDate = computed(
  () =>
    [cursor.value, props.date].find(
      (date) => date >= month.value.from && date <= month.value.to && date <= props.today,
    ) ?? month.value.from,
);
const largest = computed(() => Math.max(0, ...days.value.map(d => Math.abs(d.income ?? 0))));
function cellStyle(item: (typeof days.value)[number]) {
  const color = item.income && item.income < 0 ? "var(--red)" : "var(--positive)";
  const weight = item.income && largest.value ? 4 + Math.abs(item.income) * 12 / largest.value : 0;
  return {
    gridColumnStart: item.day === 1 ? offset.value + 1 : undefined,
    "--income-tint": weight ? 'color-mix(in srgb, ' + color + ' ' + weight + '%, var(--wash))' : 'var(--frost)',
  };
}
</script>

<template>
  <section class="calendar panel">
    <button ref="disclosure" class="disclosure" :aria-expanded="expanded" @click="toggleCalendar">
      <CalendarDays :size="18" aria-hidden="true" />收益日历
      <small v-if="!expanded" class="muted" aria-hidden="true">{{ date.slice(0, 4) }} 年 {{ Number(date.slice(5, 7)) }} 月</small>
      <ChevronDown :size="17" :class="{ flipped: expanded }" />
    </button>
    <div v-if="expanded">
      <div class="calendar-tools">
        <button class="btn small" aria-label="日历上个月" @click="anchor = shiftDay(month.from, -1)">
          <ChevronLeft :size="15" />
        </button>
        <b>{{ month.from.slice(0, 4) }} 年 {{ Number(month.from.slice(5, 7)) }} 月</b>
        <button
          class="btn small"
          aria-label="日历下个月"
          :disabled="month.to >= today"
          @click="anchor = shiftDay(month.to, 1)"
        >
          <ChevronRight :size="15" />
        </button>
        <span class="muted"
          >{{ account || "五号合计" }} · {{ metrics[metric].title }}（{{ metrics[metric].unit }}）</span
        >
      </div>
      <div class="month-grid">
        <span v-for="day in '一二三四五六日'" :key="day" class="muted">{{ day }}</span>
        <button
          v-for="item in days"
          :key="item.date"
          :disabled="item.date > today"
          :tabindex="focusedDate === item.date ? 0 : -1"
          :aria-current="item.date === today ? 'date' : undefined"
          @focus="cursor = item.date"
          @keydown="move($event, item.day - 1)"
          :aria-label="item.date + ' ' + item.label"
          :style="cellStyle(item)"
          :aria-pressed="item.date === date"
          :class="{ selected: item.date === date }"
          @click="choose(item.date)"
        >
          <span>{{ item.day }}</span>
          <strong :class="item.income === null ? 'muted' : tone(item.income)">{{ item.label }}</strong>
        </button>
      </div>
      <p class="muted">缺盘表示当天未盘点。跨日所得保留整段，选择日期可查看核算明细。</p>
    </div>
  </section>
</template>

<style scoped>
.calendar {
  padding-block: 0;
  min-width: 0;
  scroll-margin-bottom: 90px;
}
.calendar:has(.disclosure[aria-expanded="false"]) { background: var(--frost); box-shadow: var(--rim); }
.disclosure svg:first-child {
  color: var(--blue);
}
.disclosure:hover {
  color: var(--blue);
}
.month-grid button:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: -2px;
}
.month-grid button[aria-current="date"] span {
  font-weight: 700;
  color: var(--blue);
}
.disclosure,
.calendar-tools {
  display: flex;
  align-items: center;
  gap: 10px;
}
.disclosure {
  width: 100%;
  padding: 10px 0;
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 650;
}
.disclosure small {
  margin-left: auto;
  font: 400 13px/1.5 system-ui,sans-serif;
}
.disclosure small + svg:last-child { margin-left: 0; }
.disclosure svg:last-child {
  margin-left: auto;
}
.flipped {
  transform: rotate(180deg);
}
.calendar-tools {
  flex-wrap: wrap;
  font-size: 14px;
}
.calendar-tools span {
  margin-left: auto;
  font-size: 13px;
}
.month-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
  margin: 16px 0 10px;
  text-align: center;
  font-size: 13px;
}
.month-grid button {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 2px;
  min-height: 60px;
  border-radius: calc(var(--radius) * .6);
  background: var(--income-tint);
  box-shadow: var(--inset);
}
.month-grid button > * {
  width: 100%;
  overflow-wrap: anywhere;
}
.month-grid button:not(:disabled):hover,
.month-grid .selected {
  background: var(--selected);
  box-shadow: inset 0 0 0 2px var(--select-line);
}
.month-grid strong.muted {
  font-weight: 400;
}
.calendar p {
  font-size: 13px;
  padding-bottom: 18px;
}
@container ledger (max-width: 600px) {
  .month-grid {
    gap: 2px;
    font-size: 12px;
  }
  .month-grid button {
    min-height: 48px;
    padding: 6px 1px;
  }
  .month-grid strong {
    font-size: 11px;
  }
  .calendar-tools span {
    width: 100%;
  }
}
</style>
