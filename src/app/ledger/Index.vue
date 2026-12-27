<script setup lang="ts">
import { ClipboardList, Clock3, Download, Plus } from "lucide-vue-next";
import { accountIds } from "../../domain/types";
import { useBook } from "../context";
import { views, type Filter, type View } from "./queries";
import { useLedger } from "./useLedger";
import Summary from "./Summary.vue";
import Accounts from "./Accounts.vue";
import Intervals from "./Intervals.vue";
import Trend from "./Trend.vue";
import IncomeCalendar from "./IncomeCalendar.vue";
import Records from "./Records.vue";

const { inventory, record } = useBook();
const {
  view,
  account,
  period,
  anchor,
  metric,
  filter,
  ledger,
  summary,
  pending,
  records,
  actionDay,
  showView,
  pickDay,
  exportCsv,
} = useLedger();

function navigate(e: KeyboardEvent, key: View) {
  const tabs = Object.keys(views) as View[];
  if (!["ArrowLeft", "ArrowRight", "End", "Home"].includes(e.key)) return;
  e.preventDefault();
  const offset = e.key === "ArrowLeft" ? -1 : 1;
  const i =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? tabs.length - 1
        : (tabs.indexOf(key) + offset + tabs.length) % tabs.length;
  showView(tabs[i]);
  (e.currentTarget as HTMLElement).parentElement?.querySelectorAll("button")[i].focus();
}

function inspect(day: string) {
  pickDay(day);
  window.scrollTo(0, 0);
}
function browse(query: Partial<Filter>) {
  showView("movements", query);
  window.scrollTo(0, 0);
}
</script>

<template>
  <div class="page ledger">
    <div class="page-head">
      <div class="title">
        <h1>收支明细</h1>
        <button v-if="pending" class="pending" @click="browse({ status: 'pending' })">
          <Clock3 :size="15" />{{ pending }} 笔待核算
        </button>
      </div>
      <div class="actions">
        <button class="btn" :disabled="records && !records.rows.length" @click="exportCsv">
          <Download :size="16" />导出 CSV
        </button>
        <button class="btn" @click="inventory(actionDay, account)">
          <ClipboardList :size="16" />盘点库存
        </button>
        <button class="btn primary" @click="record(account, actionDay)"><Plus :size="17" />记一笔</button>
      </div>
    </div>
    <div class="ledger-nav">
      <div class="views" role="group" aria-label="账本视图">
        <button
          v-for="(name, key) in views"
          :key="key"
          :aria-pressed="view === key"
          @keydown="navigate($event, key)"
          @click="showView(key)"
        >
          {{ name }}
        </button>
      </div>
      <select v-model="account" aria-label="收支账号">
        <option :value="undefined">全部账号</option>
        <option v-for="id in accountIds" :key="id" :value="id">{{ id }}</option>
      </select>
    </div>
    <Records v-if="records" v-model="filter" :account="account" :records="records" @inspect="inspect" />
    <template v-else>
      <Summary
        v-model:period="period"
        v-model:anchor="anchor"
        v-model:metric="metric"
        :summary="summary"
        @browse="browse"
      />
      <div class="comparison">
        <Accounts :summary="summary" @select="account = $event" />
        <Trend
          :ledger="ledger"
          :metric="metric"
          :end="summary.end"
          :price="summary.price"
          :account="account"
          @pick="inspect"
        />
      </div>
      <IncomeCalendar
        :ledger="ledger"
        :account="account"
        :date="summary.date"
        :today="summary.today"
        :metric="metric"
        :price="summary.price"
        @pick="inspect"
      />
      <Intervals v-if="summary.intervals.length" :summary="summary" @browse="browse" />
    </template>
  </div>
</template>

<style scoped>
.ledger {
  width: 100%;
  min-width: 0;
  container: ledger / inline-size;
}
.title,
.ledger-nav,
.views,
.pending {
  display: flex;
  align-items: center;
  gap: 16px;
}
.pending {
  color: var(--accent);
  font-size: 14px;
  gap: 6px;
  min-height: 32px;
}
.pending:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}
.ledger-nav {
  justify-content: space-between;
  border-bottom: 1px solid var(--border);
}
.views {
  gap: 14px;
  align-self: stretch;
}
.views button {
  padding: 10px 14px;
  color: var(--label);
  font-size: 16px;
  border-bottom: 3px solid transparent;
  white-space: nowrap;
  margin-bottom: -1px;
}
.views button[aria-pressed="true"] {
  font-weight: 600;
  color: var(--accent);
  border-color: currentColor;
}
.views button:hover {
  color: var(--accent);
}
.views button:focus-visible {
  outline-offset: -3px;
}
.ledger-nav select {
  width: auto;
  margin-bottom: 8px;
  min-width: 122px;
}
.comparison {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr);
  gap: 16px;
}
@media (min-width: 1081px) {
  .ledger {
    display: flex;
    flex-direction: column;
  }
  .comparison {
    flex: 1 0 auto;
    gap: 18px;
  }
  .views button {
    font-size: 1.125rem;
  }
  .pending {
    font-size: 1rem;
  }
}
@media (min-width: 1081px) and (max-height: 950px) {
  .ledger {
    gap: 12px;
  }
}
@container ledger (max-width: 890px) {
  .comparison {
    grid-template-columns: minmax(0, 1fr);
  }
}
@container ledger (max-width: 720px) {
  .title {
    justify-content: space-between;
    width: 100%;
  }
  .page-head .actions {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    width: 100%;
  }
  .page-head .actions .btn {
    padding-inline: 4px;
    font-size: 13px;
    gap: 4px;
  }
  .ledger-nav {
    gap: 6px;
  }
  .views {
    gap: 10px;
  }
  .views button {
    padding-inline: 2px;
    font-size: 14px;
  }
  .ledger-nav select {
    min-width: 0;
    padding-inline: 6px;
  }
}
@container ledger (max-width: 350px) {
  .views {
    gap: 4px;
  }
  .views button {
    font-size: 13px;
  }
  .page-head .actions svg {
    display: none;
  }
  .ledger-nav select {
    max-width: 102px;
  }
}
@container ledger (max-width: 289px) {
  .ledger-nav {
    flex-wrap: wrap;
  }
  .views {
    flex-basis: 100%;
  }
  .views button {
    flex: 1;
  }
  .ledger-nav select {
    max-width: none;
    width: 100%;
  }
}
</style>
