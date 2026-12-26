<script setup lang="ts">
import { computed, ref } from "vue";
import {
  ArchiveRestore,
  BookOpen,
  ChartNoAxesCombined,
  Crown,
  Egg,
  Gem,
  PawPrint,
  Swords,
  Coins,
  ChevronRight,
  Plus,
  PenLine,
  CalendarDays,
  Check,
} from "lucide-vue-next";
import { catalog } from "../data/catalog";
import SourceWindow from "./assets/SourceWindow.vue";
import { formatGemLevel } from "../domain/gems";
import { nameplate, gemProgress } from "./assets/archive";
import { useBook } from "./context";
import { dateRange, reconcile, report, balanceOf, latest, shiftDay } from "./ledger/engine";
import { fmt, tone, shortDay } from "./ledger/display";
import { plan } from "./goals/engine";
import Portrait from "./assets/Portrait.vue";
import Trend from "./ledger/Trend.vue";
import Account from "./Account.vue";
import { accounts } from "./accounts";

const selected = ref(0);
const companion = ref(0);
const dossier = ref<HTMLElement>();
const active = computed(() => profiles.value[selected.value]);
const beast = computed(() => active.value.beasts[companion.value]);
const slot = ref("武器");
const gear = computed(
  () => active.value.items.find(({ item }) => item.slot === slot.value)?.item ?? active.value.items[0].item,
);
function selectGear(id: string) {
  const gear = active.value.items.find(({ item }) => item.id === id);
  if (gear) slot.value = gear.item.slot;
}
function pick(index: number) {
  selected.value = index;
  dossier.value?.scrollIntoView({ block: "nearest" });
}
const { book, today, go, inventory, record } = useBook();
const emit = defineEmits<{ manage: [] }>();
const series = computed(() => reconcile(book.value));
const last = computed(() => latest(book.value, today.value));
const hasToday = computed(() => last.value?.effectiveDate === today.value);
const held = computed(() => (last.value ? balanceOf(last.value) : undefined));
const trendEnd = computed(() =>
  last.value?.effectiveDate && last.value.effectiveDate < shiftDay(today.value, -6)
    ? last.value.effectiveDate
    : today.value,
);
const planning = computed(() => plan(book.value, today.value));
const profiles = computed(() =>
  planning.value.accounts.map((a) => ({
    ...a,
    stock: last.value?.accounts[a.accountId],
    count: catalog.pets.filter((p) => p.accountId === a.accountId).length,
  })),
);
const dateCaption = computed(() =>
  new Date(today.value)
    .toLocaleDateString("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "long",
      day: "numeric",
      weekday: "long",
    })
    .replace("星期", " · 星期"),
);
const remaining = computed(() => planning.value.accounts.reduce((s, a) => s + a.stages - a.done, 0));
const bottleneck = computed(() => {
  const estimates = planning.value.accounts.map((a) => ({ id: a.accountId, weeks: a.estimate.weeks }));
  if (estimates.some((a) => a.weeks === null)) return null;
  return estimates.sort((a, b) => Number(b.weeks) - Number(a.weeks))[0];
});
const showPets = ref(false);
const rosterStock = computed(() => !!last.value && !showPets.value);
const maxBalance = computed(() => Math.max(1, ...profiles.value.map((a) => a.stock?.silverWan ?? 0)));
const wideValues = computed(() => profiles.value.some((r) => r.stock && fmt(r.stock.silverWan).length > 8));
const supplies = computed(() => [
  { icon: Coins, label: "库存银子", value: held.value?.silverWan ?? null, unit: "万" },
  { icon: Egg, label: "专用蛋", value: held.value?.dedicatedEggs ?? null, unit: "个" },
  { icon: Egg, label: "普通蛋", value: held.value?.regularEggs ?? null, unit: "个" },
  { icon: Gem, label: "内丹碎片", value: held.value?.innerShards ?? null, unit: "片" },
]);
const archiveStats = [
  { key: "宠物", icon: PawPrint, label: "宠物", value: catalog.pets.length, unit: "只" },
  {
    key: "神兽",
    icon: Crown,
    label: "神兽",
    value: catalog.pets.filter((p) => p.beastType).length,
    unit: "只",
  },
  { key: "装备", icon: Swords, label: "装备", value: catalog.equipment.length, unit: "件" },
  { key: "技能", icon: BookOpen, label: "技能", value: catalog.skills.length, unit: "项" },
];
const interval = computed(() => {
  const end = last.value?.effectiveDate;
  const prev = series.value.snapshots.filter((s) => s.effectiveDate <= today.value).at(-2)?.effectiveDate;
  if (!prev || !end) return null;
  const pair = report(series.value, shiftDay(prev, 1), end);
  return { from: prev, to: end, income: pair.income, days: pair.days };
});
const totals = computed(() => {
  const metrics = (["day", "week", "month"] as const).map((range, i) => {
    const { from } = dateRange(today.value, range);
    const m = report(series.value, from, today.value);
    return {
      label: ["今日所得", "本周所得", "本月所得"][i],
      value: m.income,
      detail: m.days
        ? i === 0
          ? "库存净变化 " + fmt(m.net, true) + " 万"
          : "已核算 " + m.days + " 天"
        : m.crossing.length
          ? "仅有跨期记录"
          : "还需盘点记录",
    };
  });
  return metrics;
});
const pending = computed(
  () =>
    series.value.rows.filter((r) => r.status === "pending" && r.entry.effectiveDate <= today.value).length,
);
const footTab = ref("");
const panes = computed(() => [
  ...(last.value || book.value.entries.length ? ["趋势"] : []),
  "养成",
  "盘点",
  "行情",
]);
const pane = computed(() => (panes.value.includes(footTab.value) ? footTab.value : panes.value[0]));
const week = computed(() => {
  const monday = dateRange(today.value, "week").from;
  return Array.from({ length: 7 }, (_, i) => {
    const date = shiftDay(monday, i);
    return {
      date,
      week: "一二三四五六日"[i],
      day: Number(date.slice(-2)),
      recorded: book.value.snapshots.some((s) => s.effectiveDate === date),
    };
  });
});
</script>

<template>
  <div class="page overview">
    <div class="page-head">
      <div class="headline">
        <h1>五号总览</h1>
        <span>{{ dateCaption }}</span>
      </div>
      <div class="actions">
        <button class="btn" :title="'为 ' + active.accountId + ' 记一笔'" @click="record(active.accountId)">
          <PenLine :size="16" />记一笔
        </button>
        <button class="btn primary" @click="inventory()">
          <Plus :size="18" />{{ hasToday ? "更新今日库存" : "记录今日库存" }}
        </button>
      </div>
    </div>
    <section ref="dossier" class="adventure" aria-label="角色窗口" id="account-assets">
      <div class="barline">
        <div class="roles" role="group" aria-label="选择账号">
          <button
            v-for="(a, i) in accounts"
            :key="a.id"
            :aria-label="'切换到 ' + a.id"
            :aria-pressed="selected === i"
            @click="selected = i"
          >
            {{ a.id }}
          </button>
        </div>
        <div class="wallet" v-if="active.stock">
          <span
            >银子 <b>{{ fmt(active.stock.silverWan) }} 万</b></span
          >
          <span
            >专用蛋 <b>{{ active.stock.dedicatedEggs }}</b></span
          >
          <span
            >普通蛋 <b>{{ active.stock.regularEggs }}</b></span
          >
          <span
            >内丹碎片 <b>{{ active.stock.innerShardCount ?? "—" }}</b></span
          >
        </div>
        <div class="wallet" v-else>
          <span
            >宠物 <b>{{ active.count }} 只</b></span
          >
          <span
            >神兽 <b>{{ active.beasts.length }} 只</b></span
          >
          <span
            >神兽养成 <b>{{ active.done }} / {{ active.stages }} 项</b></span
          >
        </div>
      </div>
      <div class="windows">
        <div class="character">
          <div class="companions" role="group" aria-label="切换神兽">
            <button
              v-for="(b, i) in active.beasts"
              :key="b.pet.id"
              :aria-pressed="companion === i"
              @click="companion = i"
            >
              {{ nameplate(b.pet) }}
            </button>
          </div>
          <SourceWindow
            :asset="beast.pet"
            @open="go('assets', $event)"
            @skill="go('assets', 'skill|' + $event)"
          />
          <div class="current">
            <button class="feature" @click="go('assets', beast.pet.id)">
              {{ beast.pet.name }}<ChevronRight :size="14" />
            </button>
            <span
              >当前养成 <b>{{ beast.done }} / {{ beast.stages }}</b></span
            >
            <button class="btn primary small" @click="go('goals', beast.pet.id)">
              {{ beast.done === beast.stages ? "查看养成" : "去养成" }}
            </button>
          </div>
        </div>
        <div class="bag">
          <SourceWindow
            :asset="gear"
            @open="go('assets', $event)"
            @gear="selectGear"
            @upgrade="go('goals', 'upgrade|' + $event)"
          />
          <div class="current">
            <button
              class="gear-link"
              :aria-label="gear.slot + ' ' + gear.name + ' 装备档案'"
              @click="go('assets', gear.id)"
            >
              {{ gear.name }}<ChevronRight :size="14" />
            </button>
            <span
              >当前{{ gear.gem.name }} <b>{{ formatGemLevel(gear.gem.level) }}</b></span
            >
            <span
              >进度 <b>{{ gemProgress(gear.gem) }}</b></span
            >
            <button class="btn small" @click="go('goals', 'market')">宝石行情</button>
          </div>
        </div>
      </div>
    </section>
    <section v-if="last && held" class="totals panel" aria-label="五号合计">
      <div class="supplies">
        <button
          v-for="s in supplies"
          :key="s.label"
          :class="{ large: fmt(s.value).length > 7 }"
          @click="go('ledger', 'inventory')"
        >
          <span class="emblem"><component :is="s.icon" :size="23" /></span>
          <span class="quantity"
            ><span>{{ s.label }}</span
            ><b
              >{{ fmt(s.value) }}<small>{{ s.unit }}</small></b
            ></span
          >
        </button>
      </div>
      <div class="summary-line">
        <button @click="go('ledger', 'inventory')" class="last">
          <CalendarDays :size="15" />最近盘点 {{ last.effectiveDate }}<ChevronRight :size="13" />
        </button>
        <div class="income" v-if="totals.some((m) => m.value !== null)">
          <button
            v-for="(m, i) in totals"
            :key="m.label"
            :title="m.detail"
            @click="go('ledger', ['day', 'week', 'month'][i])"
          >
            <span>{{ m.label }}</span><b :class="tone(m.value)">{{
              m.value === null ? "待核算" : fmt(m.value, true) + " 万"
            }}</b>
          </button>
        </div>
        <button v-else-if="interval" class="interval" @click="go('ledger', 'inventory')">
          <ChartNoAxesCombined :size="16" />上次区间所得
          <b :class="tone(interval.income)">{{ fmt(interval.income, true) }} 万</b>
          <span>{{ shortDay(interval.from) }} 至 {{ shortDay(interval.to) }} · {{ interval.days }} 天</span>
        </button>
        <span v-else>再盘点一次即可核算所得</span>
      </div>
    </section>
    <section v-else class="totals initial panel">
      <div class="supplies">
        <button v-for="s in archiveStats" :key="s.label" @click="go('assets', s.key)">
          <span class="emblem"><component :is="s.icon" :size="23" /></span>
          <span class="quantity"
            ><span>{{ s.label }}</span
            ><b
              >{{ s.value }}<small>{{ s.unit }}</small></b
            ></span
          >
          <ChevronRight class="link" :size="15" />
        </button>
      </div>
      <div class="summary-line">
        <span>首次盘点后，这里会显示五号资源和所得。</span>
        <button class="import" @click="emit('manage')">
          <ArchiveRestore :size="16" />导入已有账本<ChevronRight :size="14" />
        </button>
      </div>
    </section>

    <div class="layout">
      <section class="panel roster" :class="{ wide: rosterStock && wideValues }">
        <header>
          <h2>{{ rosterStock ? "账号概况" : "五号档案" }}</h2>
          <div v-if="last" class="tabs">
            <button :class="{ active: rosterStock }" :aria-pressed="rosterStock" @click="showPets = false">
              库存</button
            ><button :class="{ active: !rosterStock }" :aria-pressed="!rosterStock" @click="showPets = true">
              档案
            </button>
          </div>
          <button class="more" v-else @click="go('assets')">全部资产<ChevronRight :size="14" /></button>
        </header>
        <div class="row head" :class="{ intro: !rosterStock }">
          <span>账号</span>
          <template v-if="rosterStock"
            ><span>银子 (万)</span><span>专用蛋</span><span>普通蛋</span><span>内丹碎片</span></template
          >
          <template v-else><span>神兽</span><span>养成进度</span><span>宠物</span><span>装备</span></template>
        </div>
        <button
          v-for="(r, i) in profiles"
          :key="r.accountId"
          :class="{ intro: !rosterStock }"
          class="row item"
          :aria-pressed="selected === i"
          :aria-label="'查看 ' + r.accountId + ' 的神兽与装备'"
          aria-controls="account-assets"
          @click="pick(i)"
        >
          <Account :id="r.accountId" />
          <template v-if="rosterStock && r.stock">
            <span class="silver"
              ><b>{{ fmt(r.stock.silverWan) }}</b
              ><i><em :style="{ width: (100 * r.stock.silverWan) / maxBalance + '%' }" /></i
            ></span>
            <span>{{ r.stock.dedicatedEggs }}</span><span>{{ r.stock.regularEggs }}</span
            ><span>{{ r.stock.innerShardCount ?? "—" }}</span>
          </template>
          <template v-else>
            <span class="portraits"><Portrait v-for="a in r.beasts" :key="a.pet.id" :asset="a.pet" /></span>
            <span class="silver"
              ><b
                >{{ r.done }} <small>/ {{ r.stages }}</small></b
              ><i><em :style="{ width: (100 * r.done) / r.stages + '%' }" /></i
            ></span>
            <span>{{ r.count }}</span><span>{{ r.items.length }}</span>
          </template>
          <ChevronRight :size="15" />
        </button>
        <div class="foot">
          <span>选择账号查看神兽与装备</span>
          <button class="more" v-if="pending" @click="go('ledger', 'pending')">
            {{ pending }} 笔待核算<ChevronRight :size="14" />
          </button>
          <button class="more" v-else @click="go(rosterStock ? 'ledger' : 'goals')">
            {{ rosterStock ? "收支账本" : "查看养成" }}<ChevronRight :size="14" />
          </button>
        </div>
      </section>

      <div class="notebook">
        <div class="tabs">
          <button
            v-for="p in panes"
            :key="p"
            :class="{ active: pane === p }"
            :aria-pressed="pane === p"
            @click="footTab = p"
          >
            {{ p }}
          </button>
        </div>
        <section v-if="pane === '养成'" class="panel progress">
          <header>
            <h2>养成进度</h2>
            <button class="more" @click="go('goals')">全部计划<ChevronRight :size="14" /></button>
          </header>
          <div class="bars">
            <button
              v-for="(g, i) in planning.goals"
              :key="g.name"
              @click="go('goals', ['beast', '13', '14'][i])"
              :title="i ? g.detail + '，按镶嵌颗数计算进度' : g.detail"
            >
              <span>{{ g.name }}</span><small>{{ g.detail }}</small
              ><b>{{ g.percent }}<small>%</small></b>
              <i><em :style="{ width: g.percent + '%' }" /></i>
            </button>
          </div>
          <p class="hint" v-if="bottleneck && bottleneck.weeks">
            按当前预算，{{ bottleneck.id }} 预计最晚达标，约需 {{ bottleneck.weeks }} 周。
          </p>
          <p class="hint" v-else-if="remaining">神兽还差 {{ remaining }} 项毕业。宝石进度按镶嵌颗数计算。</p>
          <p class="hint" v-else>神兽养成已全部完成。</p>
        </section>
        <section v-else-if="pane === '盘点'" class="panel calendar">
          <header>
            <h2>本周盘点</h2>
            <span class="hint">{{ week.filter((d) => d.recorded).length }} / 7 天</span>
          </header>
          <div class="days">
            <button
              v-for="d in week"
              :key="d.date"
              :aria-label="d.date + (d.recorded ? ' 已盘点' : ' 盘点')"
              :class="{ today: d.date === today, saved: d.recorded }"
              :disabled="d.date > today"
              @click="inventory(d.date)"
            >
              <small>{{ d.week }}</small><b>{{ d.day }}</b
              ><Check v-if="d.recorded" :size="12" />
            </button>
          </div>
          <button
            v-if="active.next"
            class="next"
            @click="
              go('goals', 'pet' in active.next.goal ? active.next.goal.pet.id : active.next.goal.item.id)
            "
          >
            <Portrait :asset="'pet' in active.next.goal ? active.next.goal.pet : active.next.goal.item" />
            <span
              ><b>{{ active.accountId }} · {{ active.next.label }}</b
              ><small>{{ active.next.detail }}</small></span
            ><ChevronRight :size="15" />
          </button>
          <button v-else class="next" @click="go('goals', active.accountId)">
            <Gem :size="19" /><span>查看 {{ active.accountId }} 养成所需资源</span><ChevronRight :size="15" />
          </button>
        </section>
        <Trend
          v-else-if="pane === '趋势'"
          :ledger="series"
          :end="trendEnd"
          :as-of="trendEnd !== today"
          metric="silverWan"
          :price="book.settings.settings.eggPriceWan"
          @pick="(date) => go('ledger', date)"
        />
        <section v-else class="panel market">
          <header>
            <h2>宝石行情</h2>
            <button class="more" @click="go('goals', 'market')">更新价格<ChevronRight :size="14" /></button>
          </header>
          <div class="prices">
            <span v-for="gem in planning.market" :key="gem.name"
              ><small>{{ gem.name }}</small
              ><b>{{ fmt(gem.price) }}</b></span
            >
          </div>
          <p class="hint">
            银币 / 颗　{{
              book.settings.gemPriceHistory.length
                ? "最近确认 " +
                  new Date(book.settings.gemPriceHistory.at(-1)!.capturedAt).toLocaleDateString("zh-CN", {
                    timeZone: "Asia/Shanghai",
                  })
                : Object.keys(book.settings.gemPriceOverrides).length
                  ? "已自定义价格"
                  : "截图基准价 · " + catalog.gemMarketSnapshots.at(-1)?.sourceDate
            }}
          </p>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.headline,
.actions,
header,
.foot,
.more,
.summary-line,
.summary-line button,
.income,
.supplies button,
.portraits,
.next {
  display: flex;
  align-items: center;
}
header,
.foot {
  justify-content: space-between;
  gap: 6px;
}
.headline,
.actions {
  gap: 10px;
}
.headline span,
.wallet {
  font-size: 13px;
}
h1 {
  color: white;
  text-shadow: var(--title);
  font-size: 21px;
}
.adventure {
  display: grid;
  gap: 12px;
  scroll-margin: 12px;
}
.barline,
.wallet,
.current,
.companions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.barline {
  justify-content: space-between;
  flex-wrap: wrap;
  border-bottom: 1px solid #77a4d6;
  box-shadow: 0 1px #c2eaff;
  padding-bottom: 10px;
}
.wallet {
  gap: 20px;
  flex-wrap: wrap;
}
.wallet b {
  font-size: 15px;
  margin-left: 4px;
}
.roles {
  display: grid;
  grid-template-columns: repeat(5, minmax(64px, 1fr));
  gap: 4px;
}
.roles button,
.companions button {
  min-height: 34px;
  border-radius: 5px;
  background: var(--frost);
  border: 1px solid var(--line);
  box-shadow: var(--rim);
  font-weight: 600;
}
.roles button[aria-pressed="true"],
.companions button[aria-pressed="true"] {
  background: var(--selected);
  border-color: var(--select-line);
  box-shadow:
    inset 0 0 0 1px var(--select-line),
    0 1px 1px #3a6bad;
}
.windows {
  display: grid;
  grid-template-columns: minmax(0, 0.82fr) minmax(0, 1fr);
  gap: 14px;
}
.character,
.bag {
  min-width: 0;
  display: grid;
  grid-template-rows: 1fr auto;
  gap: 6px;
}
.character {
  grid-template-rows: auto 1fr auto;
}
.companions {
  justify-content: center;
  gap: 6px;
}
.companions button {
  min-width: 88px;
}
.source-window {
  align-self: center;
}
.current {
  justify-content: center;
  flex-wrap: wrap;
  font-size: 14px;
  min-height: 40px;
}
.current button:not(.btn) {
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 2px;
}
.current button:not(.btn):hover {
  text-decoration: underline;
}
.current b {
  font-size: 15px;
}
@media (hover: hover) {
  .roles button:hover,
  .companions button:hover {
    filter: brightness(1.06);
  }
}
.totals.panel {
  background: var(--frost);
  padding: 0;
  overflow: hidden;
}
.supplies {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.supplies button {
  padding: 11px;
  gap: 9px;
  justify-content: center;
  font-weight: 600;
}
.supplies button + button {
  border-left: 1px solid var(--line);
}
.emblem {
  display: flex;
  color: var(--ink);
}
.quantity {
  display: flex;
  align-items: baseline;
  gap: 9px;
  font-size: 14px;
}
.quantity b {
  font-size: 19px;
  color: var(--accent);
}
.quantity small {
  font-weight: 400;
  font-size: 13px;
  margin-left: 4px;
}
.summary-line {
  border-top: 1px solid var(--line);
  background: var(--paper);
  justify-content: space-between;
  gap: 8px;
  padding: 7px 16px;
  font-size: 13px;
  flex-wrap: wrap;
}
.summary-line button {
  gap: 6px;
}
.summary-line b {
  font-size: 15px;
}
.income {
  gap: 12px 21px;
  flex-wrap: wrap;
}
.interval span {
  margin-left: 12px;
}
.import {
  color: var(--blue);
  font-weight: 600;
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(310px, 1fr);
  gap: 14px;
}
.notebook {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.notebook > .tabs {
  align-self: stretch;
}
.notebook > .tabs button {
  flex: 1;
}
.notebook > .panel {
  flex: 1;
}
.layout > .panel {
  padding: 15px;
}
header {
  min-height: 32px;
}
.more {
  color: var(--blue);
  font-weight: 600;
  gap: 4px;
  font-size: 13px;
  min-height: 32px;
}
.roster.panel {
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
}
.roster header,
.foot {
  padding: 8px 15px;
}
.tabs button {
  padding: 3px 14px;
  font-size: 13px;
  border-radius: 6px;
}
.row {
  display: grid;
  grid-template-columns: 1fr 1.5fr 1fr 1fr 1fr 13px;
  padding: 0 15px;
  gap: 9px;
  align-items: center;
  text-align: right;
}
.row.intro {
  grid-template-columns: 1fr 1.55fr 1.3fr 0.75fr 0.7fr 13px;
}
.row.intro > :nth-child(2) {
  justify-self: center;
}
.head {
  font-size: 13px;
  background: var(--pet);
  min-height: 30px;
}
.row > :first-child {
  text-align: left;
  justify-self: start;
}
.item {
  flex: 1;
  border-bottom: 1px solid var(--line);
  font-size: 14px;
  min-height: 44px;
}
.item[aria-pressed="true"] {
  background: var(--selected);
  box-shadow: inset 0 0 0 2px var(--select-line);
}
.portraits {
  --portrait: 30px;
}
.portraits .portrait {
  box-shadow: 0 0 0 1px #487ab2;
}
.portraits .portrait + .portrait {
  margin-left: -2px;
}
.silver {
  display: grid;
  gap: 2px;
  justify-items: end;
  color: var(--accent);
}
.silver small,
.bars small {
  font-weight: 400;
  font-size: 13px;
  color: var(--muted);
}
.silver i,
.bars i {
  width: 100%;
  background: var(--track);
  border-radius: 6px;
  overflow: hidden;
  height: 5px;
  box-shadow: var(--inset);
}
.silver i {
  max-width: 103px;
}
.silver em,
.bars em {
  display: block;
  height: 100%;
  border-radius: 5px;
  background: var(--fill);
}
.foot,
.hint {
  font-size: 13px;
  color: var(--muted);
}
.bars {
  margin: 14px 0;
}
.bars button {
  display: grid;
  width: 100%;
  gap: 0 12px;
  grid-template-columns: 84px 1fr 50px;
  align-items: baseline;
  text-align: left;
  padding: 7px 0;
}
.bars b {
  text-align: right;
  color: var(--accent);
  font-size: 19px;
}
.bars b small {
  color: inherit;
  margin-left: 2px;
}
.bars i {
  height: 10px;
  grid-column: 1/-1;
  margin-top: 5px;
}
.days {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
  margin: 15px 0;
}
.days button {
  display: grid;
  place-content: center;
  gap: 5px;
  background: var(--frost);
  border: 1px solid var(--border);
  border-radius: 7px;
  padding: 8px 0 14px;
  position: relative;
  box-shadow: var(--rim);
}
.days small {
  font-size: 12px;
}
.days .today {
  border-color: var(--select-line);
  background: var(--selected);
  color: var(--accent);
}
.days .saved svg {
  position: absolute;
  bottom: 1px;
  left: calc(50% - 6px);
  color: var(--positive);
}
.next {
  border-top: 1px solid var(--line);
  padding-top: 12px;
  margin-top: 7px;
  width: 100%;
  text-align: left;
  font-size: 14px;
  gap: 12px;
  --portrait: 40px;
}
.next small {
  display: block;
  font-size: 13px;
  margin-top: 3px;
}
.next svg:last-child {
  margin-left: auto;
}

.prices {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  margin: 14px 0;
  gap: 14px;
}

.prices span {
  display: grid;
  gap: 6px;
}
.prices b {
  font-size: 17px;
  color: var(--accent);
}
@media (hover: hover) {
  .supplies button:hover,
  .item:hover,
  .days button:not(:disabled):hover {
    background: var(--soft);
  }
  .more:hover,
  .summary-line button:hover,
  .next:hover,
  .bars button:hover {
    color: var(--accent);
  }
}
@media (max-width: 1140px) {
  .bars button {
    gap: 6px;
  }
  .row {
    padding: 0 12px;
    gap: 6px;
    font-size: 13px;
  }
  .portraits {
    --portrait: 26px;
  }
  .emblem {
    display: none;
  }
}

@media (max-width: 940px) {
  .windows,
  .layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .barline {
    justify-content: center;
    gap: 8px;
  }
  .windows {
    gap: 16px;
  }
  .bag {
    border-top: 1px solid var(--border);
    padding-top: 12px;
  }
}
@media (max-width: 760px) {
  .headline span {
    display: none;
  }
  .actions {
    flex-wrap: nowrap;
    gap: 6px;
  }
  .actions .btn {
    font-size: 13px;
    padding: 5px 9px;
    min-height: 36px;
    gap: 3px;
  }
  .actions svg {
    display: none;
  }
  .page-head {
    gap: 4px;
    padding: 0 1px;
  }
  h1 {
    font-size: 20px;
    letter-spacing: 0.02em;
  }
  .adventure,
  .layout,
  .overview {
    gap: 10px;
  }

  .roles {
    grid-template-columns: repeat(5, minmax(0, 1fr));
    width: 100%;
  }
  .wallet,
  .current {
    font-size: 12px;
    gap: 5px 9px;
  }
  .wallet b,
  .current b {
    font-size: 13px;
    margin-left: 1px;
  }
  .wallet {
    justify-content: center;
  }
  .current .btn {
    font-size: 13px;
    padding-inline: 9px;
  }
  .supplies {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .supplies button {
    padding: 9px;
    gap: 3px;
  }
  .supplies button:nth-child(3) {
    border-left: 0;
  }
  .supplies button:nth-child(n + 3) {
    border-top: 1px solid var(--line);
  }
  .quantity {
    font-size: 13px;
    gap: 6px;
    flex-wrap: wrap;
  }
  .quantity b {
    font-size: 16px;
  }
  .summary-line {
    padding: 8px 10px;
    font-size: 12px;
  }
  .income {
    width: 100%;
    justify-content: space-between;
    gap: 4px;
  }
  .income button {
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
  }
  .interval {
    flex-wrap: wrap;
  }
  .interval span {
    margin: 0;
  }
  .initial .summary-line {
    justify-content: center;
  }
  .initial .summary-line > span {
    display: none;
  }
  .row {
    gap: 5px;
    padding-inline: 9px;
    grid-template-columns: 1fr 1.46fr 0.95fr 0.95fr 1.1fr;
    font-size: 13px;
  }
  .row.intro {
    grid-template-columns: 1fr 1.4fr 1.2fr 0.7fr 0.7fr;
  }
  .row svg {
    display: none;
  }
  .item {
    min-height: 49px;
  }
  .head {
    font-size: 12px;
  }
  .portraits {
    --portrait: 24px;
  }
  .portraits .portrait + .portrait {
    margin-left: -5px;
  }
  .silver small {
    font-size: 11px;
  }
  .row .code {
    gap: 5px;
  }
  .foot {
    padding: 6px 10px;
    font-size: 12px;
  }

  .bars button {
    grid-template-columns: 80px 1fr 46px;
    gap: 3px 6px;
  }
  .bars i {
    margin-top: 1px;
  }
  .bars small,
  .hint {
    font-size: 12px;
  }
  .wide .row {
    grid-template-columns: 1fr 79px 0.85fr 0.85fr 1.04fr;
    gap: 4px;
  }
  .wide .silver,
  .wallet span {
    font-size: 12px;
  }
}
@media (max-width: 399px) {
  h1 {
    font-size: 18px;
  }
  .actions .btn {
    font-size: 12px;
    padding: 4px 7px;
  }
  .row {
    padding-inline: 7px;
    gap: 4px;
  }
  .head {
    font-size: 11px;
  }
  .portraits {
    --portrait: 21px;
  }
  .row .code:before {
    display: none;
  }
  .wide .row {
    grid-template-columns: 1fr 75px 38px 38px 46px;
    gap: 3px;
    padding-inline: 5px;
  }
  .wide .row.head {
    font-size: 11px;
  }
}
</style>
