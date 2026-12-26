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
  Target,
  UsersRound,
  Wallet,
  ChevronRight,
  Plus,
  PenLine,
  ArrowUpRight,
  CalendarDays,
  Flag,
  Layers3,
} from "lucide-vue-next";
import { catalog } from "../data/catalog";

import { useBook } from "./context";
import { dateRange, reconcile, report, balanceOf, latest, shiftDay } from "./ledger/engine";
import { fmt, tone, shortDay } from "./ledger/display";
import { plan } from "./goals/engine";
import Portrait from "./assets/Portrait.vue";
import Trend from "./ledger/Trend.vue";
import Account from "./Account.vue";

const planningData = catalog.pets.length + " 只宠物 · " + catalog.equipment.length + " 件装备";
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
const supplies = computed(() => [
  { icon: Egg, label: "专用蛋", value: held.value?.dedicatedEggs ?? null, unit: "个" },
  { icon: Egg, label: "普通蛋", value: held.value?.regularEggs ?? null, unit: "个" },
  { icon: Gem, label: "内丹碎片", value: held.value?.innerShards ?? null, unit: "片" },
]);
const archiveStats = [
  { key: "宠物", icon: PawPrint, label: "宠物", value: catalog.pets.length, unit: "只" },
  { key: "神兽", icon: Crown, label: "神兽", value: catalog.pets.filter((p) => p.beastType).length, unit: "只" },
  { key: "装备", icon: Swords, label: "装备", value: catalog.equipment.length, unit: "件" },
  { key: "技能", icon: BookOpen, label: "技能", value: catalog.skills.length, unit: "项" },
];
const history = computed(() => {
  const records = series.value.snapshots
    .filter((s) => s.effectiveDate <= today.value)
    .slice(-7)
    .map((s) => ({ date: s.effectiveDate, value: balanceOf(s).silverWan }));
  const top = Math.max(1, ...records.map((r) => r.value));
  return records.map((r) => ({ ...r, share: (74 * r.value) / top }));
});
const interval = computed(() => {
  const end = last.value?.effectiveDate;
  const prev = history.value.at(-2)?.date;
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
  () => series.value.rows.filter((r) => r.status === "pending" && r.entry.effectiveDate <= today.value).length,
);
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
        <button class="btn" @click="record()"><PenLine :size="17" />记一笔</button>
        <button class="btn primary" @click="inventory()">
          <Plus :size="19" />{{ hasToday ? "更新今日库存" : "记录今日库存" }}
        </button>
      </div>
    </div>

    <section v-if="last && held" class="totals" aria-label="五号合计">
      <div class="hero">
        <button class="balance" @click="go('ledger', 'inventory')">
          <span><Wallet :size="17" />库存银子 <ChevronRight :size="16" /></span>
          <strong>{{ fmt(held.silverWan) }}<small> 万</small></strong>
          <small>最近盘点　{{ last.effectiveDate }}</small>
        </button>
        <div class="supplies">
          <button v-for="s in supplies" :key="s.label" @click="go('ledger', 'inventory')">
            <span><component :is="s.icon" :size="17" />{{ s.label }}</span
            ><b
              >{{ fmt(s.value) }}<small> {{ s.unit }}</small></b
            >
          </button>
        </div>
        <div v-if="history.length > 1" class="recent">
          <div>
            <span>最近 {{ history.length }} 次库存</span
            ><small>{{ shortDay(history[0].date) }} — {{ shortDay(last.effectiveDate) }}</small>
          </div>
          <div class="columns">
            <button
              v-for="h in history"
              :key="h.date"
              :aria-label="h.date + ' 库存 ' + h.value + ' 万，查看收支'"
              :title="h.date + ' · ' + h.value + ' 万'"
              @click="go('ledger', h.date)"
            >
              <i :style="{ height: h.share + '%' }"></i><small>{{ shortDay(h.date) }}</small>
            </button>
          </div>
        </div>
        <div v-else class="first"><b>库存基线已建立</b><small>再盘点一次，就能查看两次之间的所得。</small></div>
      </div>
      <div class="income" v-if="totals.some((m) => m.value !== null)">
        <button v-for="(m, i) in totals" :key="m.label" @click="go('ledger', ['day', 'week', 'month'][i])">
          <span>{{ m.label }}</span
          ><b :class="tone(m.value)">{{ m.value === null ? "待核算" : fmt(m.value, true) + " 万" }}</b>
          <small>{{ m.detail }}</small>
        </button>
      </div>
      <button v-else-if="interval" class="interval" @click="go('ledger', 'inventory')">
        <ChartNoAxesCombined :size="18" /><span>上次区间所得</span
        ><b :class="tone(interval.income)">{{ fmt(interval.income, true) }} 万</b>
        <small>{{ interval.from }} 至 {{ interval.to }}　·　{{ interval.days }} 天</small>
        <span class="more">盘点历史<ChevronRight :size="15" /></span>
      </button>
    </section>

    <section v-else class="totals initial">
      <div class="hero">
        <div class="baseline">
          <span><BookOpen :size="18" />账号资料</span>
          <b>五号档案已就绪</b>
          <small>盘点五个账号的余额，或导入已有记录。</small>
        </div>
        <div class="supplies">
          <button v-for="s in archiveStats" :key="s.label" @click="go('assets', s.key)">
            <span><component :is="s.icon" :size="17" />{{ s.label }}</span
            ><b
              >{{ s.value }}<small> {{ s.unit }}</small></b
            >
          </button>
        </div>
        <button class="import" @click="emit('manage')">
          <ArchiveRestore :size="18" />导入已有账本<ArrowUpRight :size="16" />
        </button>
      </div>
    </section>

    <div class="split">
      <section class="panel roster">
        <header>
          <h2><UsersRound :size="19" />{{ rosterStock ? "账号概况" : "五号档案" }}</h2>
          <div v-if="last" class="view">
            <button :aria-pressed="rosterStock" @click="showPets = false">库存</button
            ><button :aria-pressed="!rosterStock" @click="showPets = true">档案</button>
          </div>
          <button v-else @click="go('assets')">全部资产<ChevronRight :size="15" /></button>
        </header>
        <div class="row head" :class="{ intro: !rosterStock }">
          <span>账号</span>
          <template v-if="rosterStock"
            ><span>银子（万）</span><span>专用蛋</span><span>普通蛋</span><span>内丹碎片</span></template
          >
          <template v-else><span>神兽</span><span>养成进度</span><span>宠物</span><span>装备</span></template>
        </div>
        <button
          v-for="r in profiles"
          :key="r.accountId"
          :class="{ intro: !rosterStock }"
          class="row item"
          :aria-label="'查看 ' + r.accountId + ' 资产'"
          @click="go('assets', r.accountId)"
        >
          <span class="account"
            ><Account :id="r.accountId" /><small v-if="rosterStock">{{ r.count }} 只宠物</small></span
          >
          <template v-if="rosterStock && r.stock">
            <span class="silver"
              ><b>{{ fmt(r.stock.silverWan) }}</b
              ><i><em :style="{ width: (100 * r.stock.silverWan) / maxBalance + '%' }"></em></i
            ></span>
            <span>{{ r.stock.dedicatedEggs }}</span
            ><span>{{ r.stock.regularEggs }}</span
            ><span>{{ r.stock.innerShardCount ?? "—" }}</span>
          </template>
          <template v-else>
            <span class="portraits"><Portrait v-for="a in r.beasts" :key="a.pet.id" :asset="a.pet" /></span>
            <span class="silver"
              ><b
                >{{ r.done }}<small> / {{ r.stages }} 项</small></b
              ><i><em :style="{ width: (100 * r.done) / r.stages + '%' }"></em></i
            ></span>
            <span>{{ r.count }} 只</span><span>{{ r.items.length }} 件</span>
          </template>
          <ChevronRight class="muted" :size="16" />
        </button>
        <div class="foot">
          <span>{{ rosterStock ? "按上次盘点余额显示" : "选择账号查看宠物、技能和装备原图" }}</span>
          <button v-if="pending" @click="go('ledger', 'pending')">
            {{ pending }} 笔待核算<ChevronRight :size="14" />
          </button>
          <button v-else @click="go(rosterStock ? 'ledger' : 'goals')">
            {{ rosterStock ? "收支账本" : "查看养成" }}<ChevronRight :size="14" />
          </button>
        </div>
      </section>
      <section class="panel goals">
        <header>
          <h2><Target :size="19" />养成目标</h2>
          <button @click="go('goals')">全部计划<ChevronRight :size="15" /></button>
        </header>
        <div class="rings">
          <button
            class="goal"
            v-for="(g, i) in planning.goals"
            :key="g.name"
            @click="go('goals', ['beast', '13', '14'][i])"
            :title="i ? g.detail + '，按镶嵌颗数计算进度' : g.detail"
          >
            <span class="ring" :style="{ '--progress': g.percent + '%' }"
              ><strong>{{ g.percent }}<small>%</small></strong></span
            >
            <b>{{ g.name }}</b>
          </button>
        </div>
        <div class="pace">
          <template v-if="bottleneck && bottleneck.weeks"
            >按当前预算，{{ bottleneck.id }} 预计最晚达标，约需 {{ bottleneck.weeks }} 周。</template
          >
          <template v-else-if="remaining"
            >神兽还差 <b>{{ remaining }}</b> 项毕业，宝石按镶嵌颗数计算进度。</template
          >
          <template v-else>神兽养成已全部完成。</template>
        </div>
        <div class="next">
          <h3><Flag :size="17" />近期可推进</h3>
          <button
            v-for="n in planning.next.slice(0, 2)"
            :key="n.accountId"
            class="advance"
            @click="go('goals', n.accountId)"
          >
            <Portrait :asset="'pet' in n.goal ? n.goal.pet : n.goal.item" /><span
              ><small>{{ n.accountId }}</small
              ><b>{{ n.label }}</b></span
            ><span class="detail">{{ n.detail }}</span
            ><ChevronRight :size="15" />
          </button>
          <template v-if="!planning.next.length">
            <p>{{ last ? "可在计划中核对各号的资源缺口。" : "录入库存后，可查看每个号能完成的养成。" }}</p>
            <button class="plan-link" @click="go('goals')">查看资源需求<ChevronRight :size="14" /></button>
          </template>
        </div>
      </section>
    </div>
    <div class="split">
      <Trend
        v-if="last || book.entries.length"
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
          <button @click="go('goals', 'market')">更新价格 <ChevronRight :size="16" /></button>
        </header>
        <div class="prices">
          <span v-for="gem in planning.market" :key="gem.name"
            ><small>{{ gem.name }}</small
            ><b>{{ fmt(gem.price) }}</b></span
          >
        </div>
        <p class="muted">
          银币 / 颗　{{
            book.settings.gemPriceHistory.length
              ? "最近记录 " + book.settings.gemPriceHistory.at(-1)?.capturedAt.slice(0, 10)
              : Object.keys(book.settings.gemPriceOverrides).length
                ? "已自定义价格"
                : "截图基准价 · " + catalog.gemMarketSnapshots.at(-1)?.sourceDate
          }}
        </p>
      </section>
      <section class="panel calendar">
        <header>
          <h2>本周盘点</h2>
          <CalendarDays :size="18" class="muted" />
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
            <small>{{ d.week }}</small
            ><b>{{ d.day }}</b>
          </button>
        </div>
        <p>{{ week.filter((d) => d.recorded).length }} / 7 天已盘点，选择日期可补录或核对。</p>
        <div class="quotes" v-if="last">
          <header>
            <h3><Gem :size="17" />宝石行情</h3>
            <button @click="go('goals', 'market')">更新价格<ChevronRight :size="14" /></button>
          </header>
          <div class="prices">
            <span v-for="gem in planning.market" :key="gem.name"
              ><small>{{ gem.name }}</small
              ><b>{{ fmt(gem.price) }}</b></span
            >
          </div>
          <small class="muted"
            >银币 / 颗　{{
              book.settings.gemPriceHistory.length
                ? "最近确认 " +
                  new Date(book.settings.gemPriceHistory.at(-1)!.capturedAt).toLocaleDateString("zh-CN", {
                    timeZone: "Asia/Shanghai",
                  })
                : Object.keys(book.settings.gemPriceOverrides).length
                  ? "已自定义价格"
                  : "截图基准价 · " + catalog.gemMarketSnapshots.at(-1)?.sourceDate
            }}</small
          >
        </div>
        <button class="directory" @click="go('assets')">
          <Layers3 :size="18" />资产档案 <small>{{ planningData }}</small
          ><ChevronRight :size="16" />
        </button>
      </section>
    </div>
  </div>
</template>
<style scoped>
.headline,
header,
h2,
h3,
.foot,
.foot button,
header button,
.actions,
.hero,
.supplies,
.supplies span,
.balance span,
.baseline span,
.recent > div,
.import,
.interval,
.more,
.next button,
.directory {
  display: flex;
  align-items: center;
  gap: 8px;
}
.headline {
  gap: 20px;
}
.headline span {
  color: var(--muted);
  font-size: 14px;
  border-left: 1px solid #ced8d1;
  padding-left: 18px;
}
header,
.foot,
.recent > div {
  justify-content: space-between;
}
header {
  margin-bottom: 18px;
}
h2 svg,
h3 svg,
header button,
.foot button,
.plan-link {
  color: var(--accent);
}
header button,
.foot button,
.plan-link {
  font-size: 13px;
  gap: 4px;
  font-weight: 600;
}
.totals {
  border-radius: 19px;
  overflow: hidden;
  background: white;
  box-shadow: 0 4px 14px #14322f09;
}
.hero {
  background: linear-gradient(112deg, #123c36, #115449 54%, #146252);
  color: #fff;
  justify-content: space-between;
  gap: 28px;
  padding: 26px 32px;
}
.hero button,
.baseline,
.first {
  color: inherit;
  text-align: left;
  display: grid;
  gap: 5px;
}
.hero small,
.hero span {
  font-size: 14px;
  color: #c9e3db;
}
.hero svg {
  color: #f6da99;
}
.hero strong,
.hero b {
  font-size: 32px;
  line-height: 1.3;
  font-weight: 620;
  letter-spacing: -0.02em;
}
.hero strong {
  font-size: 41px;
  letter-spacing: -0.03em;
  color: #fff6df;
}
.hero b small,
.hero strong small {
  font-weight: 450;
  color: #d4e9e3;
  font-size: 14px;
}
.balance {
  min-width: 17%;
}
.balance > small,
.first small,
.baseline small,
.recent small {
  font-size: 12px;
}
.baseline b {
  font-size: 25px;
  font-weight: 620;
  margin: 3px 0;
}
.supplies {
  flex: 1;
  gap: 0;
  justify-content: space-evenly;
}
.supplies button {
  border-left: 1px solid #d4fdeb33;
  gap: 13px;
  padding: 1px 0 1px clamp(18px, 2.6vw, 45px);
  flex: 1;
}
.supplies span,
.balance span {
  white-space: nowrap;
}
.hero button:hover b,
.balance:hover strong {
  color: #ffe2a3;
}
.recent {
  width: 28%;
  padding: 13px 18px;
  background: #ffffff0c;
  border: 1px solid #b4ddd330;
  border-radius: 13px;
}
.recent span {
  font-size: 13px;
  color: white;
}
.recent .columns {
  align-items: end;
  gap: 8px;
  height: 75px;
  padding-top: 9px;
}
.recent button {
  display: flex;
  flex-flow: column;
  align-items: center;
  justify-content: flex-end;
  height: 100%;
  gap: 3px;
  flex: 1;
  min-width: 0;
}
.recent button small {
  font-size: 10px;
  white-space: nowrap;
}
.columns i {
  min-height: 3px;
  width: 62%;
  max-width: 25px;
  border-radius: 4px 4px 1px 1px;
  background: #80c4ae;
  max-height: 74%;
}
.columns button:last-child i,
.columns button:hover i {
  background: #f5d396;
}
.hero .import {
  display: flex;
  border: 1px solid #ecf5f069;
  padding: 11px 15px;
  border-radius: 10px;
  font-size: 14px;
  gap: 9px;
  background: #ffffff12;
}
.import:hover {
  background: #ffffff26;
}
.income {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  padding: 16px 0;
}
.income button {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 0 24px;
  text-align: left;
  border-left: 1px solid var(--line);
  font-size: 14px;
  flex-wrap: wrap;
}
.income button:first-child {
  border: 0;
}
.income small {
  margin-left: auto;
  color: var(--muted);
}
.interval {
  width: 100%;
  padding: 16px 30px;
  gap: 14px;
  font-size: 14px;
}
.interval svg,
.more {
  color: var(--accent);
}
.interval b {
  font-size: 17px;
}
.interval small,
.foot,
.account small,
.account > small,
.calendar p,
.next p,
.market p,
.directory small,
.prices small {
  color: var(--muted);
  font-size: 13px;
}
.more {
  margin-left: auto;
  font-size: 13px;
}
.split {
  display: grid;
  grid-template-columns: minmax(0, 1.72fr) minmax(360px, 1fr);
  gap: 20px;
}
.roster,
.goals {
  display: flex;
  flex-direction: column;
}
.view {
  display: flex;
  border-radius: 9px;
  background: var(--bg);
  padding: 3px;
}
.view button {
  color: var(--muted);
  padding: 4px 14px;
  border-radius: 7px;
}
.view button[aria-pressed="true"] {
  color: var(--accent);
  background: #fff;
  box-shadow: 0 1px 4px #12393120;
}
.row {
  display: grid;
  grid-template-columns: 1fr 1.6fr 1fr 1fr 0.95fr 16px;
  text-align: left;
  align-items: center;
  gap: 7px;
  padding: 0 12px;
}
.row.intro {
  grid-template-columns: 1fr 1.8fr 1.4fr 0.84fr 0.78fr 16px;
}
.head {
  background: var(--bg);
  border-radius: 8px;
  font-size: 13px;
  color: var(--muted);
  min-height: 37px;
}
.item {
  min-height: 61px;
  border-bottom: 1px solid #eaf0ed;
  font-weight: 550;
  flex: 1;
}
.account,
.silver {
  display: grid;
  gap: 3px;
}
.account > small {
  font-size: 11px;
  font-weight: 400;
  padding-left: 2px;
}
.silver b {
  font-size: 16px;
  font-weight: 650;
}
.silver small {
  color: var(--muted);
  font-weight: 400;
  font-size: 12px;
}
.silver i,
.silver em {
  display: block;
  height: 5px;
  background: #edf2ef;
  border-radius: 4px;
}
.silver i {
  width: 76%;
  max-width: 124px;
  margin: 2px 0;
}
.silver em {
  background: #449782;
}
.portraits {
  --portrait: 39px;
  display: flex;
}
.portraits :deep(.portrait) {
  box-shadow: 0 0 0 2px white;
}
.portraits :deep(.portrait + .portrait) {
  margin-left: -4px;
}
.foot {
  margin-top: 16px;
  flex-wrap: wrap;
}
.rings {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin: 6px 0 17px;
}
.goal {
  --shade: #178063;
  display: grid;
  justify-items: center;
  gap: 10px;
  font-size: 14px;
}
.goal:nth-child(2) {
  --shade: #4779ac;
}
.goal:nth-child(3) {
  --shade: #bd893c;
}
.ring {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  width: clamp(72px, 6.6vw, 93px);
  border-radius: 50%;
  background: conic-gradient(var(--shade) var(--progress), color-mix(in srgb, var(--shade) 12%, white) 0);
}
.ring strong {
  display: grid;
  grid-auto-flow: column;
  justify-content: center;
  align-items: baseline;
  align-content: center;
  width: calc(100% - 15px);
  aspect-ratio: 1;
  background: white;
  border-radius: 50%;
  font-size: 23px;
  letter-spacing: -0.015em;
}
.ring small {
  font-size: 13px;
}
.pace {
  font-size: 13px;
  background: #f6f7f3;
  color: #5c6b66;
  border-radius: 10px;
  padding: 11px 13px;
  margin-bottom: 17px;
}
.pace b {
  color: var(--ink);
}
.next {
  padding-top: 15px;
  border-top: 1px solid var(--line);
  margin-top: auto;
}
.next h3 {
  margin-bottom: 9px;
}
.next p {
  margin: 11px 0;
}
.advance {
  --portrait: 38px;
  width: 100%;
  text-align: left;
  font-size: 13px;
  padding: 6px 0;
  gap: 12px !important;
}
.advance > span:nth-child(2) {
  display: grid;
}
.advance small {
  font-size: 11px;
  color: var(--muted);
}
.advance .detail {
  margin-left: auto;
  color: var(--gold);
  max-width: 45%;
}
.prices {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 7px;
}
.prices span {
  display: grid;
  gap: 10px;
  padding: 15px 8px;
  text-align: center;
  background: var(--bg);
  border-radius: 10px;
}
.prices b {
  font-size: 19px;
}
.market p {
  margin-top: 17px;
}
.days {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
}
.days button {
  display: grid;
  justify-items: center;
  gap: 6px;
  color: var(--muted);
}
.days b {
  display: grid;
  place-items: center;
  width: 100%;
  height: 42px;
  border-radius: 10px;
  background: var(--bg);
  border: 1px solid transparent;
}
.days .saved b {
  color: white;
  background: var(--accent);
}
.days .today b {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px #85ab9c28;
}
.calendar p {
  margin: 14px 0;
}
.directory {
  width: 100%;
  border-top: 1px solid var(--line);
  padding-top: 16px;
  font-weight: 600;
  font-size: 14px;
}
.directory small {
  font-weight: 400;
  margin-left: auto;
}
@media (hover: hover) {
  .item:hover,
  .advance:hover,
  .interval:hover {
    background: #f5faf7;
  }
  .goal:hover,
  .directory:hover,
  .income button:hover {
    color: var(--accent);
  }
  .goal:hover .ring strong {
    background: #f5faf7;
  }
}
@media (max-width: 1100px) {
  .hero {
    gap: 16px;
    padding: 20px;
  }
  .recent {
    width: 30%;
    padding: 10px;
  }
  .recent .columns {
    gap: 3px;
  }
  .supplies button {
    padding-left: 16px;
  }
  .income button {
    gap: 6px;
  }
  .income small {
    width: 100%;
  }
  .split {
    grid-template-columns: minmax(0, 1.7fr) minmax(318px, 1fr);
    gap: 14px;
  }
  .row {
    padding: 0 6px;
  }
  .portraits {
    --portrait: 32px;
  }
}
@media (max-width: 960px) {
  .split {
    grid-template-columns: minmax(0, 1fr);
  }
  .recent {
    display: none;
  }
  .initial .hero {
    flex-wrap: wrap;
  }
  .initial .supplies {
    order: 2;
    min-width: 100%;
    margin-top: 4px;
  }
  .initial .supplies button:first-child {
    border: 0;
    padding-left: 0;
  }
  .initial .supplies button {
    gap: 4px;
  }
  .goals .rings {
    margin: 0 0 15px;
  }
}
@media (max-width: 760px) {
  .headline {
    width: 100%;
    justify-content: space-between;
    gap: 4px;
  }
  .headline span {
    border: 0;
    padding: 0;
    font-size: 12px;
  }
  .actions {
    width: 100%;
  }
  .actions .btn {
    flex: 1;
  }
  .actions .primary {
    flex: 1.5;
  }
  .hero {
    flex-direction: column;
    align-items: stretch;
    padding: 18px;
    gap: 17px;
  }
  .hero strong {
    font-size: 34px;
  }
  .hero b {
    font-size: 23px;
  }
  .hero small,
  .hero span,
  .hero b small {
    font-size: 12px;
  }
  .hero .balance {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
  }
  .balance strong {
    width: 100%;
    order: 3;
  }
  .balance > small {
    font-size: 11px;
  }
  .supplies button {
    gap: 5px;
    padding-left: 14px;
  }
  .supplies button:first-child {
    border: 0;
    padding-left: 0;
  }
  .initial .baseline b {
    font-size: 21px;
  }
  .initial .hero .import {
    order: 3;
    justify-content: center;
  }
  .supplies span {
    gap: 5px;
  }
  .initial .supplies svg {
    display: none;
  }
  .initial .supplies button {
    padding-left: 10px;
  }
  .hero .recent {
    display: block;
    width: 100%;
    background: none;
    padding: 11px 0 0;
    border: 0;
    border-radius: 0;
    border-top: 1px solid #ffffff20;
  }
  .recent .columns {
    height: 57px;
  }
  .columns i {
    max-height: 63%;
  }
  .recent button small {
    font-size: 10px;
  }
  .interval {
    padding: 12px 17px;
    flex-wrap: wrap;
    gap: 5px 8px;
    font-size: 13px;
  }
  .interval small {
    width: 100%;
    order: 3;
    font-size: 11px;
  }
  .interval b {
    font-size: 14px;
  }
  .more {
    font-size: 11px;
    gap: 2px;
  }
  .income {
    padding: 12px 0;
  }
  .income button {
    display: grid;
    gap: 4px;
    font-size: 12px;
    padding: 0 12px;
  }
  .income small {
    display: none;
  }
  .row {
    grid-template-columns: 1fr 1.28fr 0.83fr 0.84fr 0.7fr 12px;
    gap: 3px;
    font-size: 13px;
    padding: 0 2px;
  }
  .row.intro {
    grid-template-columns: 1fr 1.32fr 1fr 13px;
  }
  .intro > span:nth-child(4),
  .intro > span:nth-child(5) {
    display: none;
  }
  .row .silver b {
    font-size: 14px;
  }
  .row .silver small {
    font-size: 11px;
  }
  .head {
    font-size: 11px;
  }
  .item {
    min-height: 56px;
  }
  .account > small {
    display: none;
  }
  .portraits {
    --portrait: clamp(28px, 8.4vw, 40px);
  }
  .foot,
  .foot button {
    font-size: 12px;
  }
  header {
    margin-bottom: 15px;
  }
  .view button {
    padding: 4px 10px;
  }
  .prices {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .prices span {
    padding: 9px 2px;
    gap: 2px;
  }
  .ring strong {
    font-size: 20px;
  }
}
@media (max-width: 400px) {
  .row:not(.intro) {
    grid-template-columns: 1fr 1.3fr 0.9fr 0.9fr 12px;
  }
  .row:not(.intro) > span:nth-child(5) {
    display: none;
  }
  .interval > svg {
    display: none;
  }
  .ring {
    width: 66px;
  }
  .foot {
    font-size: 11px;
  }
  .foot button {
    font-size: 11px;
  }
}
.quotes {
  border-top: 1px solid var(--line);
  padding: 15px 0;
  margin-top: 15px;
}
.quotes header {
  margin-bottom: 10px;
}
.quotes .prices {
  grid-template-columns: repeat(3, 1fr);
  margin-bottom: 6px;
}
.quotes .prices span {
  gap: 0;
  padding: 6px;
  border-radius: 7px;
}
.quotes .prices b {
  font-size: 15px;
}
.quotes small {
  font-size: 12px;
}
.supplies b small,
.balance strong small {
  margin-inline-start: 4px;
}
@media (max-width: 760px) {
  .hero .supplies button {
    min-width: 0;
  }
  .recent .columns {
    min-height: 71px;
  }
  .recent button small {
    letter-spacing: -0.02em;
  }
}
</style>
