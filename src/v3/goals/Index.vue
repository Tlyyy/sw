<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  ArrowRight,
  Users,
  Check,
  ChevronDown,
  ArrowUpRight,
  Gem,
  History,
  ScanLine,
  SlidersHorizontal,
  Crown,
} from "lucide-vue-next";
import { accountIds, type AccountId } from "../../domain/types";
import { formatGemLevel } from "../../domain/gems";
import { useBook } from "../context";
import PetSkills from "../assets/PetSkills.vue";
import { beastStages } from "../assets/archive";
import GemIcon from "./GemIcon.vue";
import Portrait from "../assets/Portrait.vue";
import Account from "../Account.vue";
import { latest, shiftDay } from "../ledger/engine";
import { fmt } from "../ledger/display";
import { plan, amount } from "./engine";
import type { Goal } from "./transactions";
import Budget from "./Budget.vue";
import Market from "./Market.vue";
import Settlement from "./Settlement.vue";

const { book, today, focus, inventory, go } = useBook();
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
const stepPercent = computed(() => {
  const step = gem.value?.item.gem.progress;
  return step?.required ? Math.min(100, ((step.current ?? 0) * 100) / step.required) : 0;
});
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
function statPercent(value: string) {
  const [current, max] = value.split("/").map(Number);
  return max > 0 && Number.isFinite(current) ? Math.max(0, Math.min(100, (current * 100) / max)) : 0;
}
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
    const owner = page.value.accounts.find(
      (a) => a.beasts.some((b) => b.pet.id === key) || a.items.some((g) => g.item.id === key),
    );
    if (owner) {
      inspect(owner.accountId);
      const pet = owner.beasts.findIndex((b) => b.pet.id === key);
      if (pet >= 0) {
        petIndex.value = pet;
        tab.value = "beast";
      } else {
        slotIndex.value = owner.items.findIndex((g) => g.item.id === key);
        tab.value = page.value.target;
      }
    }
    focus.value = "";
  },
  { immediate: true },
);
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
        <p>神兽优先 · 宝石目标 {{ formatGemLevel(book.settings.gemPlan.targetLevel) }}</p>
      </div>
      <div class="actions">
        <button class="btn" @click="pane = 'market'"><ScanLine :size="17" />宝石行情</button>
        <button class="btn primary" @click="pane = 'budget'"><SlidersHorizontal :size="17" />目标与预算</button>
      </div>
    </header>
    <section ref="workspace" class="workshop" aria-label="账号养成明细">
      <div class="switches">
        <div class="account-tabs" role="group" aria-label="查看账号">
          <button v-for="id in accountIds" :key="id" :aria-pressed="selected === id" @click="inspect(id)">
            {{ id }}
          </button>
        </div>
        <div class="routes" role="group" aria-label="选择养成目标" :class="{ four: cards.length === 4 }">
          <button v-for="goal in cards" :key="goal.id" :aria-pressed="tab === goal.id" @click="tab = goal.id">
            <Crown v-if="goal.id === 'beast'" :size="17" /><Gem v-else :size="17" />{{ goal.name }}
          </button>
        </div>
      </div>
      <div class="chamber" :class="{ smithy: !showingBeasts }">
        <div class="picker well">
          <h2>{{ showingBeasts ? "选择神兽" : "选择装备" }}</h2>
          <div class="slots" role="group" :aria-label="showingBeasts ? '选择神兽' : '选择装备'">
            <template v-if="showingBeasts">
              <button
                v-for="(b, i) in current.beasts"
                :key="b.pet.id"
                :aria-pressed="i === petIndex"
                :aria-label="b.pet.name + ' ' + b.pet.role.primary + ' #' + b.pet.sourceRecordId"
                @click="petIndex = i"
              >
                <Portrait :asset="b.pet" />
                <span
                  ><b>{{ b.pet.name }}</b
                  ><small
                    >{{ b.pet.role.primary }} <span>· #{{ b.pet.sourceRecordId }}</span></small
                  >
                  <small class="earned">{{
                    b.pending.length ? b.done + " / " + b.stages + " 项" : "已毕业"
                  }}</small>
                </span>
              </button>
            </template>
            <template v-else>
              <button
                v-for="(g, i) in current.items"
                :key="g.item.id"
                :aria-pressed="i === slotIndex"
                :aria-label="g.item.slot + ' ' + g.item.name"
                @click="slotIndex = i"
              >
                <Portrait :asset="g.item" />
                <span
                  ><b>{{ g.item.name }}</b
                  ><small>{{ g.item.slot }}</small>
                  <small class="earned"
                    ><GemIcon :name="g.item.gem.name" />{{ formatGemLevel(g.item.gem.level) }}</small
                  >
                </span>
              </button>
            </template>
          </div>
          <div class="picker-progress">
            <span>{{ selected }} · {{ showingBeasts ? "神兽毕业" : formatGemLevel(page.target) + " 宝石" }}</span>
            <div class="bar">
              <i :style="{ width: progress(current) + '%' }"></i><b>{{ progress(current) }}%</b>
            </div>
          </div>
        </div>

        <template v-if="showingBeasts && beast">
          <div class="character">
            <div class="hero">
              <Portrait :asset="beast.pet" />
              <div class="name">
                <h2>{{ beast.pet.name }}</h2>
                <span>{{ beast.pet.role.primary }} · #{{ beast.pet.sourceRecordId }}</span>
                <p v-if="beast.pet.level">
                  {{ beast.pet.level }} 级 <span v-if="beast.pet.talent">· 天资 {{ beast.pet.talent }}</span>
                </p>
                <button class="btn small" @click="go('assets', beast.pet.id)">
                  查看档案 <ArrowUpRight :size="14" />
                </button>
              </div>
            </div>
            <div class="aptitudes">
              <div v-for="[key, value] in beast.pet.aptitudes" :key="key" class="stat">
                <span>{{ key }}</span>
                <div class="bar">
                  <i :style="{ width: statPercent(value) + '%' }"></i><b>{{ value }}</b>
                </div>
              </div>
            </div>
            <dl class="basic">
              <div v-for="[key, value] in beast.pet.panel" :key="key">
                <dt>{{ key }}</dt>
                <dd>{{ value }}</dd>
              </div>
            </dl>
            <PetSkills class="skills" :pet="beast.pet" />
          </div>
          <div class="forge well">
            <h2>神兽养成</h2>
            <div class="stat">
              <span>毕业进度</span>
              <div class="bar">
                <i :style="{ width: beast.percent + '%' }"></i><b>{{ beast.done }} / {{ beast.stages }} 项</b>
              </div>
            </div>
            <div class="tasks">
              <div v-for="g in beast.pending" :key="g.task.id" class="task">
                <div>
                  <b>{{ g.task.actionLabel }}</b>
                  <p>{{ g.detail }}</p>
                  <small v-if="g.spent">已支出 {{ amount(g.spent) }} 万</small>
                </div>
                <button
                  class="btn primary"
                  :aria-label="'记录 ' + g.label + ' #' + beast.pet.sourceRecordId"
                  @click="action = g"
                >
                  {{ g.task.actionKey === "talisman" ? "记进度" : "记完成" }}
                </button>
              </div>
            </div>
            <p v-if="!beast.pending.length" class="graduated"><Check :size="20" />已完成全部养成</p>
            <div v-if="completed.length" class="completed">
              <span v-for="label in completed" :key="label"><Check :size="14" />{{ label }}</span>
            </div>
            <div class="needs">
              <h3>{{ selected }} 神兽剩余需求</h3>
              <p>
                <b>{{ amount(current.need.beasts) }}</b> 万银子 · <b>{{ current.need.eggs }}</b> 个蛋 ·
                <b>{{ current.need.shards }}</b> 片内丹
              </p>
              <p v-if="current.balance">预计毕业　{{ duration(timeLeft, finished) }} {{ dateOf(timeLeft) }}</p>
            </div>
          </div>
        </template>

        <template v-else-if="gem">
          <div class="character">
            <div class="hero">
              <Portrait :asset="gem.item" />
              <div class="name">
                <h2>{{ gem.item.name }}</h2>
                <span>{{ gem.item.slot }} · {{ gem.item.type }}</span>
                <p v-if="gem.item.durability">耐久 {{ gem.item.durability }}</p>
                <button class="btn small" @click="go('assets', gem.item.id)">
                  查看档案 <ArrowUpRight :size="14" />
                </button>
              </div>
            </div>
            <div class="gear-text">
              <h3>装备属性</h3>
              <p>{{ gem.item.attributes.join("、") || "—" }}</p>
              <p v-if="gem.item.effects.length" class="effect">{{ gem.item.effects.join("、") }}</p>
              <h3>宝石属性</h3>
              <p>
                {{ gem.item.gem.name }} · {{ formatGemLevel(gem.item.gem.level) }} ·
                {{ gem.item.gem.effect || "待核对" }}
              </p>
            </div>
            <div class="next-stage" v-if="gem.item.gem.progress">
              <h3>镶嵌进度</h3>
              <div class="bar">
                <i :style="{ width: stepPercent + '%' }"></i>
                <b>{{ gem.item.gem.progress.current ?? "—" }} / {{ gem.item.gem.progress.required ?? "—" }}</b>
              </div>
              <p v-if="gem.gap && gem.step">
                升至 {{ formatGemLevel(gem.step) }} 还差 {{ amount(gem.stepGap) }} 颗
              </p>
            </div>
          </div>
          <div class="forge well">
            <h2>宝石镶嵌</h2>
            <div class="stone">
              <GemIcon :name="gem.item.gem.name" />
              <div>
                <h3>{{ gem.item.gem.name }}</h3>
                <span>{{ amount(gem.price) }} 银币 / 颗</span>
              </div>
            </div>
            <div class="stat">
              <span
                >{{ formatGemLevel(page.target)
                }}{{ page.target === book.settings.gemPlan.targetLevel ? "目标" : "试算" }}</span
              >
              <div class="bar">
                <i :style="{ width: gem.percent + '%' }"></i><b>{{ gem.percent }}%</b>
              </div>
            </div>
            <dl class="prices">
              <div>
                <dt>已镶嵌</dt>
                <dd>{{ amount(gem.current) }} 颗</dd>
              </div>
              <div>
                <dt>还需</dt>
                <dd>{{ amount(gem.gap) }} 颗</dd>
              </div>
              <div>
                <dt>估价</dt>
                <dd>{{ amount(gem.cost) }} 万银币</dd>
              </div>
            </dl>
            <button
              v-if="gem.gap"
              class="btn primary socket"
              :aria-label="'记录' + gem.item.slot + '镶嵌'"
              @click="action = gem"
            >
              记镶嵌
            </button>
            <p v-else class="graduated"><Check :size="20" />已达标</p>
            <div class="needs">
              <h3>{{ selected }} 宝石剩余需求</h3>
              <p>
                还差 <b>{{ amount(current.gap) }}</b> 颗，约 <b>{{ amount(current.need.gems) }}</b> 万银币
              </p>
              <p v-if="current.balance">预计全部达标　{{ duration(timeLeft, finished) }} {{ dateOf(timeLeft) }}</p>
            </div>
          </div>
        </template>
      </div>
      <div class="stock">
        <b>{{ selected }} 库存</b>
        <span v-if="current.balance"
          >可用 {{ amount(current.balance.silverWan) }} 万银子 · 专用蛋 {{ current.balance.dedicatedEggs }} ·
          普通蛋 {{ current.balance.regularEggs }} · 内丹碎片 {{ current.balance.innerShardCount ?? "待补" }}</span
        >
        <span v-else>录入五号库存后，可查看资源缺口和预计达标时间。</span>
        <span v-if="current.balance && current.estimate.unknown" class="negative"
          >出现负余额，请核对流水或重新盘点。</span
        >
        <button class="btn small" @click="inventory()">
          {{ !current.balance || current.estimate.unknown ? "录入库存" : "更新库存" }}
        </button>
      </div>
      <div v-if="current.next" class="recommend">
        <b>近期可推进</b>
        <span>{{ current.next.label }} · {{ current.next.detail }}</span>
        <button class="btn small" @click="action = current.next.goal">记录进度 <ArrowRight :size="14" /></button>
      </div>
    </section>
    <details class="log">
      <summary><Users :size="17" /> 五号对比 <ChevronDown :size="16" /></summary>
      <div class="totals">
        <span v-for="goal in cards" :key="goal.id"
          ><b>{{ goal.name }}</b> {{ goal.percent }}% · {{ goal.detail }}</span
        >
      </div>
      <div class="compare">
        <button
          v-for="a in page.accounts"
          :key="a.accountId"
          :aria-pressed="a.accountId === selected"
          @click="
            inspect(a.accountId);
            workspace?.scrollIntoView({ block: 'start' });
          "
        >
          <Account :id="a.accountId" />
          <span class="bar"
            ><i :style="{ width: progress(a) + '%' }"></i><b>{{ progress(a) }}%</b></span
          >
          <span
            >{{ observation ? "缺蛋 / 碎片" : "需蛋 / 碎片" }}　{{
              observation ? (a.estimate.eggs ?? "—") : a.need.eggs
            }}
            / {{ observation ? (!a.need.shards ? 0 : (a.estimate.shards ?? "—")) : a.need.shards }}</span
          >
          <span>宝石缺 {{ amount(a.gap) }} 颗</span>
          <span v-if="observation"
            >银子缺口 {{ a.estimate.gap === null ? "待核对" : amount(a.estimate.gap) + " 万" }}</span
          >
          <span v-else>估价 {{ amount(a.need.gems) }} 万银币</span>
          <span v-if="observation">周预算 {{ a.weekly === null ? "—" : amount(a.weekly) + " 万" }}</span>
          <span v-if="observation">全部达标 {{ duration(a.estimate.weeks, a.done === a.stages && !a.gap) }}</span>
        </button>
      </div>
      <p class="note">
        先完成神兽，再升至 {{ formatGemLevel(page.target) }}。周预算按{{
          budgetSource
        }}测算，资料不足时可改为手动预算。
      </p>
      <p class="note" v-if="observation">
        {{ observation.effectiveDate }}
        盘点，含后续流水。银子缺口按今天买齐缺蛋计算，预计周数已扣除自然获得的蛋。打书和洗护符按估价计算。
      </p>
    </details>
    <details class="log">
      <summary>
        <History :size="17" />{{ selected }} 操作记录 · {{ history.length }} 笔<ChevronDown :size="16" />
      </summary>
      <p v-if="!history.length" class="note">完成或推进养成后，这里会保留每笔实际消耗。</p>
      <div v-for="h in history" :key="h.entry.id" class="record">
        <div>
          {{ h.entry.note || h.entry.taskId }} <small>{{ h.entry.effectiveDate }}</small>
        </div>
        <span>{{ h.cost }}</span>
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
  font-variant-numeric: tabular-nums;
}
.workshop {
  --space: clamp(9px, 1.2cqi, 16px);
  display: grid;
  gap: var(--space);
  min-width: 0;
  padding: var(--space);
  border: 1px solid var(--border);
  box-shadow:
    inset 0 0 0 2px var(--wash),
    var(--rim);
  border-radius: var(--radius);
  background: var(--bg);
}
.switches,
.routes,
.account-tabs,
.routes button,
.hero,
.slots button,
.stat,
.task,
.stock,
.recommend,
.graduated,
.completed,
.completed span,
.stone,
.prices > div,
.totals,
.log summary,
.record,
.picker-progress {
  display: flex;
  align-items: center;
  gap: 10px;
}
.switches,
.prices > div,
.task,
.record {
  justify-content: space-between;
}
.switches {
  flex-wrap: wrap;
  gap: 8px;
}
.routes,
.account-tabs {
  gap: 4px;
  background: var(--track);
  border-radius: 9px;
  padding: 4px;
  box-shadow: var(--inset);
}
.switches button {
  background: var(--frost);
  box-shadow:
    inset 0 1px var(--wash),
    0 2px var(--border);
  min-height: 38px;
  color: var(--blue);
  border-radius: 6px;
  text-shadow: 0 1px var(--wash);
  padding: 5px clamp(10px, 1.6cqi, 24px);
  font-size: 15px;
  font-weight: 650;
  justify-content: center;
}
.switches button[aria-pressed="true"] {
  background: var(--selected);
  color: var(--ink);
  text-shadow: 0 1px var(--soft);
  box-shadow:
    inset 0 0 0 2px var(--select-line),
    0 2px var(--border);
}
.switches button:hover,
.slots button:hover {
  filter: brightness(1.06);
}
.chamber {
  display: grid;
  gap: var(--space);
  grid-template-columns: minmax(175px, 0.67fr) minmax(0, 1.65fr) minmax(268px, 1fr);
}
.chamber > * {
  min-width: 0;
}
.well {
  display: flex;
  flex-direction: column;
  background: var(--paper);
  border-radius: var(--radius);
  border: 1px solid var(--border);
  box-shadow: var(--inset);
}
.well h2,
.character h3 {
  display: flex;
  align-items: center;
  gap: 10px;
  justify-content: center;
  color: var(--blue);
  font-size: 18px;
  letter-spacing: 0.08em;
  text-shadow: 0 1px var(--wash);
}
.well h2 {
  min-height: 41px;
}
.well h2:before,
.well h2:after,
.character h3:before,
.character h3:after {
  content: "";
  height: 2px;
  width: 16%;
  border-block: 1px solid var(--line);
  border-block-end-color: var(--wash);
}
.picker {
  padding: 0 6px 8px;
}
.slots {
  display: grid;
  gap: 6px;
}
.slots button {
  --portrait: clamp(48px, 5cqi, 62px);
  width: 100%;
  background: var(--frost);
  border-radius: 7px;
  text-align: left;
  border: 2px solid var(--line);
  box-shadow:
    inset 0 0 0 1px var(--wash),
    0 1px var(--wash);
  padding: 8px;
}
.slots button[aria-pressed="true"] {
  background: var(--selected);
  border-color: var(--select-line);
  box-shadow:
    0 0 0 1px var(--select-line),
    inset 0 1px var(--soft),
    0 2px 4px color-mix(in srgb, var(--blue) 45%, transparent);
}
.slots small,
.name p,
.name > span,
.next-stage p,
.stone span {
  display: block;
  font-size: 13px;
  color: var(--muted);
}
.slots small.earned {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--blue);
  --gem-size: 17px;
}
.picker-progress {
  display: grid;
  gap: 6px;
  padding: 16px 7px 4px;
  margin-top: auto;
  font-size: 13px;
}
.portrait {
  outline: 2px solid var(--wash);
  box-shadow: 0 2px 4px color-mix(in srgb, var(--blue) 38%, transparent);
}
.character {
  display: grid;
  align-content: center;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  gap: 20px 14px;
  padding: 18px 14px;
  background: var(--pet);
  border-radius: var(--radius);
  border: 1px solid var(--border);
  box-shadow: var(--inset);
}
.hero {
  --portrait: clamp(84px, 9.25cqi, 110px);
  gap: 12px;
}
.name {
  display: grid;
  gap: 5px;
}
.name h2 {
  font-size: 21px;
  text-shadow: 0 1px var(--wash);
}
.name p,
.name span {
  color: var(--ink);
}
.name .btn {
  justify-self: start;
  margin-top: 5px;
}
.aptitudes,
.basic {
  display: grid;
  align-content: center;
  gap: 7px;
}
.stat {
  font-size: 14px;
  line-height: 1.4;
}
.stat > span {
  color: var(--label);
  flex: none;
  min-width: 4em;
  text-align: justify;
  text-align-last: justify;
}
.bar {
  position: relative;
  display: block;
  height: 19px;
  overflow: hidden;
  isolation: isolate;
  border: 1px solid var(--border);
  border-radius: 6px;
  box-shadow: var(--inset);
  background: var(--track);
  text-align: center;
}
.bar i {
  display: block;
  height: 100%;
  background: var(--fill);
  border-right: 1px solid color-mix(in srgb, var(--positive) 55%, transparent);
  box-shadow: inset 0 1px color-mix(in srgb, white 45%, transparent);
}
.bar i[style*="width: 0%"] {
  border: 0;
}
.bar b {
  position: absolute;
  inset: 0;
  font:
    600 13px/17px system-ui,
    sans-serif;
  color: white;
  text-shadow:
    0 1px 2px var(--blue),
    0 0 2px var(--ink);
}
.stat .bar {
  flex: 1;
}
.basic {
  gap: 4px 16px;
  font-size: 14px;
  padding: 0 10px;
}
.basic div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 3px;
  border-bottom: 1px solid var(--line);
}
.basic dt {
  color: var(--label);
}
.basic dd {
  font-weight: 600;
}
.forge {
  padding: 0 14px 12px;
  gap: 10px;
}
.forge .stat {
  padding-bottom: 6px;
}
.tasks {
  display: grid;
  gap: 6px;
}
.task {
  padding: 6px 0;
}
.task + .task {
  border-top: 1px solid var(--line);
}
.task .btn {
  min-height: 36px;
  padding: 5px 15px;
}
.task p,
.task small,
.needs p,
.record small,
.note {
  font-size: 13px;
  color: var(--muted);
}
.task p {
  color: var(--ink);
}
.task small {
  color: var(--red);
}
.completed {
  flex-wrap: wrap;
  gap: 6px 16px;
  color: var(--positive);
  font-size: 14px;
}
.completed span {
  gap: 4px;
}
.graduated {
  color: var(--positive);
  font-size: 18px;
  font-weight: 600;
  padding-block: 8px;
}
.needs {
  margin-top: auto;
  padding: 12px;
  background: var(--wash);
  border: 1px solid var(--line);
  border-radius: 7px;
  box-shadow: var(--inset);
}
.needs p {
  margin-top: 5px;
  color: var(--ink);
}
.needs p b {
  font-size: 16px;
  color: var(--ink);
}
.smithy .character {
  grid-template-columns: minmax(0, 1fr);
  padding-inline: clamp(15px, 4cqi, 58px);
}
.smithy .hero {
  justify-content: center;
  gap: 20px;
  --portrait: 82px;
}
.smithy .slots {
  gap: 4px;
}
.smithy .slots button {
  padding: 5px 8px;
  --portrait: 48px;
  line-height: 1.25;
}
.smithy .slots b + small {
  display: none;
}
.smithy .earned {
  margin-top: 4px;
}
.gear-text,
.next-stage {
  display: grid;
  gap: 10px;
  text-align: center;
}
.gear-text h3,
.next-stage h3 {
  font-size: 17px;
}
.gear-text p {
  color: var(--positive);
}
.gear-text .effect {
  color: var(--red);
}
.stone {
  --gem-size: 58px;
  gap: 16px;
  justify-content: center;
  padding-block: 10px;
}
.stone h3 {
  font-size: 18px;
  color: var(--blue);
}
.prices {
  display: grid;
  gap: 8px;
  font-size: 14px;
}
.prices dd {
  font-weight: 650;
}
.socket {
  align-self: center;
  min-width: 142px;
  margin-block: 8px;
}
.stock,
.recommend {
  gap: 7px 14px;
  flex-wrap: wrap;
  border-radius: 7px;
  padding: 10px 14px;
  font-size: 14px;
  box-shadow: var(--inset);
  background: var(--paper);
}
.stock .btn,
.recommend .btn {
  margin-left: auto;
}
.stock span,
.recommend span {
  flex: 1;
}
.recommend {
  background: var(--wash);
}
.log {
  background: var(--paper);
  box-shadow: var(--inset);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding-inline: 14px;
  font-size: 14px;
}
.log summary {
  min-height: 46px;
  cursor: pointer;
  font-size: 15px;
  color: var(--blue);
  font-weight: 650;
}
.log summary::-webkit-details-marker {
  display: none;
}
.log summary svg:last-child {
  margin-left: auto;
}
.log[open] summary svg:last-child {
  transform: rotate(180deg);
}
.log[open] {
  padding-bottom: 12px;
}
.totals,
.record {
  flex-wrap: wrap;
  padding: 9px 0;
  border-top: 1px solid var(--line);
}
.totals {
  column-gap: 22px;
}
.compare {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(155px, 100%), 1fr));
  gap: 8px;
  margin: 8px 0;
}
.compare button {
  text-align: left;
  display: grid;
  gap: 4px;
  align-content: start;
  padding: 9px;
  background: var(--wash);
  border: 1px solid var(--line);
  border-radius: 6px;
  font-size: 13px;
}
.compare button[aria-pressed="true"],
.compare button:hover {
  background: var(--selected);
  border-color: var(--select-line);
}
@container goals (max-width:1100px) {
  .chamber {
    grid-template-columns: 185px minmax(0, 1fr) minmax(245px, 0.88fr);
  }
  .character {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .hero {
    justify-content: center;
    --portrait: 96px;
  }
  .aptitudes {
    gap: 4px;
  }
  .skills {
    --skill-cols: 6;
  }
  .basic {
    display: none;
  }
  .switches button {
    padding-inline: 11px;
  }
}
@container goals (max-width:850px) {
  .chamber {
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  }
  .picker {
    grid-column: 1/-1;
    display: block;
    padding: 5px;
  }
  .picker h2,
  .picker-progress {
    display: none;
  }
  .slots {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .slots button {
    justify-content: center;
    --portrait: 45px;
    padding: 5px;
    gap: 8px;
  }
  .smithy .slots {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
  .smithy .slots button {
    --portrait: 38px;
    flex-direction: column;
    gap: 4px;
    text-align: center;
  }
  .smithy .slots .earned {
    justify-content: center;
  }
  .switches button {
    font-size: 14px;
    padding-inline: 8px;
  }
  .switches {
    gap: 6px;
  }
  .routes button svg {
    display: none;
  }
}
@container goals (max-width:650px) {
  .switches,
  .routes,
  .account-tabs {
    width: 100%;
  }
  .switches button {
    flex: 1;
    min-height: 36px;
    font-size: 13px;
    padding-inline: 2px;
  }
  .routes.four {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }
  .slots button {
    flex-direction: column;
    text-align: center;
    gap: 4px;
    font-size: 13px;
    --portrait: 41px;
  }
  .slots small {
    font-size: 12px;
  }
  .slots small span,
  .slots small.earned {
    display: none;
  }
  .smithy .slots button {
    padding: 4px 1px;
    font-size: 12px;
    --portrait: clamp(26px, 8cqi, 42px);
  }
  .smithy .slots button b {
    display: none;
  }
  .smithy .slots b + small {
    display: block;
    color: var(--ink);
  }
  .chamber {
    grid-template-columns: minmax(0, 1fr);
  }
  .character {
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    padding: 10px;
  }
  .hero {
    --portrait: clamp(62px, 19cqi, 90px);
    gap: 6px;
  }
  .name {
    gap: 3px;
  }
  .name h2 {
    font-size: 17px;
  }
  .name p,
  .name span,
  .slots small {
    font-size: 12px;
  }
  .name .btn {
    font-size: 12px;
    min-height: 30px;
    padding: 4px 7px;
  }
  .stat {
    font-size: 12px;
    gap: 5px;
  }
  .aptitudes .bar {
    height: 16px;
  }
  .aptitudes .bar b {
    font-size: 11px;
    line-height: 14px;
  }
  .skills {
    grid-column: 1/-1;
    --skill-cols: 12;
    --skill-gap: 2px;
    --skill-border: 1px;
    --skill-font: 9px;
  }
  .forge {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding: 9px 12px;
  }
  .forge h2 {
    font-size: 16px;
    min-height: 28px;
  }
  .forge .stat {
    font-size: 14px;
  }
  .task {
    padding: 2px 0;
  }
  .task .btn {
    min-height: 40px;
  }
  .smithy .character {
    padding: 10px 13px;
    gap: 8px;
  }
  .smithy .hero {
    --portrait: 60px;
  }
  .gear-text,
  .next-stage {
    gap: 5px;
    font-size: 13px;
  }
  .gear-text h3 {
    display: none;
  }
  .gear-text p:nth-of-type(1),
  .gear-text .effect {
    display: none;
  }
  .stock,
  .recommend {
    font-size: 13px;
    padding: 9px;
    gap: 6px;
  }
  .stock span,
  .recommend span {
    flex: 1 0 100%;
    order: 3;
  }
}
@container goals (max-width:500px) {
  .character {
    grid-template-columns: minmax(0, 1fr);
  }
  .hero {
    justify-content: center;
    gap: 16px;
    --portrait: 88px;
  }
  .aptitudes {
    display: none;
  }
  .skills {
    --skill-cols: 6;
    --skill-gap: 4px;
    --skill-font: 11px;
    max-width: 285px;
    justify-self: center;
    width: 100%;
  }
  .slots button {
    padding-inline: 2px;
  }
}
</style>
