<script setup lang="ts">
import { computed, ref } from "vue";
import GemStage from "./GemStage.vue";
import { formatGemLevel } from "../../domain/gems";
import { amount, gemDuration } from "./figures";
import type { gemTrend } from "./gemTrend";

const props = defineProps<{ report: ReturnType<typeof gemTrend> }>();
const choice = ref("");
const active = computed(() => props.report.types.find((t) => t.name === choice.value) ?? props.report.types[0]);
const stageCount = 15;
const colors: Record<string, string> = {
  黑宝石: "var(--blue)",
  神秘石: "var(--accent)",
  红玛瑙: "var(--ruby)",
  舍利子: "var(--amber)",
  月亮石: "var(--violet)",
  太阳石: "var(--sun)",
};
const palette = computed(() => {
  const first = colors[active.value.name] ?? "var(--accent)";
  return [first, ...Object.values(colors).filter((c) => c !== first)];
});
const value = (n: number | null) => n === null ? "—" : amount(n);
const date = (s: string) => s.slice(5).replace("-", "/");
type Piece = typeof props.report.pieces[number];
const predicted = (r: Piece) => r.projected ? formatGemLevel(r.projected.level) : r.added === 0 ? "无增长" : "—";
const split = computed(() => {
  const { total, rows } = active.value;
  // A correction can make a net change negative, which cannot be represented by a slice.
  if (total === null || total <= 0 || rows.some((r) => r.added === null || r.added < 0)) return null;
  let start = 0;
  return rows.map((r) => {
    const share = (r.added! / total) * 100;
    const stop = start + share;
    const slice = { share, range: start + "% " + stop + "%" };
    start = stop;
    return slice;
  });
});
const ring = computed(() => {
  if (!split.value) return "var(--track)";
  const stops = split.value.map((s, i) => palette.value[i] + " " + s.range);
  return "conic-gradient(" + stops.join(", ") + ")";
});
</script>

<template>
  <section class="charts" aria-label="宝石图表" :style="{ '--stone': palette[0] }">
    <figure class="ranking">
      <figcaption>
        <h3>当前段位<template v-if="report.horizon"> → {{ report.forecastLabel }}</template></h3>
        <small>每格 1 段</small>
      </figcaption>
      <div class="bars">
        <button
          v-for="g in report.types"
          :key="g.name"
          :aria-label="'查看' + g.name"
          :aria-description="g.rows.map((r) => r.item.slot + formatGemLevel(r.item.gem.level) + (report.horizon ? '，预计' + predicted(r) : '')).join('，')"
          :aria-pressed="active.name === g.name"
          :style="{ '--stone': colors[g.name] ?? 'var(--accent)' }"
          @click="choice = g.name"
        >
          <b>{{ g.name }}</b>
          <span class="series">
            <span v-for="r in g.rows" :key="r.item.id" class="rank">
              <span>{{ r.item.slot }}</span>
              <span class="steps" aria-hidden="true">
                <i v-for="n in stageCount" :key="n" :class="{
                  filled: n <= parseInt(r.item.gem.level, 10),
                  future: r.projected && n > parseInt(r.item.gem.level, 10) && n <= parseInt(r.projected.level, 10),
                }" />
              </span>
              <strong>{{ formatGemLevel(r.item.gem.level) }}</strong>
              <template v-if="report.horizon">
                <span class="arrow">→</span>
                <strong class="prediction" :class="{ upgraded: r.projected && r.projected.level !== r.item.gem.level }">
                  {{ predicted(r) }}
                </strong>
              </template>
            </span>
          </span>
        </button>
      </div>
    </figure>

    <figure class="allocation" aria-label="镶嵌去向" aria-live="polite">
      <figcaption>
        <h3>{{ active.name }} · 镶嵌去向</h3>
        <small>区间新增占比</small>
      </figcaption>
      <div class="breakdown">
        <div class="donut" :style="{ background: ring }">
          <div><strong>{{ active.name }}</strong><small v-if="active.daily !== null">日均 {{ value(active.daily) }} 颗</small></div>
        </div>
        <div class="key">
          <div v-for="(r, i) in active.rows" :key="r.item.id">
            <i :style="{ background: palette[i] }" />
            <span>{{ r.item.slot }}</span>
            <b>{{ formatGemLevel(r.item.gem.level) }}</b>
            <small v-if="split">{{ amount(Math.round(split[i].share * 10) / 10) }}%</small>
          </div>
        </div>
      </div>
    </figure>

    <figure class="history" aria-label="段位变化">
      <figcaption>
        <h3>{{ active.name }} · 段位变化</h3>
        <small>段内进度</small>
      </figcaption>
      <div class="timeline" :class="{ short: !report.horizon }">
        <div class="dates">
          <span>部位</span>
          <time :datetime="report.period.from">上次 {{ date(report.period.from) }}</time>
          <time :datetime="report.period.to">当前 {{ date(report.period.to) }}</time>
          <time v-if="report.horizon" :datetime="report.forecastDate">预计 {{ date(report.forecastDate) }}</time>
        </div>
        <div v-for="r in active.rows" :key="r.item.id" class="levels">
          <b>{{ r.item.slot }}</b>
          <GemStage :gem="r.prior.name === r.item.gem.name ? r.prior : null" />
          <GemStage :gem="r.item.gem" />
          <GemStage v-if="report.horizon" :gem="r.projected" forecast />
        </div>
      </div>
    </figure>

    <figure class="targets">
      <figcaption><h3>{{ active.name }} · 升档进度</h3><small>按各部位增速估算</small></figcaption>
      <div class="meters">
        <div v-for="r in active.rows" :key="r.item.id">
          <div class="slot">
            <b>{{ r.item.slot }}</b>
            <span>{{ formatGemLevel(r.item.gem.level) }}<template v-if="r.goal && r.gap"> → {{ formatGemLevel(r.goal) }}</template></span>
            <strong>{{ r.gap === 0 ? "已达标" : gemDuration(r.eta) }}</strong>
          </div>
          <div class="meter">
            <span class="rail" :role="r.percent === null ? undefined : 'meter'" :aria-label="r.item.slot" :aria-valuenow="r.percent ?? undefined">
              <i :style="{ width: (r.percent ?? 0) + '%' }" />
            </span>
            <small v-if="r.gap !== null">{{ r.gap ? "差 " + value(r.gap) + " 颗" : "100%" }}</small>
          </div>
        </div>
      </div>
    </figure>
  </section>
</template>

<style scoped>
.charts {
  --blue: #43648a;
  --ruby: #cb625e;
  --amber: #ba8129;
  --violet: #8471be;
  --sun: #d67937;
  display: grid;
  grid-template-columns: minmax(0, 1.38fr) minmax(0, 1fr);
  gap: 20px 0;
  font-variant-numeric: tabular-nums;
  border-top: 1px solid var(--line);
  padding-top: 16px;
}
@media (prefers-color-scheme: dark) {
  .charts {
    --blue: #88b3ef;
    --ruby: #f48e87;
    --amber: #e9b460;
    --violet: #b6a0f1;
    --sun: #ff9f53;
  }
}
figure {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-right: 24px;
}
figure:nth-child(even) {
  border-left: 1px solid var(--line);
  padding: 0 0 0 24px;
}
figcaption, .breakdown, .slot, .meter, .key > div {
  display: flex;
  align-items: center;
  gap: 8px;
}
figcaption, .breakdown {
  justify-content: space-between;
}
h3 {
  font: 700 16px/1.5 var(--font-display);
}
small {
  font-size: 13px;
  font-weight: 400;
  color: var(--muted);
}
.bars {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 206px;
}
.bars button, .rank, .steps {
  display: flex;
  align-items: center;
  gap: 12px;
}
.bars button {
  border-radius: 8px;
  padding: 0 10px;
  text-align: left;
}
.bars button:hover { background: var(--wash); }
.bars button[aria-pressed="true"] {
  background: color-mix(in srgb, var(--stone) 10%, var(--paper));
  box-shadow: inset 3px 0 var(--stone);
}
.bars button b { width: 3.5em; }
.series, .steps { flex: 1; }
.rank { min-height: 33px; }
.rank > span:first-child { font-size: 13px; color: var(--label); }
.rank strong { width: 5.8em; white-space: nowrap; font-weight: 600; }
.rank .arrow { color: var(--muted); margin-inline: -5px; }
.rank .upgraded { color: var(--active-text); font-weight: 700; }
.steps { gap: 2px; }
.steps i {
  flex: 1;
  background: var(--track);
  border-radius: 2px;
  height: 13px;
}
.steps i.filled { background: var(--stone); }
.steps i.future {
  background: repeating-linear-gradient(120deg, var(--stone) 0 2px, transparent 2px 4px),
    color-mix(in srgb, var(--stone) 15%, var(--paper));
}
.rail {
  display: flex;
  flex: 1;
  height: 14px;
  border-radius: 4px;
  background: var(--wash);
  overflow: hidden;
}
.rail i {
  background: var(--stone);
  border-radius: inherit;
}
.breakdown {
  flex: 1;
  gap: 18px;
}
.donut {
  flex: none;
  width: 45%;
  max-width: 165px;
  aspect-ratio: 1;
  padding: min(4.8%, 18px);
  border-radius: 50%;
}
.donut div {
  height: 100%;
  border-radius: 50%;
  background: var(--paper);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.donut strong { font-size: clamp(17px, 1.9vw, 22px); line-height: 1.35; }
.key {
  flex: 1;
  white-space: nowrap;
}
.key > div { padding-block: 11px; }
.key > div + div { border-top: 1px solid var(--line); }
.key b { margin-left: auto; }
.key small { min-width: 3.6em; text-align: right; }
.key i { width: 10px; height: 10px; border-radius: 3px; }
.timeline { display: grid; flex: 1; grid-template-rows: auto; grid-auto-rows: 1fr; }
.timeline > div {
  display: grid;
  grid-template-columns: 0.55fr repeat(3, 1fr);
  align-items: center;
  gap: 8px;
}
.timeline.short > div { grid-template-columns: 0.55fr repeat(2, 1fr); }
.dates {
  font-size: 13px;
  color: var(--label);
  background: var(--wash);
  padding-block: 5px;
  border-radius: 6px;
}
.timeline > div > :first-child { padding-left: 8px; }
.levels { min-height: 56px; }
.levels + .levels { border-top: 1px solid var(--line); }
.meters {
  display: flex;
  flex: 1;
  justify-content: center;
  flex-direction: column;
  gap: 20px;
}
.slot span { color: var(--label); font-size: 13px; }
.slot strong { margin-left: auto; color: var(--active-text); }
.meter { margin-top: 6px; }
.meter .rail { height: 8px; background: var(--track); }
.meter small { text-align: right; min-width: 5.4em; }
@media (max-width: 955px) {
  .rank { gap: 7px; }
  .rank strong { font-size: 13px; width: 5.5em; }
  .rank .arrow { margin-inline: -3px; }
  figure { padding-right: 14px; }
  figure:nth-child(even) { padding-left: 14px; }
  .charts { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); }
  .breakdown { gap: 10px; }
  .key > div { font-size: 13px; gap: 5px; }
}
@media (max-width: 800px) {
  .charts { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  figure, figure:nth-child(even) { padding: 0; border-left: 0; gap: 10px; }
  .charts figure + figure { border-top: 1px solid var(--line); padding-top: 14px; }
  .bars { min-height: 0; }
  .bars button { min-height: 40px; }
  .breakdown { justify-content: center; gap: 6%; }
  .key { max-width: 240px; }
  .donut { max-width: 132px; padding: min(4.5%, 14px); }
  .rank { min-height: 38px; }
  .steps i { height: 10px; }
  .meters { gap: 14px; }
}
@media (max-width: 480px) {
  .charts { font-size: 13px; }
  h3 { font-size: 15px; }
  small, .dates { font-size: 12px; }
  .bars button, .rank { gap: 6px; }
  .bars button { padding-inline: 8px 1px; }
  .rank strong { font-size: 12px; }
  .rank { gap: 4px; }
  .rank .arrow { margin-inline: -2px; }
  .steps { gap: 1px; }
  .timeline > div { grid-template-columns: 40px repeat(3, minmax(0,1fr)); gap: 3px; }
  .timeline > div > :first-child { padding-left: 3px; }
  .breakdown { gap: 4%; }
  .donut small { font-size: 11px; }
  .key > div { gap: 4px; }
  .key small { min-width: auto; }
  .donut { width: 41%; }
}
@media (max-width: 350px) {
  .key > div { font-size: 12px; }
  .slot span { font-size: 12px; }
  .key i { width: 7px; height: 7px; }
  .key small { min-width: auto; }
  .donut small { font-size: 10px; }
  .dates time { max-width: 4em; }
}
</style>
