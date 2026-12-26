<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { accountIds, type AccountId } from "../../domain/types";
import { formatGemLevel } from "../../domain/gems";
import { useBook } from "../context";
import { beastStages } from "../assets/archive";
import { latest, shiftDay } from "../ledger/engine";
import { fmt } from "../ledger/display";
import { plan, amount } from "./engine";
import type { Goal } from "./transactions";
import Budget from "./Budget.vue";
import Market from "./Market.vue";
import Settlement from "./Settlement.vue";

const { book, today, focus, inventory, go, toast } = useBook();
const selected = ref<AccountId>("FC");
const tab = ref("beast");
const pane = ref<"market" | "budget" | "">("");
const action = ref<Goal>();
const workspace = ref<HTMLElement>();
const petIndex = ref(0);
const slotIndex = ref(0);
const showingBeasts = computed(() => tab.value === "beast");
const page = computed(() => plan(book.value, today.value, showingBeasts.value ? undefined : tab.value));
const current = computed(() => page.value.accounts.find((a) => a.accountId === selected.value)!);
const beast = computed(() => current.value.beasts[petIndex.value]);
const gem = computed(() => current.value.items[slotIndex.value]);
const completed = computed(() => {
  if (!beast.value) return [];
  return beastStages(beast.value.pet)
    .filter((step) => step.done)
    .map((step) => step.label);
});
const budgetSource = computed(() =>
  book.value.forecast === "manual" ? "手动周预算" : "近 " + book.value.forecast + " 天所得",
);
const timeLeft = computed(() =>
  showingBeasts.value ? current.value.estimate.beastWeeks : current.value.estimate.weeks,
);
const finished = computed(
  () => current.value.done === current.value.stages && (showingBeasts.value || !current.value.gap),
);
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
    if (!key) return;
    const upgrade = key.startsWith("upgrade|");
    selectAsset(upgrade ? key.slice("upgrade|".length) : key, upgrade);
    focus.value = "";
  },
  { immediate: true },
);
function selectAsset(id: string, upgrade = false) {
  const owner = page.value.accounts.find(
    (a) => a.beasts.some((b) => b.pet.id === id) || a.items.some((g) => g.item.id === id),
  );
  if (!owner) return;
  const pet = owner.beasts.findIndex((b) => b.pet.id === id);
  if (pet >= 0 && upgrade) return;
  if (selected.value !== owner.accountId) inspect(owner.accountId);
  if (pet >= 0) {
    petIndex.value = pet;
    tab.value = "beast";
    return;
  }
  slotIndex.value = owner.items.findIndex((g) => g.item.id === id);
  tab.value = page.value.target;
  if (!upgrade) return;

  const row = gem.value;
  if (row.gap) action.value = row;
  else if (row.step) {
    action.value = plan(book.value, today.value, row.step)
      .accounts.find((a) => a.accountId === owner.accountId)
      ?.items.find((g) => g.item.id === id);
  } else toast("这件装备已达最高段位。");
}
function inspect(id: AccountId) {
  selected.value = id;
  petIndex.value = 0;
  slotIndex.value = 0;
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
        <p>
          神兽优先 · 宝石目标 {{ formatGemLevel(book.settings.gemPlan.targetLevel) }} · 周预算按{{
            budgetSource
          }}测算
        </p>
      </div>
      <div class="actions">
        <button class="btn" @click="pane = 'market'">宝石行情</button>
        <button class="btn primary" @click="pane = 'budget'">目标与预算</button>
      </div>
    </header>
    <section class="sheet" ref="workspace" aria-label="账号养成明细">
      <div class="filters">
        <div class="selectors" role="group" aria-label="查看账号">
          <button v-for="id in accountIds" :key="id" :aria-pressed="selected === id" @click="inspect(id)">
            {{ id }}
          </button>
        </div>
        <div class="selectors" role="group" aria-label="选择养成目标">
          <button v-for="goal in cards" :key="goal.id" :aria-pressed="tab === goal.id" @click="tab = goal.id">
            {{ goal.name }}
          </button>
        </div>
      </div>
      <div class="line overview">
        <b
          >{{ selected }} ·
          {{
            showingBeasts
              ? "神兽毕业"
              : formatGemLevel(page.target) +
                (page.target === book.settings.gemPlan.targetLevel ? "目标" : "试算")
          }}</b
        >
        <span>完成 {{ progress(current) }}%</span>
        <span v-if="showingBeasts"
          >剩余需求　{{ amount(current.need.beasts) }} 万银子 · {{ current.need.eggs }} 个蛋 ·
          {{ current.need.shards }} 片内丹</span
        >
        <span v-else>还需 {{ amount(current.gap) }} 颗，约 {{ amount(current.need.gems) }} 万银币</span>
        <span v-if="current.balance" class="forecast"
          >预计达标　{{ duration(timeLeft, finished) }} {{ dateOf(timeLeft) }}</span
        >
      </div>
      <template v-if="showingBeasts && beast">
        <div class="scroll">
          <table class="items" aria-label="神兽毕业明细">
            <thead>
              <tr>
                <th>神兽</th>
                <th class="wide">定位</th>
                <th>进度</th>
                <th class="wide">待办事项</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(b, i) in current.beasts"
                :key="b.pet.id"
                :class="{ chosen: i === petIndex }"
                @click="petIndex = i"
              >
                <td>
                  <button
                    class="identity"
                    :aria-pressed="i === petIndex"
                    :aria-label="b.pet.name + ' ' + b.pet.role.primary + ' #' + b.pet.sourceRecordId"
                    @click="petIndex = i"
                  >
                    {{ b.pet.name }} <small>#{{ b.pet.sourceRecordId }}</small></button
                  ><small class="compact">{{ b.pet.role.primary }}</small>
                </td>
                <td class="wide">{{ b.pet.role.primary }}</td>
                <td>
                  {{ b.done }} / {{ b.stages }} 项 <small class="wide">{{ b.percent }}%</small>
                </td>
                <td class="wide">{{ b.pending.map((g) => g.task.actionLabel).join("、") || "已毕业" }}</td>
                <td>
                  <button
                    class="link"
                    :aria-label="'查看 ' + b.pet.name + ' #' + b.pet.sourceRecordId + ' 档案'"
                    @click.stop="go('assets', b.pet.id)"
                  >
                    档案
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="line">
          <b
            >{{ beast.pet.name }} #{{ beast.pet.sourceRecordId }} ·
            {{ beast.pending.length ? "待办 " + beast.pending.length + " 项" : "已完成全部养成" }}</b
          >
          <span class="muted" v-if="completed.length">已完成　{{ completed.join("、") }}</span>
        </div>
        <div v-if="beast.pending.length" class="scroll">
          <table aria-label="待办明细">
            <thead>
              <tr>
                <th>事项</th>
                <th>需求与估价</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="g in beast.pending" :key="g.task.id">
                <td>{{ g.task.actionLabel }}</td>
                <td>
                  {{ g.detail }} <small v-if="g.spent">已支出 {{ amount(g.spent) }} 万</small>
                </td>
                <td>
                  <button
                    class="link"
                    :aria-label="'记录 ' + g.label + ' #' + beast.pet.sourceRecordId"
                    @click="action = g"
                  >
                    {{ g.task.actionKey === "talisman" ? "记进度" : "记完成" }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <template v-else-if="gem">
        <div class="scroll">
          <table class="items" aria-label="宝石镶嵌明细">
            <thead>
              <tr>
                <th>部位</th>
                <th class="wide">装备</th>
                <th>宝石</th>
                <th class="wide">段位</th>
                <th class="wide num">已镶嵌</th>
                <th class="num">还需</th>
                <th class="wide num">估价（万银币）</th>
                <th class="wide num">完成率</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(g, i) in current.items"
                :key="g.item.id"
                :class="{ chosen: i === slotIndex }"
                @click="slotIndex = i"
              >
                <td>
                  <button
                    class="identity"
                    :aria-pressed="i === slotIndex"
                    :aria-label="g.item.slot + ' ' + g.item.name"
                    @click="slotIndex = i"
                  >
                    {{ g.item.slot }}
                  </button>
                </td>
                <td class="wide">{{ g.item.name }}</td>
                <td>
                  {{ g.item.gem.name }}<small class="compact">{{ formatGemLevel(g.item.gem.level) }}</small>
                </td>
                <td class="wide">{{ formatGemLevel(g.item.gem.level) }}</td>
                <td class="wide num">{{ amount(g.current) }}</td>
                <td class="num">{{ amount(g.gap) }}</td>
                <td class="wide num">{{ amount(g.cost) }}</td>
                <td class="wide num">{{ g.percent }}%</td>
                <td>
                  <button
                    class="link"
                    :aria-label="'记录' + g.item.slot + '镶嵌'"
                    @click.stop="selectAsset(g.item.id, true)"
                  >
                    {{ g.gap ? "记镶嵌" : "已达标" }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="line">
          <b>{{ gem.item.slot }} · {{ gem.item.name }}</b
          ><span>{{ gem.item.gem.name }}　{{ amount(gem.price) }} 银币 / 颗</span>
          <span v-if="gem.item.gem.progress"
            >本段 {{ gem.item.gem.progress.current ?? "—" }} /
            {{ gem.item.gem.progress.required ?? "—" }}</span
          >
          <span v-if="gem.gap && gem.step"
            >升至 {{ formatGemLevel(gem.step) }} 还差 {{ amount(gem.stepGap) }} 颗</span
          >
          <span class="compact"
            >已镶嵌 {{ amount(gem.current) }} 颗 · 完成 {{ gem.percent }}% · 剩余估价
            {{ amount(gem.cost) }} 万银币</span
          >
          <button class="link" @click="go('assets', gem.item.id)">查看档案</button>
        </div>
      </template>
      <div class="line stock">
        <b>{{ selected }} 库存</b>
        <span v-if="current.balance"
          >可用 {{ amount(current.balance.silverWan) }} 万银子 · 专用蛋 {{ current.balance.dedicatedEggs }} ·
          普通蛋 {{ current.balance.regularEggs }} · 内丹碎片
          {{ current.balance.innerShardCount ?? "待补" }}</span
        >
        <span v-else class="muted">录入五号库存后，可查看资源缺口和预计达标时间。</span>
        <span v-if="current.balance && current.estimate.unknown" class="negative"
          >出现负余额，请核对流水或重新盘点。</span
        >
        <button class="btn small" @click="inventory()">
          {{ !current.balance || current.estimate.unknown ? "录入库存" : "更新库存" }}
        </button>
      </div>
      <div v-if="current.next" class="line stock">
        <b>近期可推进</b><span>{{ current.next.label }} · {{ current.next.detail }}</span>
        <button class="link" @click="action = current.next.goal">记录进度</button>
      </div>
    </section>
    <details class="sheet" open>
      <summary>五号对比</summary>
      <div class="scroll">
        <table class="compare">
          <thead>
            <tr>
              <th>账号</th>
              <th>当前进度</th>
              <th>{{ observation ? "缺蛋 / 碎片" : "需蛋 / 碎片" }}</th>
              <th>宝石缺口（颗）</th>
              <th>{{ observation ? "银子缺口（万）" : "宝石估价（万银币）" }}</th>
              <template v-if="observation"
                ><th>周预算（万）</th>
                <th>全部达标</th></template
              >
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="a in page.accounts"
              :key="a.accountId"
              :class="{ chosen: a.accountId === selected }"
              @click="
                inspect(a.accountId);
                workspace?.scrollIntoView({ block: 'start' });
              "
            >
              <td>
                <button
                  class="link"
                  :aria-label="'查看 ' + a.accountId + ' 计划'"
                  :aria-pressed="a.accountId === selected"
                >
                  {{ a.accountId }}
                </button>
              </td>
              <td>{{ progress(a) }}%</td>
              <td>
                {{ observation ? (a.estimate.eggs ?? "—") : a.need.eggs }} /
                {{ observation ? (!a.need.shards ? 0 : (a.estimate.shards ?? "—")) : a.need.shards }}
              </td>
              <td>{{ amount(a.gap) }}</td>
              <td>
                {{
                  observation
                    ? a.estimate.gap === null
                      ? "待核对"
                      : amount(a.estimate.gap)
                    : amount(a.need.gems)
                }}
              </td>
              <template v-if="observation"
                ><td>{{ a.weekly === null ? "—" : amount(a.weekly) }}</td>
                <td>{{ duration(a.estimate.weeks, a.done === a.stages && !a.gap) }}</td></template
              >
            </tr>
          </tbody>
        </table>
      </div>
      <div class="line totals">
        <span v-for="goal in cards" :key="goal.id"
          ><b>{{ goal.name }}</b> {{ goal.percent }}% · {{ goal.detail }}</span
        >
      </div>
      <p class="note" v-if="observation">
        {{
          observation.effectiveDate
        }}
        盘点，含后续流水。银子缺口按今天买齐缺蛋计算，预计周数已扣除自然获得的蛋。打书和洗护符按估价计算。
      </p>
    </details>
    <details class="sheet">
      <summary>{{ selected }} 操作记录 · {{ history.length }} 笔</summary>
      <p v-if="!history.length" class="note">完成或推进养成后，这里会保留每笔实际消耗。</p>
      <div class="scroll" v-else>
        <table>
          <thead>
            <tr>
              <th>日期</th>
              <th>事项</th>
              <th>实际消耗</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="h in history" :key="h.entry.id">
              <td>{{ h.entry.effectiveDate }}</td>
              <td>{{ h.entry.note || h.entry.taskId }}</td>
              <td>{{ h.cost }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
    <Settlement v-if="action" :goal="action" @close="action = undefined" />
    <Market v-if="pane === 'market'" :market="page.market" @close="pane = ''" />
    <Budget v-if="pane === 'budget'" :page="page" @close="pane = ''" @saved="budgetSaved" />
  </div>
</template>
<style scoped>
.goals {
  container: goals / inline-size;
  min-width: 0;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.sheet {
  min-width: 0;
  background: var(--paper);
  border: 1px solid var(--border);
  border-radius: 4px;
  overflow: clip;
  scroll-margin-top: 80px;
}
.filters,
.line,
.selectors {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
}
.filters,
.line,
summary {
  padding: 12px 16px;
  gap: 8px 20px;
}
.filters {
  justify-content: space-between;
}
.selectors {
  gap: 4px;
}
.selectors button {
  padding: 7px 12px;
  font-size: 14px;
  border: 1px solid var(--line);
  border-radius: 4px;
  color: var(--muted);
  background: var(--paper);
}
.selectors button[aria-pressed="true"] {
  background: var(--soft);
  color: var(--accent);
  border-color: var(--accent);
  font-weight: 600;
}
.selectors button:hover {
  border-color: var(--accent);
}
.overview,
.stock {
  border-top: 1px solid var(--line);
}
.line button,
.forecast {
  margin-left: auto;
}
.line span,
small,
.note {
  color: var(--muted);
}
.line .negative {
  color: var(--red);
}
.scroll {
  overflow-x: auto;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}
th,
td {
  padding: 8px 16px;
  text-align: left;
  border-block: 1px solid var(--line);
  line-height: 1.55;
  color: var(--ink);
}
th {
  background: var(--wash);
  color: var(--muted);
  font-weight: 500;
  white-space: nowrap;
  font-size: 13px;
}
td:last-child,
th:last-child,
.compare :is(th, td):not(:first-child),
.num {
  text-align: right;
}
td:last-child,
.compare td {
  white-space: nowrap;
}
.items tbody tr,
.compare tbody tr,
summary {
  cursor: pointer;
}
tbody tr:hover td {
  background: var(--wash);
}
tbody tr.chosen td {
  background: var(--soft);
}
button.link,
button.identity {
  background: transparent;
  font: inherit;
  color: inherit;
  padding: 2px 0;
  white-space: nowrap;
}
button.link,
.chosen .identity {
  color: var(--accent);
  font-weight: 500;
}
button.link:hover,
button.identity:hover {
  text-decoration: underline;
}
small,
.note,
.totals {
  font-size: 13px;
}
.note {
  padding: 0 16px 12px;
  margin: 0;
  line-height: 1.6;
}
summary {
  font-weight: 600;
  color: var(--ink);
}
summary::marker {
  color: var(--muted);
}
.compact {
  display: none;
}
@container goals (max-width:930px) {
  td,
  th {
    padding-inline: 9px;
  }
}
@container goals (max-width:750px) {
  .wide {
    display: none;
  }
  .compact {
    display: block;
  }
  .selectors {
    flex: 1 0 100%;
  }
  .selectors button {
    flex: 1;
    padding-inline: 4px;
    font-size: 13px;
    white-space: nowrap;
  }
  .line,
  .filters,
  summary {
    padding: 10px;
    gap: 6px 12px;
  }
  .line,
  .items,
  th,
  td {
    font-size: 13px;
  }
  .line .forecast {
    margin-left: 0;
  }
  .compare td:first-child,
  .compare th:first-child {
    position: sticky;
    left: 0;
    background-color: var(--paper);
  }
  .compare tr.chosen td:first-child {
    background-color: var(--soft);
  }
  .compare th:first-child {
    background-color: var(--wash);
  }
}
</style>
