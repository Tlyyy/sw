<script setup lang="ts">
import { ChevronDown } from "lucide-vue-next";
import { accountIds } from "../../domain/types";
import { useBook } from "../context";
import { clock, fmt, tone } from "./display";
import type { Filter, Statement } from "./queries";

defineProps<{ summary: Statement }>();
defineEmits<{ browse: [query: Partial<Filter>] }>();
const { inventory } = useBook();
</script>

<template>
  <section class="panel intervals">
    <header>
      <h2>盘点核算明细</h2>
      <span class="muted">{{ summary.account || "全部账号" }} · {{ summary.resource.title }}</span>
    </header>
    <details
      v-for="{ from, to, days, outside, count, result, accounts, readings, sameTime } in summary.intervals"
      :key="from.effectiveDate + '/' + to.effectiveDate"
    >
      <summary>
        <span class="pair">
          <b v-if="!summary.account && accounts.length < accountIds.length">{{ accounts.join("、") }}</b>
          <span>{{ from.effectiveDate }} {{ sameTime ? clock(readings[0].fromAt) : "" }}</span>
          <span>至 {{ to.effectiveDate }} {{ sameTime ? clock(readings[0].toAt) : "" }}</span>
        </span>
        <span class="period-tag" :class="{ negative: outside }"
          >{{ days }} 天{{ outside ? " · 跨期未计入" : "" }}</span
        >
        <strong :class="tone(result.income)"
          >{{ fmt(result.income, true) }} {{ summary.resource.unit }}</strong
        >
        <ChevronDown :size="16" />
      </summary>
      <div class="details">
        <div v-if="!sameTime" class="cutoffs">
          <span v-for="{ id, fromAt, toAt } in readings" :key="id">
            <b>{{ id }}</b> {{ clock(fromAt) }} → {{ clock(toAt) }}
          </span>
        </div>
        <p>
          库存净变 {{ fmt(result.net, true) }}，支出 {{ fmt(result.applied) }}，净转入
          {{ fmt(result.transfer, true) }}，净调增 {{ fmt(result.adjustment, true) }}。其中已记收入
          {{ fmt(result.marked) }} {{ summary.resource.unit }}。
        </p>
        <button @click="inventory(from.effectiveDate, accounts.length === 1 ? accounts[0] : undefined)">
          上次盘点
        </button>
        <button @click="inventory(to.effectiveDate, accounts.length === 1 ? accounts[0] : undefined)">
          本次盘点
        </button>
        <button
          v-if="count"
          @click="$emit('browse', { settledFrom: from.effectiveDate, settledOn: to.effectiveDate })"
        >
          核对 {{ count }} 笔流水
        </button>
      </div>
    </details>
  </section>
</template>

<style scoped>
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 13px;
  margin-bottom: 12px;
}
.intervals {
  padding-bottom: 6px;
}
summary {
  cursor: pointer;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(12%, auto) auto;
  align-items: center;
  gap: 14px;
  font-size: 14px;
  padding-block: 13px;
  border-top: 1px solid var(--line);
}
summary::-webkit-details-marker {
  display: none;
}
details[open] summary svg {
  transform: rotate(180deg);
}
summary:hover,
details[open] summary {
  color: var(--accent);
}
summary strong {
  text-align: right;
}
.pair {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.pair b {
  flex-basis: 100%;
}
.cutoffs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  color: var(--label);
}
.period-tag {
  font-size: 13px;
}
.period-tag:not(.negative) {
  color: var(--muted);
}
.details {
  padding-bottom: 12px;
  font-size: 13px;
  line-height: 1.75;
}
button {
  min-height: 38px;
  color: var(--accent);
  font-weight: 550;
  margin-right: 16px;
}
button:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
@container ledger (min-width: 1400px) {
  .intervals {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 2.5rem;
    align-items: start;
  }
  header,
  details:only-of-type {
    grid-column: 1 / -1;
  }
  header,
  .details,
  .period-tag {
    font-size: 0.9375rem;
  }
  summary {
    font-size: 1rem;
    padding-block: 0.625rem;
  }
}
@container ledger (max-width: 640px) {
  summary {
    grid-template-columns: minmax(0, 1fr) auto auto;
    font-size: 13px;
    gap: 7px;
  }
  .pair {
    display: grid;
  }
  .period-tag {
    grid-row: 2;
    grid-column: 1/-1;
  }
}
</style>
