<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { BookOpenText, ChevronDown, ClipboardList, Clock3, Download, ListFilter, Plus, Search } from "lucide-vue-next";
import { accountIds, type AccountId } from "../../domain/types";
import Account from "../Account.vue";
import Portrait from "../assets/Portrait.vue";
import { accounts as profiles } from "../accounts";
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
const avatar = (id: AccountId) => profiles.find((p) => p.id === id)!.avatar;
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
      <div class="ledger-title">
        <h1>收支账本</h1>
        <button v-if="pending" class="pending" @click="showEntries({ pending: true })">
          <Clock3 :size="14" aria-hidden="true"/>{{ pending }} 笔待核算
        </button>
      </div>
      <div class="actions">
        <button class="btn" :disabled="tab !== 'overview' && !count" @click="exportCsv">
          <Download :size="16" />导出 CSV
        </button>
        <button class="btn" @click="inventory(actionDay)"><ClipboardList :size="16" />盘点库存</button>
        <button class="btn primary" @click="record(scope, actionDay)"><Plus :size="16" />记一笔</button>
      </div>
    </div>
    <div class="ledger-nav">
      <div class="views tabs" role="group" aria-label="账本视图">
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
      <div class="result-head" role="status">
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
        <div v-if="filtered.length" class="movement-labels" aria-hidden="true">
          <span>发生时间</span><span>账号</span><span>收支与用途</span><span>核算状态</span><span>操作</span>
        </div>
        <article
          v-for="{ entry, status: rowStatus, settledOn: closed } in filtered.slice(0, limit)"
          :key="entry.id"
          class="movement"
          :class="{ voided: rowStatus === 'void' }"
        >
          <time class="time" :datetime="entry.occurredAt">
            <b>{{ entry.effectiveDate }}</b>
            <small class="muted">{{ clock(entry.occurredAt) }}</small>
          </time>
          <span class="record-avatar" :data-id="entry.accountId">
            <Portrait :asset="avatar(entry.accountId)" />{{ entry.accountId }}
          </span>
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
          <button v-if="rowStatus !== 'void'" class="btn small undo" @click="voidEntry(entry.id)">撤销</button>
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
  width: 100%;
  min-width: 0;
  container: ledger / inline-size;
  gap: 12px;
  font-variant-numeric: tabular-nums;
}
.ledger-title, .ledger-nav, .views, .filters, .record-dates, .result-head,
.movement-leg, .pending {
  display: flex;
  align-items: center;
  gap: 10px;
}
.ledger-title { gap: 16px; }
.pending { color: var(--blue); font-size: 13px; gap: 5px; min-height: 30px; padding: 2px 9px; border-radius: var(--radius); background: var(--frost); box-shadow: var(--inset); }
.pending:hover, .text-action:hover { text-decoration: underline; text-underline-offset: 4px; }
.ledger-nav, .result-head { justify-content: space-between; }
.views { gap: 4px; }
.views button {
  padding: 7px clamp(14px, 3cqw, 48px);
  font-size: 16px;
  font-weight: 600;
  white-space: nowrap;
}
.views button:not(.active) { background: var(--frost); box-shadow: 0 1px 2px var(--border); }
.views button:focus-visible { outline-offset: -3px; }
.ledger-nav select, .filters select { width: auto; }
.ledger-nav select { box-shadow: var(--inset); }
.records, .ledger-nav select { font-size: 14px; }
.ledger-nav select, .records select, .records input {
  min-height: 36px;
  padding-block: 6px;
}
.records {
  padding: clamp(14px, 2cqw, 24px);
  min-width: 0;
}
.filters { flex-wrap: wrap; }
.search { position: relative; flex: 1; min-width: 180px; }
.search svg { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: var(--muted); }
.records .search input { width: 100%; padding-left: 34px; }
.record-dates { gap: 8px; font-size: 13px; }
.record-dates input { min-width: 0; width: 146px; }
.result-head { min-height: 36px; font-size: 13px; margin-block: 10px; }
.text-action { color: var(--blue); font-weight: 550; }
.empty-results { display: grid; justify-items: center; gap: 10px; text-align: center; padding: 44px 0; border-top: 1px solid var(--line); }
.empty-results p { color: var(--ink); font-size: 17px; font-weight: 600; }
.empty-results svg { color: var(--blue); }
.empty-results .btn { margin-top: 10px; }
.unassigned { padding: 12px; margin-bottom: 12px; background: var(--wash); border-radius: var(--radius); }
.unassigned summary, .observation summary { cursor: pointer; }
.movement, .movement-labels, .observation summary {
  display: grid;
  grid-template-columns: 112px 100px minmax(0,1fr) 92px 64px;
  align-items: center;
  gap: 16px;
  padding: 13px 10px;
}
.movement-labels {
  font-size: 12px;
  color: var(--muted);
  background: var(--wash);
  padding-block: 8px;
}
.movement, .observation { background: var(--frost); border-top: 1px solid var(--line); }
.movement-labels span:last-child, .undo { justify-self: end; }
.record-avatar {
  --portrait: 40px;
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  color: var(--blue);
}
.record-avatar .portrait { border-radius: 5px; border: 1px solid var(--border); }
.record-avatar[data-id="FC"] :deep(img) { width: 575%; left: -10%; top: -64%; }
.undo { min-height: 36px; font-size: 13px; }
.undo:hover { color: var(--red); }
.time, .description, .movement-status { display: grid; gap: 3px; font-size: 13px; }
.time b { font-weight: 550; }
.time small, .description small { font-size: 12px; }
.description { min-width: 0; font-size: 14px; overflow-wrap: anywhere; }
.movement-leg { flex-wrap: wrap; gap: 7px; }
.movement-status { justify-items: start; }
.status { color: var(--muted); font-weight: 600; }
.status[data-state="pending"] { color: var(--blue); }
.status[data-state="settled"] { color: var(--positive); }
.voided .description { text-decoration: line-through; color: var(--muted); }
.observation summary { grid-template-columns: 115px minmax(116px,1fr) auto auto; }
.observation summary::-webkit-details-marker { display: none; }
.observation[open] summary svg { transform: rotate(180deg); }
.observation[open] summary, .movement:hover, .observation summary:hover { background: var(--selected); box-shadow: inset 0 0 0 2px var(--select-line); }
.observation .counts { font-size: 13px; }
.observation table { min-width: 0; width: 100%; table-layout: fixed; }
.observation :is(th,td) { text-align: right; white-space: normal; overflow-wrap: anywhere; }
.observation :is(th,td):first-child { text-align: left; }
.observation .actions { padding: 12px; justify-content: end; }
.more { display: flex; margin: 16px auto 0; }
@container ledger (max-width: 720px) {
  .ledger-title { justify-content: space-between; width: 100%; }
  .page-head .actions { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 8px; width: 100%; }
  .page-head .actions .btn { padding-inline: 4px; font-size: 13px; gap: 4px; }
  .ledger-nav { gap: 6px; }
  .views { gap: 3px; flex: 1; }
  .views button { flex: 1; font-size: 14px; padding-inline: 2px; }
  .ledger-nav select { min-width: 0; padding-inline: 6px; }
  .search { flex-basis: 100%; }
  .filters { gap: 8px; }
  .filters select { min-width: 0; flex: 1; }
  .record-dates { width: 100%; gap: 5px; }
  .records .record-dates input { width: 0; flex: 1; padding-inline: 4px; }
  .movement-labels { display: none; }
  .movement, .observation summary { font-size: 13px; gap: 7px; padding: 8px; }
  .movement { grid-template-columns: auto minmax(0,1fr) auto; }
  .record-avatar { --portrait: 32px; gap: 4px; }
  .movement .time { grid-column: 2; grid-row: 1; }
  .movement .description { grid-column: 1/-1; grid-row: 2; }
  .movement .undo { grid-column: 3; grid-row: 1; min-width: 37px; padding-inline: 9px; }
  .movement-status { grid-column: 1/-1; grid-row: 3; font-size: 12px; }
  .time, .movement-status { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; }
  .observation summary { grid-template-columns: minmax(0,1fr) auto auto; }
  .observation .counts { grid-column: 1/-1; grid-row: 2; font-size: 12px; }
  .observation :is(th,td) { font-size: 12px; padding: 8px 3px; }
  .observation :is(th,td):first-child { width: 62px; }
  .observation .actions { gap: 6px; }
  .observation .btn { font-size: 12px; padding-inline: 8px; }
}
@container ledger (max-width: 350px) {
  .views { gap: 2px; }
  .views button { font-size: 13px; padding-inline: 2px; }
  .page-head .actions svg { display: none; }
  .ledger-nav select { max-width: 103px; }
  .ledger-title { gap: 6px; }
  .records { padding: 9px; }
}
@container ledger (max-width: 312px) {
  .ledger-nav { flex-wrap: wrap; }
  .views { flex-basis: 100%; }
  .views button { flex: 1; }
  .ledger-nav select { max-width: none; width: 100%; }
}
</style>
