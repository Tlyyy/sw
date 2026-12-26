<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Gem,
  History,
  ScanLine,
  SlidersHorizontal,
  Sparkles,
} from "lucide-vue-next";
import { accountIds, type AccountId } from "../../domain/types";
import { formatGemLevel } from "../../domain/gems";
import { useBook } from "../context";
import Portrait from "../assets/Portrait.vue";
import Account from "../Account.vue";
import { latest, shiftDay } from "../ledger/engine";
import { fmt } from "../ledger/display";
import { plan, amount } from "./engine";
import type { Goal } from "./transactions";
import Budget from "./Budget.vue";
import Market from "./Market.vue";
import Settlement from "./Settlement.vue";

const { book, today, focus, inventory } = useBook();
const selected = ref<AccountId>("FC");
const tab = ref("beast");
const pane = ref<"market" | "budget" | "">("");
const action = ref<Goal>();
const info = ref<HTMLElement>();
const showingBeasts = computed(() => tab.value === "beast");
const page = computed(() => plan(book.value, today.value, showingBeasts.value ? undefined : tab.value));
const current = computed(() => page.value.accounts.find((a) => a.accountId === selected.value)!);
const observation = computed(() => latest(book.value, today.value));
const cards = computed(() => {
  const items = page.value.goals.map((goal, i) => ({
    ...goal,
    id: ["beast", "13", "14"][i],
  }));
  const saved = book.value.settings.gemPlan.targetLevel;
  if (!["13", "14"].includes(saved) && page.value.levels.includes(saved))
    items.push({ ...page.value.saved, id: saved });
  return items;
});
const history = computed(() =>
  book.value.entries
    .filter(
      (e) =>
        e.accountId === selected.value &&
        (e.taskId || e.source === "gem" || e.source === "beast") &&
        (!e.status || e.status === "confirmed"),
    )
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
    .map((entry) => {
      const resources = entry.legs.filter((l) => l.kind === "expense").map((l) => l.resources);
      const cost = resources
        .flatMap((r) => [
          r.silverWan ? fmt(r.silverWan) + " 万银子" : "",
          r.dedicatedEggs ? r.dedicatedEggs + " 专用蛋" : "",
          r.regularEggs ? r.regularEggs + " 普通蛋" : "",
          r.innerShards ? r.innerShards + " 碎片" : "",
        ])
        .filter(Boolean)
        .join(" · ");
      return { entry, cost: cost || "零支出" };
    }),
);
watch(
  focus,
  (key) => {
    if (key === "market") pane.value = "market";
    if (accountIds.includes(key as AccountId)) selected.value = key as AccountId;
    if (["beast", "13", "14"].includes(key)) tab.value = key;
    if (key) focus.value = "";
  },
  { immediate: true },
);
function inspect(id: AccountId) {
  selected.value = id;
  if (window.matchMedia("(max-width: 1079px)").matches) info.value?.scrollIntoView({ block: "start" });
}
function progress(a: typeof current.value) {
  const total = showingBeasts.value ? a.stages : a.items.reduce((n, g) => n + g.goal, 0);
  const done = showingBeasts.value ? a.done : total - a.gap;
  return done >= total ? 100 : Math.min(99, Math.round((100 * done) / total));
}
function duration(n: number | null, completed = false) {
  if (completed) return "已达标";
  if (n === null) return "待测算";
  return n ? `${amount(n)} 周` : "资源已够";
}
function dateOf(n: number | null) {
  return n && n < 5200 ? shiftDay(today.value, 7 * n) : "";
}
function budgetSaved(level: string) {
  pane.value = "";
  if (!showingBeasts.value || level !== page.value.target) tab.value = level;
}
</script>

<template>
  <div class="page goals">
    <header class="page-head">
      <div>
        <h1>养成计划</h1>
        <p>先养神兽，再升宝石。每个账号各用一份库存和周预算。</p>
      </div>
      <div class="actions">
        <button class="btn" @click="pane = 'market'"><ScanLine :size="17" />宝石行情</button>
        <button class="btn primary" @click="pane = 'budget'"><SlidersHorizontal :size="17" />目标与预算</button>
      </div>
    </header>

    <div class="milestones" :class="{ four: cards.length === 4 }" aria-label="选择养成目标">
      <button
        v-for="goal in cards"
        :key="goal.id"
        class="milestone"
        :aria-pressed="tab === goal.id"
        @click="tab = goal.id"
      >
        <span class="goal-name"
          ><Sparkles v-if="goal.id === 'beast'" :size="18" /><Gem v-else :size="18" />{{ goal.name }}</span
        >
        <strong :style="{ '--value': goal.percent + '%' }">{{ goal.percent }}<small>%</small></strong>
        <span class="track"><i :style="{ width: goal.percent + '%' }"></i></span>
        <small>{{ goal.detail }}</small>
      </button>
    </div>
    <div class="workspace">
      <section class="panel projections">
        <header class="between">
          <div>
            <h2>五号进度</h2>
            <p class="caption">
              {{ book.forecast === "manual" ? "手动周预算" : "近 " + book.forecast + " 天实际所得折算" }}
              · 神兽优先，再升至 {{ formatGemLevel(page.target)
              }}{{ page.target === book.settings.gemPlan.targetLevel ? "" : "（试算）" }}
            </p>
          </div>
          <button v-if="!observation" class="btn small" @click="inventory()">录入库存</button>
          <span v-else class="caption">库存 {{ observation.effectiveDate }} · 含此后流水</span>
        </header>
        <div class="forecast header">
          <span>账号</span><span>{{ showingBeasts ? "神兽进度" : "宝石进度" }}</span>
          <span>{{ observation ? "缺蛋 / 碎片" : "需蛋 / 碎片" }}</span>
          <span>{{ observation ? "银子缺口" : "宝石缺口" }}</span
          ><span>{{ observation ? "全部达标" : "宝石估价" }}</span>
        </div>
        <button
          v-for="a in page.accounts"
          :key="a.accountId"
          class="forecast row"
          :aria-pressed="a.accountId === selected"
          @click="inspect(a.accountId)"
        >
          <Account :id="a.accountId" />
          <span class="progress">
            <b>{{ progress(a) }}%</b>
            <span class="track"><i :style="{ width: progress(a) + '%' }"></i></span>
          </span>
          <span class="materials">
            {{ observation ? (a.estimate.eggs ?? "—") : a.need.eggs }} /
            {{ observation ? (!a.need.shards ? 0 : (a.estimate.shards ?? "—")) : a.need.shards }}
            <small v-if="showingBeasts || !observation">神兽 {{ a.done }}/{{ a.stages }}</small>
            <small v-else>差 {{ amount(a.gap) }} 颗</small>
          </span>
          <span v-if="observation">
            {{ a.estimate.gap === null ? "待核对" : amount(a.estimate.gap) + " 万" }}
            <small>周预算 {{ a.weekly === null ? "—" : amount(a.weekly) + " 万" }}</small>
          </span>
          <span v-else>{{ amount(a.gap) }} 颗</span>
          <strong v-if="observation">{{ duration(a.estimate.weeks, a.done === a.stages && !a.gap) }}</strong>
          <strong v-else>{{ amount(a.need.gems) }} 万</strong>
          <ChevronRight :size="16" />
        </button>
        <p class="caption">
          {{
            observation
              ? "银子缺口按今天补齐缺蛋计算，预计周数已扣除每周自然获得的蛋。打书和洗护符按估价计算。"
              : "宝石估价单位为万银币。录入库存后可对照各号的资源缺口、周预算与达标时间。"
          }}
        </p>
      </section>
      <section ref="info" class="panel details">
        <header class="between">
          <h2 class="goal-name">
            <Account :id="selected" />{{ showingBeasts ? "神兽毕业" : "宝石 " + formatGemLevel(page.target) }}
          </h2>
          <select
            aria-label="查看账号"
            :value="selected"
            @change="selected = ($event.target as HTMLSelectElement).value as AccountId"
          >
            <option v-for="id in accountIds" :key="id">{{ id }}</option>
          </select>
        </header>
        <p v-if="current.balance" class="caption">
          可用 {{ amount(current.balance.silverWan) }} 万银子 · 专用蛋 {{ current.balance.dedicatedEggs }} · 普通蛋
          {{ current.balance.regularEggs }} · 内丹碎片
          {{ current.balance.innerShardCount ?? "待补" }}
        </p>
        <div v-if="current.estimate.unknown" class="suggestion">
          <span>{{
            current.balance ? "可用量出现负数，请核对流水或重新盘点。" : "先录入五号库存，再看当前能推进哪一步。"
          }}</span>
          <button class="btn small" @click="inventory()">录入库存</button>
        </div>
        <div v-else-if="current.next" class="suggestion">
          <div>
            <b>近期可推进 · {{ current.next.label }}</b>
            <p class="caption">{{ current.next.detail }}</p>
          </div>
          <button class="btn small" @click="action = current.next.goal">记录进度 <ArrowRight :size="14" /></button>
        </div>
        <p v-if="observation && current.weekly === null" class="caption">
          本期没有完整的库存区间，无法推算每周投入。可在目标与预算中选择手动预算。
        </p>
        <template v-if="showingBeasts">
          <div class="summary">
            <span>剩余需求</span
            ><b
              >{{ amount(current.need.beasts) }} 万 + {{ current.need.eggs }} 个蛋 +
              {{ current.need.shards }} 片内丹</b
            ><span
              >神兽毕业 ·
              {{ duration(current.estimate.beastWeeks, current.done === current.stages) }}
              {{ dateOf(current.estimate.beastWeeks) }}</span
            >
          </div>
          <div v-for="b in current.beasts" :key="b.pet.id" class="animal">
            <div class="pet">
              <Portrait :asset="b.pet" />
              <h3>
                {{ b.pet.name }} <span>{{ b.pet.role.primary }}</span>
              </h3>
              <p class="caption">#{{ b.pet.sourceRecordId }} · {{ b.done }} / {{ b.stages }} 项</p>
              <div class="track">
                <i :style="{ width: b.percent + '%' }"></i>
              </div>
            </div>
            <div>
              <span v-if="!b.pending.length" class="positive goal-name"><Check :size="17" />已毕业</span>
              <div v-for="g in b.pending" :key="g.task.id" class="task">
                <b>{{ g.task.actionLabel }}</b>
                <div>
                  {{ g.detail }}<small v-if="g.spent">已支出 {{ amount(g.spent) }} 万</small>
                </div>
                <button
                  class="btn small"
                  :aria-label="'记录 ' + g.label + ' #' + b.pet.sourceRecordId"
                  @click="action = g"
                >
                  {{ g.task.actionKey === "talisman" ? "记进度" : "记完成" }}
                </button>
              </div>
            </div>
          </div>
        </template>
        <template v-else>
          <div class="summary">
            <span>还差 {{ amount(current.gap) }} 颗</span><b>约 {{ amount(current.need.gems) }} 万银币</b
            ><span
              >神兽与宝石 ·
              {{ duration(current.estimate.weeks, current.done === current.stages && !current.gap) }}
              {{ dateOf(current.estimate.weeks) }}</span
            >
          </div>
          <div v-for="g in current.items" :key="g.item.id" class="equipment">
            <Portrait :asset="g.item" />
            <div>
              <b>{{ g.item.slot }} · {{ g.item.gem.name }}</b
              ><small>{{ formatGemLevel(g.item.gem.level) }} · 已镶 {{ amount(g.current) }} 颗</small>
            </div>
            <div>
              <div class="track">
                <i :style="{ width: g.percent + '%' }"></i>
              </div>
              <small>已完成 {{ g.percent }}%</small>
            </div>
            <div>
              <b>还差 {{ amount(g.gap) }} 颗</b><small>约 {{ amount(g.cost) }} 万银币</small>
            </div>
            <button v-if="g.gap" class="btn small" :aria-label="'记录' + g.item.slot + '镶嵌'" @click="action = g">
              记镶嵌
            </button>
            <span v-else class="positive">已达标</span>
          </div>
        </template>
        <details class="history">
          <summary><History :size="17" />{{ selected }} 操作记录 · {{ history.length }} 笔</summary>
          <p v-if="!history.length" class="caption">完成或推进养成后，这里会保留每笔实际消耗。</p>
          <div v-for="h in history" :key="h.entry.id" class="between">
            <div>
              {{ h.entry.note || h.entry.taskId }}<small>{{ h.entry.effectiveDate }}</small>
            </div>
            <span>{{ h.cost }}</span>
          </div>
        </details>
      </section>
    </div>
    <Settlement v-if="action" :goal="action" @close="action = undefined" />
    <Market v-if="pane === 'market'" :market="page.market" @close="pane = ''" />
    <Budget v-if="pane === 'budget'" :page="page" @close="pane = ''" @saved="budgetSaved" />
  </div>
</template>

<style scoped>
.goals {
  font-variant-numeric: tabular-nums;
}
.goal-name,
.between,
.summary,
.history summary,
.suggestion {
  display: flex;
  align-items: center;
  gap: 9px;
}
.between,
.summary,
.suggestion {
  justify-content: space-between;
  flex-wrap: wrap;
}
.goals small,
.caption,
.summary {
  font-size: 13px;
  color: var(--muted);
  line-height: 1.6;
  margin: 4px 0 0;
}
.goals small {
  display: block;
}
.milestones,
.workspace {
  display: grid;
  gap: 18px;
  min-width: 0;
}
.milestones {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  background: var(--paper);
  border: 1px solid var(--line);
  padding: 6px;
  gap: 6px;
  border-radius: 18px;
}
.milestones.four {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.milestone {
  --cell: var(--paper);
  --fill: var(--accent);
  --rim: var(--line);
  background: var(--cell);
  border: 0;
  border-radius: 12px;
  display: grid;
  grid-template-columns: 1fr auto;
  grid-template-rows: 1fr 1fr;
  align-items: center;
  gap: 4px 12px;
  text-align: left;
  padding: 18px clamp(14px, 2vw, 28px);
  color: var(--ink);
  cursor: pointer;
}
.milestone:hover {
  --cell: var(--bg);
}
.milestone[aria-pressed="true"] {
  --cell: #104d41;
  --fill: #efcf90;
  --rim: #386d60;
  color: white;
}
.milestone .goal-name {
  font-size: 17px;
  font-weight: 650;
  align-self: end;
}
.milestone .goal-name svg {
  color: var(--fill);
}
.milestone strong {
  grid-column: 2;
  grid-row: 1/3;
  display: flex;
  align-items: baseline;
  justify-content: center;
  position: relative;
  isolation: isolate;
  line-height: 68px;
  width: 68px;
  color: var(--fill);
  font-size: 18px;
}
.milestone strong::before,
.milestone strong::after {
  position: absolute;
  inset: 0;
  content: "";
  border-radius: 50%;
  z-index: -1;
  background: conic-gradient(var(--fill) var(--value), var(--rim) 0);
}
.milestone strong::after {
  inset: 5px;
  background: var(--cell);
}
.milestone strong small {
  color: inherit;
  margin: 0;
  font-size: 12px;
}
.milestone > small {
  align-self: start;
  margin: 0;
}
.milestone[aria-pressed="true"] > small {
  color: #c8e2d7;
}
.milestone .track {
  display: none;
}
.track {
  display: block;
  background: var(--line);
  height: 5px;
  border-radius: 8px;
  overflow: hidden;
}
.track i {
  display: block;
  height: 100%;
  background: var(--accent);
  border-radius: inherit;
}
.workspace {
  align-items: start;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
}
.projections {
  position: sticky;
  top: 88px;
}
.projections > .caption {
  margin: 14px 0 0;
}
.forecast {
  display: grid;
  grid-template-columns: 1fr 1.06fr 1.37fr 1.4fr 1.1fr 16px;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  text-align: left;
  width: 100%;
  font-size: 13px;
  line-height: 1.5;
}
.forecast.header {
  margin-top: 18px;
  padding-block: 9px;
  background: var(--bg);
  color: var(--muted);
  border-radius: 8px;
  font-size: 12px;
}
.forecast.row {
  border: 0;
  background: transparent;
  color: var(--ink);
  padding-block: 14px;
  cursor: pointer;
  min-height: 71px;
}
.forecast.row + .row {
  border-top: 1px solid var(--line);
}
.forecast.row:hover {
  background: var(--bg);
}
.forecast.row[aria-pressed="true"] {
  background: var(--soft);
  box-shadow: inset 3px 0 var(--accent);
  border-radius: 8px;
  border-color: transparent;
}
.forecast.row[aria-pressed="true"] + .row {
  border-color: transparent;
}
.row strong,
.row[aria-pressed="true"] svg,
.progress b {
  color: var(--accent);
}
.row svg {
  color: #96aca5;
}
.forecast small {
  font-size: 11px;
  margin-top: 2px;
}
.forecast > * {
  min-width: 0;
  overflow-wrap: anywhere;
}
.progress .track {
  margin-top: 6px;
  width: 88%;
  background: #cfdfd8;
}
.details {
  scroll-margin-top: 88px;
}
.details select {
  width: auto;
}
.suggestion,
.summary {
  padding: 12px 14px;
  margin: 14px 0 0;
  border-radius: 10px;
  background: var(--bg);
}
.summary b {
  color: var(--ink);
}
.suggestion {
  background: var(--soft);
  color: var(--accent);
  font-size: 14px;
  line-height: 1.6;
}
.suggestion .caption {
  color: inherit;
  margin: 2px 0 0;
}
.animal,
.equipment {
  padding-block: 18px;
}
.animal + .animal,
.equipment + .equipment,
.history,
.task + .task {
  border-top: 1px solid var(--line);
}
.pet {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 6px 12px;
  --portrait: 44px;
}
.pet .portrait {
  grid-row: 1/3;
}
.pet .track {
  grid-column: 2/-1;
}
.pet h3 span {
  color: var(--gold);
  font-size: 13px;
  font-weight: 500;
  margin-left: 4px;
}
.pet p {
  margin: 0;
}
.animal > div + div {
  margin: 12px 0 0 56px;
}
.task,
.equipment {
  display: grid;
  align-items: center;
  gap: 10px;
  font-size: 14px;
}
.task {
  grid-template-columns: 1fr 2fr auto;
  padding: 8px 0;
}
.task > div {
  color: var(--muted);
  line-height: 1.5;
}
.task:last-child {
  padding-bottom: 0;
}
.task button,
.equipment button {
  color: var(--accent);
  background: var(--soft);
  border-color: transparent;
}
.task button:hover,
.equipment button:hover {
  border-color: var(--accent);
}
.equipment {
  grid-template-columns: auto 1.5fr 1fr 1.3fr auto;
  --portrait: 40px;
}
.equipment small {
  font-size: 12px;
}
.history summary {
  min-height: 48px;
  cursor: pointer;
  font-weight: 600;
  color: var(--accent);
  padding-top: 10px;
}
.history .between {
  font-size: 14px;
  border-top: 1px solid var(--line);
  padding: 12px 0;
}
@media (max-width: 1079px) {
  .workspace {
    grid-template-columns: minmax(0, 1fr);
  }
  .projections {
    position: static;
  }
  .forecast.row {
    min-height: 56px;
    padding-block: 9px;
  }
  .milestones.four {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 760px) {
  .milestones {
    gap: 4px;
    padding: 4px;
  }
  .milestone {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: center;
    padding: 12px 8px;
    gap: 6px;
  }
  .milestone .goal-name {
    font-size: 13px;
    align-self: start;
  }
  .milestone strong {
    display: block;
    font-size: 22px;
    width: auto;
    line-height: 1.25;
  }
  .milestone strong small {
    display: inline;
  }
  .milestone strong::before,
  .milestone strong::after,
  .milestone svg,
  .milestone > small,
  .forecast .materials,
  .forecast.header span:nth-child(3) {
    display: none;
  }
  .milestone .track {
    display: block;
    background: var(--rim);
  }
  .milestone .track i {
    background: var(--fill);
  }
  .forecast {
    grid-template-columns: 1fr 1fr 1.3fr 1.1fr 12px;
    gap: 6px;
    padding-inline: 6px;
    font-size: 12px;
  }
  .forecast .code {
    gap: 5px;
  }
  .forecast small {
    line-height: 1.3;
  }
  .animal > div + div {
    margin-left: 0;
  }
  .pet {
    gap: 6px 9px;
    --portrait: 38px;
  }
  .pet h3 {
    font-size: 15px;
  }
  .pet h3 span {
    display: block;
    margin: 2px 0 0;
  }
  .task {
    gap: 4px 8px;
    grid-template-columns: 1fr auto;
  }
  .task button {
    grid-area: 1/2/3/3;
  }
  .task > div {
    font-size: 13px;
  }
  .equipment {
    grid-template-columns: auto 1fr auto;
    gap: 6px 10px;
  }
  .equipment > :nth-child(3) {
    grid-area: 3/2/4/3;
  }
  .equipment > :nth-child(3) small {
    display: none;
  }
  .equipment > :nth-child(4) {
    grid-column: 2;
  }
  .equipment button,
  .equipment > span:last-child {
    grid-area: 1/3/4/4;
  }
  .equipment small {
    margin: 0;
  }
  .summary,
  .suggestion {
    padding: 12px;
    gap: 6px;
  }
  .summary {
    display: grid;
  }
  .details .goal-name {
    font-size: 16px;
  }
  .details .btn.small,
  .projections .btn.small {
    min-height: 44px;
  }
}
@media (max-height: 670px) {
  .projections {
    position: static;
  }
}
</style>
