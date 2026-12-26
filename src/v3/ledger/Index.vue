<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { BookOpenText, ChevronDown, ClipboardList, Download, ListFilter, Plus, Search } from "lucide-vue-next";
import { accountIds, type AccountId } from "../../domain/types";
import Account from "../Account.vue";
import { useBook } from "../context";
import { accountOf } from "../model";
import { balanceOf, movementKind, reconcile, type Status } from "./engine";
import { amounts, clock, downloadCsv, fmt, kinds, statuses } from "./display";
import Overview from "./Overview.vue";

const { book, today, inventory, record, voidEntry, toast, focus } = useBook();
const tabs = { overview: "收支概览", movements: "流水明细", history: "历史库存" };
const tab = ref<keyof typeof tabs>("overview");
const overview = ref<InstanceType<typeof Overview>>();
const account = ref<AccountId | "">(accountOf(focus.value) ?? "");
const type = ref<keyof typeof kinds | "">("");
const status = ref<Status | "">("");
const text = ref("");
const from = ref("");
const to = ref("");
const settledOn = ref("");
const limit = ref(30);
const ledger = computed(() => reconcile(book.value));
const scope = computed(() => account.value || undefined);
const within = (date: string) => (!from.value || date >= from.value) && (!to.value || date <= to.value);
const search = computed(() => text.value.trim().toLowerCase());
const filtered = computed(() =>
  ledger.value.rows
    .filter(({ entry: e, status: s, settledOn: day }) => {
      if (!within(e.effectiveDate) || (account.value && account.value !== e.accountId)) return false;
      if ((status.value && status.value !== s) || (settledOn.value && day !== settledOn.value)) return false;
      if (type.value && !e.legs.some((leg) => movementKind(e, leg) === type.value)) return false;
      return (
        !search.value ||
        [e.note, e.accountId, e.taskId, ...e.legs.map((leg) => leg.note)].some((value) =>
          value?.toLowerCase().includes(search.value),
        )
      );
    })
    .reverse(),
);
const unassigned = computed(() =>
  account.value || status.value || settledOn.value || (type.value && type.value !== "expense")
    ? []
    : book.value.unassigned.filter(
        (row) => within(row.effectiveDate) && row.note.toLowerCase().includes(search.value),
      ),
);
const history = computed(() =>
  ledger.value.snapshots
    .filter((s) => within(s.effectiveDate))
    .reverse()
    .map((s) => ({ ...s, balance: balanceOf(s, scope.value) })),
);
const count = computed(() =>
  tab.value === "movements" ? filtered.value.length + unassigned.value.length : history.value.length,
);
const pending = computed(
  () =>
    ledger.value.rows.filter(
      (row) => row.status === "pending" && (!account.value || row.entry.accountId === account.value),
    ).length,
);
const counterparts = computed(() => {
  const peers = new Map<string, AccountId>();
  const groups = new Map<string, { id: string; accountId: AccountId }>();
  for (const { entry } of ledger.value.rows) {
    if (!entry.groupId || !entry.legs.some((leg) => leg.kind.startsWith("transfer-"))) continue;
    const peer = groups.get(entry.groupId);
    if (!peer) groups.set(entry.groupId, entry);
    else {
      peers.set(entry.id, peer.accountId);
      peers.set(peer.id, entry.accountId);
    }
  }
  return peers;
});
const accounts = computed(() => (scope.value ? [scope.value] : accountIds));
const targetDate = computed(() =>
  tab.value === "overview" ? overview.value?.date : from.value && from.value === to.value ? from.value : undefined,
);
const actionDay = computed(() =>
  targetDate.value && targetDate.value <= today.value ? targetDate.value : today.value,
);
const hasFilters = computed(
  () => !!(from.value || to.value || status.value || type.value || text.value || settledOn.value),
);

watch([from, to, account, status, type, text, settledOn], () => {
  limit.value = 30;
});
function applyFocus(value: string) {
  account.value = accountOf(value) ?? "";
  if (value === "pending") return showEntries({ pending: true });
  clear();
  showTab(value === "entries" ? "movements" : value === "inventory" ? "history" : "overview");
  if (value === "day" || value === "week" || value === "month") overview.value?.pickPeriod(value);
  if (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value <= today.value &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  ) {
    overview.value?.pickDay(value);
  }
}
onMounted(() => applyFocus(focus.value));
watch(focus, applyFocus);
function clear() {
  from.value = to.value = text.value = settledOn.value = "";
  status.value = type.value = "";
  limit.value = 30;
}
function showTab(next: keyof typeof tabs) {
  if (next !== tab.value) clear();
  tab.value = next;
}
function navigateViews(e: KeyboardEvent, key: keyof typeof tabs) {
  const views = Object.keys(tabs) as (keyof typeof tabs)[];
  if (!["ArrowLeft", "ArrowRight", "End", "Home"].includes(e.key)) return;
  e.preventDefault();
  const offset = e.key === "ArrowLeft" ? -1 : 1;
  const i =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? views.length - 1
        : (views.indexOf(key) + offset + views.length) % views.length;
  showTab(views[i]);
  (e.currentTarget as HTMLElement).parentElement?.querySelectorAll("button")[i].focus();
}
function showEntries(filter: { settledOn?: string; pending?: boolean; from?: string; to?: string }) {
  clear();
  tab.value = "movements";
  settledOn.value = filter.settledOn ?? "";
  status.value = filter.pending ? "pending" : "";
  from.value = filter.from ?? "";
  to.value = filter.to ?? "";
  window.scrollTo(0, 0);
}
function showDay(day: string) {
  showTab("overview");
  overview.value?.pickDay(day);
  window.scrollTo(0, 0);
}
function exportCsv() {
  if (tab.value === "overview") return overview.value?.exportReport();
  const day = from.value || to.value ? (from.value || "起始") + "-" + (to.value || "至今") : "全部日期";
  const title = [tabs[tab.value], account.value || "五号", day].join("-");
  if (tab.value === "movements") {
    downloadCsv(title, [
      [
        "发生日期",
        "时间",
        "账号",
        "类型",
        "银子（万）",
        "普通蛋",
        "专用蛋",
        "内丹碎片",
        "状态",
        "核算日期",
        "备注",
        "项目备注",
        "流水编号",
        "关联组",
        "任务编号",
        "对应账号",
      ],
      ...filtered.value.flatMap(({ entry, status, settledOn }) =>
        entry.legs.map((leg) => [
          entry.effectiveDate,
          clock(entry.occurredAt),
          entry.accountId,
          kinds[movementKind(entry, leg)],
          leg.resources.silverWan,
          leg.resources.regularEggs,
          leg.resources.dedicatedEggs,
          leg.resources.innerShards,
          statuses[status],
          settledOn,
          entry.note,
          leg.note,
          entry.id,
          entry.groupId,
          entry.taskId,
          counterparts.value.get(entry.id),
        ]),
      ),
      ...unassigned.value.map((row) => [
        row.effectiveDate,
        clock(row.recordedAt),
        "",
        "支出",
        row.amountWan,
        "",
        "",
        "",
        "未归属",
        "",
        row.note,
        "",
        row.id,
        "",
        "",
        "",
      ]),
    ]);
  } else {
    downloadCsv(title, [
      ["盘点日期", "时间", "账号", "银子（万）", "普通蛋", "专用蛋", "内丹碎片"],
      ...history.value.flatMap((s) =>
        accounts.value.map((id) => {
          const b = s.accounts[id];
          return [
            s.effectiveDate,
            clock(s.recordedAt),
            id,
            b.silverWan,
            b.regularEggs,
            b.dedicatedEggs,
            b.innerShardCount,
          ];
        }),
      ),
    ]);
  }
  toast("已导出筛选结果");
}
</script>

<template>
  <div class="page ledger">
    <div class="page-head">
      <div><h1>收支账本</h1></div>
      <div class="actions">
        <button class="btn" :disabled="tab !== 'overview' && !count" @click="exportCsv">
          <Download :size="16" />导出 CSV
        </button>
        <button class="btn" @click="inventory(actionDay)"><ClipboardList :size="16" />盘点库存</button>
        <button class="btn primary" @click="record(scope, actionDay)"><Plus :size="16" />记一笔</button>
      </div>
    </div>
    <div class="ledger-nav">
      <div class="tabs" role="group" aria-label="账本视图">
        <button
          v-for="(name, key) in tabs"
          :key="key"
          :class="{ active: tab === key }"
          :aria-pressed="tab === key"
          @keydown="navigateViews($event, key)"
          @click="showTab(key)"
        >
          {{ name }}
        </button>
      </div>
      <button v-if="pending" class="pending" @click="showEntries({ pending: true })">
        {{ pending }} 笔待核算
      </button>
      <select v-model="account" aria-label="收支账号">
        <option value="">全部账号</option>
        <option v-for="id in accountIds" :key="id" :value="id">{{ id }}</option>
      </select>
    </div>
    <Overview
      v-show="tab === 'overview'"
      ref="overview"
      :ledger="ledger"
      :account="scope"
      @select="account = $event ?? ''"
      @entries="showEntries"
    />
    <section v-if="tab !== 'overview'" class="panel records">
      <div class="filters">
        <template v-if="tab === 'movements'">
          <label class="search">
            <Search :size="16" /><input
              v-model="text"
              type="search"
              aria-label="搜索流水"
              placeholder="搜索备注、账号或任务"
            />
          </label>
          <select v-model="type" aria-label="流水类型">
            <option value="">全部类型</option>
            <option v-for="(name, key) in kinds" :key="key" :value="key">{{ name }}</option>
          </select>
          <select v-model="status" aria-label="核算状态">
            <option value="">全部状态</option>
            <option v-for="(name, key) in statuses" :key="key" :value="key">{{ name }}</option>
          </select>
        </template>
        <div class="record-dates">
          <input v-model="from" type="date" :max="to || today" aria-label="起始日期" />
          <span class="muted">至</span>
          <input v-model="to" type="date" :min="from" :max="today" aria-label="结束日期" />
        </div>
      </div>
      <div class="result-head">
        <span v-if="from && to && from > to" class="negative">结束日期不能早于起始日期</span>
        <span v-else class="muted">
          <template v-if="settledOn">{{ settledOn }} 盘点核算 · </template>
          {{ tab === "movements" ? "共 " + count + " 笔流水" : "共 " + count + " 次盘点" }}
        </span>
        <button v-if="hasFilters" class="btn small" @click="clear">清除筛选</button>
      </div>
      <div v-if="!count" class="empty-results muted">
        <component
          :is="hasFilters ? ListFilter : tab === 'history' ? ClipboardList : BookOpenText"
          :size="32"
          aria-hidden="true"
        />
        <p>{{ hasFilters ? "没有符合条件的记录" : tab === "history" ? "暂无库存记录" : "暂无流水记录" }}</p>
        <span v-if="hasFilters">试试放宽日期范围，或清除筛选。</span>
        <span v-else-if="tab === 'history'">保存五号库存后，可在这里按日期核对余额和补记流水。</span>
        <span v-else>记下实际收支，下次盘点后就能核对这笔记录。</span>
        <button v-if="!hasFilters && tab === 'history'" class="btn" @click="inventory()">首次盘点</button>
        <button v-if="!hasFilters && tab === 'movements'" class="btn" @click="record(scope)">添加流水</button>
      </div>
      <template v-if="tab === 'movements'">
        <details v-if="unassigned.length" class="unassigned">
          <summary>未归属账号的历史支出 {{ unassigned.length }} 笔，暂不计入核算</summary>
          <p v-for="row in unassigned" :key="row.id">
            {{ row.effectiveDate }} · {{ row.note }} · {{ fmt(row.amountWan) }} 万
          </p>
        </details>
        <article
          v-for="{ entry, status: rowStatus, settledOn: closed } in filtered.slice(0, limit)"
          :key="entry.id"
          class="movement"
          :class="{ voided: rowStatus === 'void' }"
        >
          <div class="time">
            <b>{{ entry.effectiveDate }}</b
            ><small class="muted">{{ clock(entry.occurredAt) }}</small>
          </div>
          <Account :id="entry.accountId" />
          <div class="description">
            <div v-for="(leg, i) in entry.legs" :key="i" class="movement-leg">
              <strong :class="{ positive: entry.source === 'income' }">{{
                kinds[movementKind(entry, leg)]
              }}</strong>
              <span v-if="counterparts.has(entry.id) && leg.kind.startsWith('transfer-')" class="muted">
                {{ leg.kind === "transfer-out" ? "至" : "来自" }} {{ counterparts.get(entry.id) }}
              </span>
              <span>{{ amounts(leg.resources) }}</span>
              <span v-if="leg.note && leg.note !== entry.note" class="muted">{{ leg.note }}</span>
            </div>
            <small v-if="entry.note || entry.taskId" class="muted">{{ entry.note || entry.taskId }}</small>
          </div>
          <div class="movement-status">
            <span class="status" :data-state="rowStatus">{{ statuses[rowStatus] }}</span>
            <button v-if="closed" class="text-action" @click="showDay(closed)">{{ closed }}</button>
          </div>
          <button v-if="rowStatus !== 'void'" class="btn small" @click="voidEntry(entry.id)">撤销</button>
        </article>
      </template>
      <template v-else>
        <details v-for="snapshot in history.slice(0, limit)" :key="snapshot.effectiveDate" class="observation">
          <summary>
            <span class="time"
              ><b>{{ snapshot.effectiveDate }}</b
              ><small class="muted">{{ clock(snapshot.recordedAt) }}</small></span
            >
            <strong>{{ fmt(snapshot.balance.silverWan) }} 万银子</strong>
            <span class="counts muted"
              >普通蛋 {{ fmt(snapshot.balance.regularEggs) }} · 专用蛋 {{ fmt(snapshot.balance.dedicatedEggs) }} ·
              内丹碎片 {{ fmt(snapshot.balance.innerShards) }}</span
            >
            <ChevronDown :size="16" />
          </summary>
          <table>
            <thead>
              <tr>
                <th>账号</th>
                <th>银子（万）</th>
                <th>普通蛋</th>
                <th>专用蛋</th>
                <th>内丹碎片</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="id in accounts" :key="id">
                <td><Account :id="id" /></td>
                <td>{{ fmt(snapshot.accounts[id].silverWan) }}</td>
                <td>{{ fmt(snapshot.accounts[id].regularEggs) }}</td>
                <td>{{ fmt(snapshot.accounts[id].dedicatedEggs) }}</td>
                <td>{{ fmt(snapshot.accounts[id].innerShardCount) }}</td>
              </tr>
            </tbody>
          </table>
          <div class="actions">
            <button class="btn small" @click="showDay(snapshot.effectiveDate)">当日收支</button>
            <button class="btn small" @click="record(scope, snapshot.effectiveDate)">补记流水</button>
            <button class="btn small" @click="inventory(snapshot.effectiveDate)">修改盘点</button>
          </div>
        </details>
      </template>
      <button
        v-if="limit < (tab === 'movements' ? filtered.length : history.length)"
        class="btn more"
        @click="limit += 30"
      >
        加载更多
      </button>
    </section>
  </div>
</template>

<style scoped>
.ledger {
  min-width: 0;
}
.ledger-nav,
.filters,
.result-head,
.record-dates,
.movement-leg {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
}
.ledger-nav select,
.filters select {
  width: auto;
}
.ledger-nav select {
  margin-left: auto;
}
.ledger-nav {
  border-bottom: 1px solid var(--line);
}
.ledger-nav select {
  margin-bottom: 9px;
}
.ledger-nav .tabs {
  padding: 0;
  gap: 24px;
  border-radius: 0;
  background: none;
}
.ledger-nav .tabs button {
  position: relative;
  font-size: 15px;
  padding: 12px 2px 15px;
  border-radius: 0;
}
.ledger-nav .tabs button.active {
  background: none;
  box-shadow: none;
}
.ledger-nav .tabs button.active::after {
  content: "";
  position: absolute;
  inset: auto 0 0;
  height: 3px;
  background: var(--accent);
  border-radius: 4px 4px 0 0;
}
.ledger-nav .tabs button:focus-visible {
  outline-offset: -3px;
}
.pending,
.text-action {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font-size: 13px;
  font-weight: 600;
}
.pending {
  color: var(--gold);
  margin: 0 0 8px 8px;
  background: #faf1da;
  padding: 6px 10px;
  border-radius: 8px;
}
.pending:hover,
.text-action:hover {
  text-decoration: underline;
}
.search {
  position: relative;
  flex: 1;
  min-width: 190px;
}
.search svg {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--muted);
}
.search input {
  width: 100%;
  padding-left: 34px;
}
.record-dates {
  flex-wrap: nowrap;
  gap: 8px;
  font-size: 13px;
}
.record-dates input {
  min-width: 0;
  width: 155px;
}
.result-head {
  min-height: 36px;
  font-size: 13px;
  margin: 12px 0 6px;
  justify-content: space-between;
}
.empty-results {
  text-align: center;
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 54px 16px;
  border-top: 1px solid var(--line);
  background: linear-gradient(#f6faf7, transparent);
}
.empty-results p {
  color: var(--ink);
  font-size: 18px;
  font-weight: 650;
}
.empty-results svg {
  color: var(--accent);
  margin-bottom: 4px;
}
.empty-results .btn {
  margin-top: 10px;
}
.status {
  color: var(--muted);
  background: var(--bg);
  border-radius: 6px;
  padding: 3px 8px;
  font-size: 12px;
}
.status[data-state="pending"] {
  color: var(--gold);
  background: #fbf2df;
}
.status[data-state="settled"] {
  color: var(--accent);
  background: var(--soft);
}
.movement:hover,
.observation summary:hover {
  background: #f7faf8;
}
.observation summary:focus-visible {
  outline: 2px solid var(--accent);
}
.observation[open] summary {
  background: var(--soft);
}
.records {
  font-size: 14px;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.unassigned {
  margin-bottom: 12px;
  padding: 12px 16px;
  background: var(--soft);
  border-radius: 10px;
  overflow-wrap: anywhere;
}
.unassigned summary,
.observation summary {
  cursor: pointer;
}
.movement,
.observation summary {
  display: grid;
  align-items: center;
  padding: 18px 0;
  border-top: 1px solid var(--line);
  gap: 16px;
}
.movement {
  grid-template-columns: 100px 75px 1fr 96px 60px;
}
.time,
.description,
.movement-status {
  display: grid;
  gap: 5px;
}
.description {
  min-width: 0;
  overflow-wrap: anywhere;
}
.movement-leg {
  gap: 7px;
}
.movement-status {
  justify-items: start;
  font-size: 13px;
}
.voided .description {
  text-decoration: line-through;
  color: var(--muted);
}
.observation summary {
  grid-template-columns: 124px minmax(120px, 1fr) auto auto;
}
.observation[open] summary svg {
  transform: rotate(180deg);
}
.observation summary::-webkit-details-marker {
  display: none;
}
.observation .counts {
  font-size: 13px;
}
.observation table {
  min-width: 0;
  width: 100%;
  table-layout: fixed;
}
.observation :is(th, td) {
  text-align: right;
  white-space: normal;
  overflow-wrap: anywhere;
}
.observation :is(th, td):first-child {
  text-align: left;
}
.observation .actions {
  padding-block: 14px;
  justify-content: end;
}
.more {
  display: flex;
  margin: 16px auto 0;
}
@media (max-width: 760px) {
  .ledger .page-head .actions {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
    width: 100%;
  }
  .ledger .page-head .btn {
    font-size: 13px;
    padding-inline: 6px;
    gap: 5px;
  }
  .ledger-nav,
  .filters {
    gap: 9px;
  }
  .ledger-nav .tabs {
    width: 100%;
    gap: 10px;
    border-bottom: 1px solid var(--line);
  }
  .ledger-nav .tabs button {
    flex: 1;
    padding-inline: 5px;
  }
  .ledger-nav select {
    margin-left: 0;
    margin-bottom: 0;
    order: 2;
  }
  .pending {
    order: 3;
    margin-left: auto;
    margin-bottom: 0;
  }
  .ledger-nav {
    border-bottom: 0;
  }
  .search {
    flex-basis: 100%;
  }
  .filters select {
    flex: 1;
    min-width: 0;
  }
  .record-dates {
    width: 100%;
    gap: 5px;
  }
  .record-dates input {
    width: 0;
    flex: 1;
    padding-inline: 5px;
    font-size: 13px;
  }
  .movement,
  .observation summary {
    font-size: 13px;
    gap: 10px;
    padding-block: 14px;
  }
  .movement {
    grid-template-columns: 62px 1fr auto;
  }
  .movement .time {
    grid-column: 2/3;
    grid-row: 1;
  }
  .movement .description {
    grid-column: 1/-1;
    grid-row: 2;
  }
  .movement .btn {
    grid-column: 3;
    grid-row: 1;
    padding: 5px 9px;
  }
  .movement-status {
    grid-column: 1/-1;
    grid-row: 3;
    font-size: 12px;
  }
  .time,
  .movement-status {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
  }
  .observation summary {
    grid-template-columns: 1fr auto auto;
  }
  .observation .counts {
    grid-column: 1/-1;
    grid-row: 2;
    font-size: 12px;
  }
  .observation :is(th, td) {
    font-size: 12px;
    padding: 8px 3px;
  }
  .observation :is(th, td):first-child {
    width: 62px;
  }
  .observation .actions {
    gap: 6px;
  }
  .observation .btn {
    font-size: 12px;
    padding-inline: 8px;
  }
}
@media (max-width: 370px) {
  .ledger .page-head svg {
    display: none;
  }
}
</style>
