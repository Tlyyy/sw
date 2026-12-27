<script setup lang="ts">
import { computed } from "vue";
import {
  ArrowUpRight,
  Calculator,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ClipboardList,
  TrendingUp,
  Wallet,
  ArrowLeftRight,
  Clock3,
} from "lucide-vue-next";
import { useBook } from "../context";
import { shiftDay, type Metric } from "./engine";
import { fmt, metrics, tone } from "./display";
import { periods, type Filter, type Statement, type Period } from "./queries";

const props = defineProps<{ summary: Statement }>();
defineEmits<{ browse: [query: Partial<Filter>] }>();
const anchor = defineModel<string>("anchor", { required: true });
const metric = defineModel<Metric>("metric", { required: true });
const period = defineModel<Period>("period", { required: true });
const { inventory } = useBook();

const totals = computed(() => props.summary.totals);
const unit = computed(() => props.summary.resource.unit);
const reason = computed(() => {
  if (totals.value.days) return "内丹碎片数量未填全";
  if (totals.value.crossing.length) return "跨期所得未计入本期";
  if (props.summary.noInventory) return "暂无库存记录";
  return "本期缺少配对盘点";
});

function step(way: number) {
  const { today, from, to } = props.summary;
  const next = way > 0 ? shiftDay(to, 1) : shiftDay(from, -1);
  anchor.value = next >= today ? "" : next;
}
function setDate(event: Event) {
  const input = event.target as HTMLInputElement;
  if (!input.value || !input.validity.valid) input.value = props.summary.date;
  else anchor.value = input.value;
}
</script>

<template>
  <section class="panel summary" aria-label="核算结果">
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
        <button :aria-label="'上一' + periods[period]" @click="step(-1)">
          <ChevronLeft :size="16" />
        </button>
        <input
          type="date"
          aria-label="报表日期"
          :value="summary.date"
          :max="summary.today"
          min="1000-01-01"
          @change="setDate"
        />
        <button
          :aria-label="'下一' + periods[period]"
          :disabled="summary.end === summary.today"
          @click="step(1)"
        >
          <ChevronRight :size="16" />
        </button>
      </div>
      <button v-if="summary.date !== summary.today" class="text-action reset" @click="anchor = ''">
        回到今天
      </button>
      <select v-model="metric" aria-label="收支资源">
        <option v-for="(item, key) in metrics" :key="key" :value="key">
          {{ key === "equivalent" ? "银加蛋估值" : item.title }}
        </option>
      </select>
    </div>
    <div class="statement" aria-live="polite">
      <div class="period-label muted">
        <span
          >{{ summary.from
          }}<template v-if="summary.end !== summary.from"> 至 {{ summary.end }}</template></span
        >
        <span v-if="!summary.empty">
          {{ summary.account || "全部账号" }} · 已核算 {{ totals.days }} 天
          <template v-if="totals.days < summary.days"> / 共 {{ summary.days }} 天</template>
        </span>
      </div>
      <div v-if="summary.empty" class="first-step">
        <h2>暂无库存记录</h2>
        <button class="btn primary" @click="inventory(summary.end, summary.account)">
          <ClipboardList :size="16" />首次盘点
        </button>
      </div>
      <div v-else class="figures">
        <div>
          <span><TrendingUp :size="17" />{{ summary.estimated ? "估算所得" : "实际所得" }}</span>
          <strong :class="tone(totals.income)">{{ fmt(totals.income, true) }}</strong
          ><small>{{ unit }}</small>
        </div>
        <div>
          <span><Wallet :size="17" />发生支出</span>
          <strong>{{ fmt(totals.expense) }}</strong
          ><small>{{ unit }}</small>
        </div>
        <div>
          <span><ArrowLeftRight :size="17" />库存净变</span>
          <strong>{{ fmt(totals.net, true) }}</strong
          ><small>{{ unit }}</small>
        </div>
        <div>
          <span><Clock3 :size="17" />待核算支出</span>
          <strong>{{ fmt(totals.pending) }}</strong
          ><small>{{ unit }}</small>
        </div>
      </div>
      <div v-if="!summary.empty && totals.income === null" class="notice">
        <span>{{ reason }}</span>
        <button class="text-action" @click="inventory(summary.end, summary.account)">
          {{ summary.noInventory ? "首次盘点" : "补录库存" }}
        </button>
      </div>
      <p v-if="summary.estimated && !summary.empty" class="estimation">
        普通蛋按每个 {{ fmt(summary.price) }} 万估值，非实际银子收入。
      </p>
    </div>
    <div v-if="!summary.empty" class="explain">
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
        @click="
          $emit('browse', {
            from: summary.from,
            to: summary.end,
            status: totals.pendingCount ? 'pending' : '',
          })
        "
      >
        {{ totals.pendingCount ? "本期待核算 " + totals.pendingCount + " 笔" : "本期流水"
        }}<ArrowUpRight :size="15" />
      </button>
    </div>
  </section>
</template>

<style scoped>
.summary {
  padding-bottom: 8px;
}
.period-controls,
.notice,
.explain,
.first-step,
.period-label,
.figures span {
  display: flex;
  align-items: center;
  gap: 12px;
}
.period-controls,
.period-label {
  flex-wrap: wrap;
}
.period-controls .tabs button {
  padding-inline: 17px;
}
.period-controls select {
  margin-left: auto;
  min-width: 122px;
}
.dates {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) 36px;
  border-radius: 8px;
  border: 1px solid var(--border);
}
.dates input[type="date"] {
  min-width: 0;
  width: 148px;
  background: transparent;
  border: 0;
  padding: 3px 6px;
  min-height: 36px;
}
.dates button {
  display: grid;
  place-items: center;
  color: var(--muted);
  border-radius: 7px;
}
.dates button:hover:not(:disabled) {
  color: var(--accent);
  background: var(--wash);
}
.dates :focus-visible {
  outline-offset: -2px;
}
.statement {
  padding: 14px 0;
}
.period-label {
  font-size: 13px;
  gap: 4px 14px;
}
.figures {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-block: 16px 2px;
}
.figures > div {
  padding-right: 10px;
}
.figures > div + div {
  padding-left: clamp(14px, 2.6cqw, 36px);
  border-left: 1px solid var(--border);
}
.figures span {
  color: var(--label);
  gap: 7px;
  margin-bottom: 5px;
}
.figures svg {
  color: var(--accent);
}
.figures strong {
  font: 700 clamp(22px, 2.5cqw, 30px)/1.3 var(--number);
}
.figures small {
  margin-left: 5px;
  font-size: 13px;
  color: var(--muted);
}
.first-step {
  justify-content: space-between;
  flex-wrap: wrap;
  padding-block: 18px 8px;
}
.notice,
.estimation {
  margin-top: 10px;
  font-size: 13px;
  color: var(--muted);
}
.notice {
  flex-wrap: wrap;
  gap: 4px 12px;
}
.explain {
  align-items: flex-start;
  justify-content: space-between;
  border-top: 1px solid var(--line);
  padding-top: 5px;
}
.explain summary,
.text-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  font-size: 13px;
  font-weight: 550;
  color: var(--accent);
  white-space: nowrap;
  cursor: pointer;
}
.explain summary::-webkit-details-marker {
  display: none;
}
.explain details[open] summary svg:last-child {
  transform: rotate(180deg);
}
.explain p {
  font-size: 13px;
  line-height: 1.75;
  margin-block: 4px;
}
.text-action:hover,
.explain summary:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
@media (min-width: 1081px) {
  .summary {
    display: flex;
    flex-direction: column;
    flex: 0.3 0 auto;
  }
  .statement {
    display: grid;
    align-content: center;
    flex: 1 0 auto;
  }
  .period-label,
  .explain summary,
  .text-action,
  .explain p,
  .figures small {
    font-size: 0.9375rem;
  }
  .figures strong {
    font-size: 2.25rem;
    font-variant-numeric: lining-nums tabular-nums;
  }
  .dates input[type="date"] {
    min-height: 2.625rem;
    width: 10.5rem;
  }
}
@media (min-width: 1081px) and (max-height: 950px) {
  .statement {
    padding-block: 8px;
  }
  .first-step {
    padding-block: 8px 0;
  }
}
@container ledger (max-width: 640px) {
  .period-controls {
    gap: 8px;
  }
  .period-controls .tabs button {
    padding-inline: 13px;
  }
  .period-controls select {
    max-width: 45%;
    min-width: 0;
    padding-inline: 6px;
  }
  .dates {
    order: 2;
    flex: 1 1 195px;
    min-width: 0;
  }
  .dates input[type="date"] {
    width: 100%;
    min-height: 40px;
  }
  .reset {
    order: 3;
  }
  .statement {
    padding-block: 12px;
  }
  .period-label,
  .figures span {
    font-size: 13px;
  }
  .figures {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 14px;
  }
  .figures > div:nth-child(3) {
    border-left: none;
    padding-left: 0;
  }
  .figures > div {
    padding-right: 3px;
  }
}
@container ledger (max-width: 350px) {
  .period-controls .tabs button {
    padding-inline: 10px;
  }
  .figures strong {
    font-size: 19px;
  }
}
</style>
