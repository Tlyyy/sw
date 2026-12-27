<script setup lang="ts">
import { computed, ref } from "vue";
import { accountIds, type AccountId } from "../../domain/types";
import { formatGemLevel } from "../../domain/gems";
import { useBook } from "../context";
import GemStage from "./GemStage.vue";
import GemCharts from "./GemCharts.vue";
import Account from "../ui/Account.vue";
import Modal from "../ui/Modal.vue";
import { amount, gemDuration } from "./figures";
import { forecastDates, gemPeriods, gemTrend, minForecastDays, validForecastDate } from "./gemTrend";
import { shiftDay } from "../ledger/engine";

const props = defineProps<{ account: AccountId }>();
defineEmits<{ close: [] }>();
const { book, today } = useBook();
const selected = ref(props.account);
const views = ["图表", "按宝石种类", "按部位"] as const;
const view = ref<(typeof views)[number]>("图表");
const byType = computed(() => view.value === "按宝石种类");
const periodIndex = ref(0);
const target = ref("next");
const targets = ["next", "13", "14", "15"];
const periods = computed(() => gemPeriods(book.value, selected.value, today.value));
const period = computed(() => periods.value[periodIndex.value] ?? periods.value[0]);
const shortcuts = { month: "30 天", half: "半年", year: "1 年" } as const;
const preset = ref<keyof typeof shortcuts | null>("half");
const customDate = ref("");
const dates = computed(() => forecastDates(period.value.to));
const forecastDate = computed({
  get: () => preset.value ? dates.value[preset.value] : customDate.value,
  set: (date: string) => {
    customDate.value = date;
    preset.value = null;
  },
});
const canForecast = computed(() => period.value.days >= minForecastDays);
const invalidDate = computed(() => canForecast.value && !validForecastDate(period.value.to, forecastDate.value));
const stats = computed(() => gemTrend(book.value, selected.value, period.value, target.value, forecastDate.value));
const groups = computed(() =>
  byType.value
    ? stats.value.types
    : stats.value.pieces.map((row) => ({ name: row.item.slot, rows: [row], daily: row.daily })),
);
const advanced = computed(() =>
  stats.value.pieces
    .filter((r) => stats.value.horizon
      ? r.projected && r.projected.level !== r.item.gem.level
      : r.added !== null && r.added > 0 && r.prior.level !== r.item.gem.level)
    .map((r) => r.item.slot)
    .join("、"),
);
const fastest = computed(() => stats.value.fastest);

function select(id: AccountId) {
  selected.value = id;
  periodIndex.value = 0;
}
</script>

<template>
  <Modal title="宝石趋势" :width="1010" height="680px" @close="$emit('close')">
    <section class="trend" :aria-label="selected + ' 宝石趋势'">
      <div class="controls">
        <div class="accounts" role="group" aria-label="分析账号">
          <button v-for="id in accountIds" :key="id" :aria-pressed="id === selected" @click="select(id)">
            <Account :id avatar :size="27" />
          </button>
        </div>
        <select v-model="periodIndex" aria-label="对比区间">
          <option v-for="(p, i) in periods" :key="p.from + p.to" :value="i">
            {{ p.from }} 至 {{ p.from.slice(0, 4) === p.to.slice(0, 4) ? p.to.slice(5) : p.to }} ·
            {{ p.days }} 天
          </option>
        </select>
      </div>

      <div class="controls views">
        <div class="tabs" role="group" aria-label="分析方式">
          <button
            v-for="mode in views"
            :key="mode"
            :aria-pressed="view === mode"
            :class="{ active: view === mode }"
            @click="view = mode"
          >{{ mode }}</button>
        </div>
        <div v-if="canForecast" class="horizon">
          <span>预测至</span>
          <div class="tabs" role="group" aria-label="预测时长">
            <button
              v-for="(label, key) in shortcuts"
              :key="key"
              :aria-pressed="preset === key"
              :class="{ active: preset === key }"
              @click="preset = key"
            >{{ label }}</button>
          </div>
          <input
            v-model="forecastDate"
            type="date"
            aria-label="自选预测日期"
            :aria-invalid="invalidDate"
            :min="shiftDay(period.to, 1)"
            max="9999-12-31"
          />
        </div>
        <div class="tabs" role="group" aria-label="预测目标">
          <button
            v-for="id in targets"
            :key="id"
            :aria-pressed="target === id"
            :class="{ active: target === id }"
            @click="target = id"
          >
            {{ id === "next" ? "下一档" : id + " 段" }}
          </button>
        </div>
      </div>
      <p v-if="invalidDate" role="alert">请选择 {{ period.to }} 之后的日期</p>
      <div :key="view" class="results">
        <GemCharts v-if="view === '图表'" :key="selected" :report="stats" />
        <template v-else>
          <dl class="summary" aria-live="polite">
            <div>
              <dt>{{ stats.horizon ? stats.forecastLabel + "预计升档" : "本期升档" }}</dt>
              <dd>{{ advanced || "—" }}</dd>
            </div>
            <div>
              <dt>预计最先达标</dt>
              <dd v-if="fastest?.goal">
                {{ fastest.item.slot }} · {{ formatGemLevel(fastest.goal) }}
                <small>{{ gemDuration(fastest.eta) }}</small>
              </dd>
              <dd v-else>—</dd>
            </div>
          </dl>
          <table :class="{ compare: stats.columns.length === 2 }" :aria-label="byType ? '各类宝石趋势' : '各部位宝石趋势'">
            <thead>
              <tr>
                <th>{{ byType ? "宝石" : "部位" }}</th>
                <th>{{ byType ? "部位" : "宝石" }}</th>
                <th>上次段位</th>
                <th>当前段位</th>
                <th v-for="col in stats.columns" :key="col.date" :class="{ chosen: col.date === forecastDate }">
                  {{ col.label }}
                </th>
                <th>目标</th>
                <th>还差（颗）</th>
                <th>预计用时</th>
              </tr>
            </thead>
            <tbody v-for="g in groups" :key="g.name">
              <tr v-for="(r, index) in g.rows" :key="r.item.id">
                <td v-if="index === 0" class="group" :rowspan="g.rows.length">
                  <b>{{ g.name }}</b>
                  <small v-if="g.daily !== null">日均 {{ amount(g.daily) }} 颗</small>
                </td>
                <td class="label">{{ byType ? r.item.slot : r.item.gem.name }}</td>
                <td data-label="上次段位">
                  <GemStage :gem="r.prior.name === r.item.gem.name ? r.prior : null" />
                </td>
                <td data-label="当前段位" class="current"><GemStage :gem="r.item.gem" /></td>
                <td v-for="(col, i) in stats.columns" :key="col.date" :data-label="col.label" :class="{ chosen: col.date === forecastDate }">
                  <GemStage v-if="r.projections[i]" :gem="r.projections[i]" forecast />
                  <small v-else>{{ r.added === 0 ? "无增长" : "—" }}</small>
                </td>
                <td data-label="目标">{{ r.goal ? formatGemLevel(r.goal) : "—" }}</td>
                <td data-label="还差">{{ r.gap === null ? "—" : amount(r.gap) }}</td>
                <td data-label="预计用时" :class="{ soon: fastest?.item.id === r.item.id }">
                  {{ r.gap === 0 ? "已达标" : gemDuration(r.eta) }}
                </td>
              </tr>
            </tbody>
          </table>
        </template>
      </div>
    </section>
  </Modal>
</template>

<style scoped>
.trend {
  display: flex;
  flex-direction: column;
  height: 100%;
  gap: 16px;
  font-size: 14px;
}
.controls, .accounts, .horizon {
  display: flex;
  align-items: center;
  gap: 10px;
}
.controls {
  justify-content: space-between;
  flex-wrap: wrap;
}
.tabs button { font-size: 14px; }
.views .tabs button { padding-inline: 12px; }
.horizon { gap: 6px; font-size: 13px; color: var(--label); }
.horizon .tabs button { padding-inline: 9px; }
.horizon input[type=date] {
  width: 139px;
  min-height: 34px;
  height: 34px;
  padding: 4px 7px;
  font-size: 13px;
}
.horizon input[aria-invalid=true] { border-color: var(--red); }
[role=alert] { color: var(--red); text-align: center; font-size: 13px; }
.accounts button {
  display: grid;
  place-items: center;
  padding: 6px 11px;
  border-radius: 9px;
  border: 1px solid transparent;
}
.accounts button:hover { background: var(--wash); }
.accounts button[aria-pressed="true"] {
  color: var(--accent);
  background: var(--soft);
  border-color: var(--select-line);
}
.results {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow: auto;
  overscroll-behavior: contain;
}
.results > :not(table) { flex: none; }
.summary {
  display: grid;
  grid-template-columns: 1fr 1fr;
  border-radius: 10px;
  background: var(--wash);
  padding-block: 12px;
}
.summary div { padding-inline: 18px; }
.summary div + div { border-left: 1px solid var(--border); }
dt, small {
  font-size: 13px;
  font-weight: 400;
  color: var(--label);
}
dd {
  font-size: 17px;
  font-weight: 650;
  color: var(--active-text);
}
dd small { margin-left: 10px; }
table { flex: 1 0 auto; }
th, td {
  padding: 8px 10px;
  text-align: left;
  white-space: nowrap;
  font-size: 14px;
}
th { font-size: 13px; }
:is(th, td):nth-last-child(-n+2) { text-align: right; }
.group { border-bottom: none; }
.group small { display: block; font-size: 12px; color: var(--muted); }
.current, .soon { color: var(--active-text); }
.chosen { background: var(--soft); color: var(--active-text); }
.soon { font-weight: 700; }
tbody + tbody { border-top: 1px solid var(--border); }
@media (max-width: 960px) {
  .views .tabs button { padding-inline: 6px; font-size: 13px; }
  .views { gap: 6px; }
  .horizon > span { display: none; }
  .accounts { gap: 4px; }
  .accounts button { padding: 5px 7px; }
  td, th { font-size: 13px; padding: 8px 4px; }
}
@media (max-width: 800px) {
  .trend { gap: 12px; }
  .accounts, select { width: 100%; }
  .accounts button, .tabs button { flex: 1; padding: 4px; font-size: 13px; }
  .views > .tabs { min-width: 220px; }
  .horizon { order: 3; width: 100%; justify-content: space-between; }
  .horizon .tabs { flex: 1; }
  .horizon > span { display: inline; }
  .compare tr { grid-template-columns: repeat(4, 1fr); }
  .chosen { background: transparent; }
  .summary div { padding-inline: 12px; }
  dd { font-size: 15px; }
  dd small { display: block; margin: 0; }
  table, tbody { display: block; }
  thead { display: none; }
  tbody + tbody { border: 0; }
  tr {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px 6px;
    padding-block: 8px;
  }
  tr + tr { border-top: 1px solid var(--line); }
  td, :is(th, td):nth-last-child(-n+2) {
    border: 0;
    padding: 0;
    text-align: left;
  }
  .group, .label {
    grid-column: 1 / -1;
    font-size: 14px;
    font-weight: 650;
  }
  .group {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 8px;
    background: var(--wash);
    border-radius: 6px;
  }
  .label { color: var(--active-text); }
  td[data-label]::before {
    display: block;
    content: attr(data-label);
    font-size: 12px;
    font-weight: normal;
    color: var(--muted);
    margin-bottom: 2px;
  }
  td[data-label="目标"] { grid-column: 1; }
  td[data-label="还差"]::after { content: " 颗"; }
}
@media (max-width: 560px) {
  .views > .tabs { width: 100%; }
  .horizon > span { display: none; }
  .horizon .tabs button { padding-inline: 4px; }
  .horizon input[type=date] { width: 132px; }
  .views { gap: 6px; }
  .accounts :deep(.code) { flex-direction: column; gap: 2px; }
  .summary { padding-block: 8px; }
  .summary div { padding-inline: 8px; }
  dd { font-size: 14px; }
}
@media (max-width: 390px) {
  select { font-size: 13px; }
  .tabs { min-width: 0; }
  .tabs button { padding-inline: 5px; }
}
@media (max-height: 500px) {
  .trend { height: auto; }
  .results { overflow: visible; }
}
</style>
