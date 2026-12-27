<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { formatGemLevel } from "../../domain/gems";
import { useBook } from "../context";
import Modal from "../ui/Modal.vue";
import type { Planning } from "./engine";
import { amount } from "./figures";

const props = defineProps<{ page: Planning }>();
const emit = defineEmits<{ close: []; saved: [level: string] }>();
const { book, commit } = useBook();
const busy = ref(false);
const original = book.value;
const mode = ref(original.forecast);
const level = ref(original.settings.gemPlan.targetLevel);
const options = [
  { key: "7", label: "近 7 天" },
  { key: "30", label: "近 30 天" },
  { key: "manual", label: "手动预算" },
] as const;
const settings = original.settings.settings;
const form = reactive({
  weeklyIncomeWan: original.settings.gemPlan.weeklyIncomeWan,
  weeklyDedicatedEggs: settings.weeklyDedicatedEggs,
  weeklyRegularEggs: settings.weeklyRegularEggs,
  weeklyInnerShards: settings.weeklyInnerShards,
  eggPriceWan: settings.eggPriceWan,
});
const accounts = computed(() =>
  props.page.accounts.map((a) => ({
    id: a.accountId,
    short: a.rates["7"],
    long: a.rates["30"],
    budget: mode.value === "manual" ? form.weeklyIncomeWan : a.rates[mode.value].weekly,
  })),
);
function applyEdits<T extends object>(draft: T, opened: T, edits: Partial<T>) {
  for (const key in edits) {
    const value = edits[key];
    if (value === undefined || value === opened[key]) continue;
    if (draft[key] !== opened[key] && draft[key] !== value)
      throw new Error("目标或预算已更新，请重新打开核对。");
    draft[key] = value;
  }
}
async function save() {
  if (busy.value) return;
  busy.value = true;
  try {
    const ok = await commit("已更新目标与预算", (draft) => {
      const { weeklyIncomeWan, ...other } = form;
      applyEdits(draft, original, { forecast: mode.value });
      applyEdits(draft.settings.gemPlan, original.settings.gemPlan, {
        targetLevel: level.value,
        weeklyIncomeWan,
      });
      applyEdits(draft.settings.settings, settings, other);
    });
    if (ok) emit("saved", book.value.settings.gemPlan.targetLevel);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Modal title="目标与预算" :width="640" @close="!busy && emit('close')">
    <form id="goal-budget" class="budget" @submit.prevent="save">
      <label
        >宝石目标段位
        <select v-model="level">
          <option v-for="value in page.levels" :key="value" :value="value">
            {{ formatGemLevel(value) }}
          </option>
        </select>
      </label>
      <label
        >普通蛋单价（万银子）<input
          v-model.number="form.eggPriceWan"
          type="number"
          inputmode="decimal"
          min="0.0001"
          step="0.0001"
          required
      /></label>
      <div class="both">
        <h3>周预算来源（万银子）</h3>
        <div class="tabs">
          <button
            v-for="o in options"
            :key="o.key"
            type="button"
            :class="{ active: o.key === mode }"
            :aria-pressed="o.key === mode"
            @click="mode = o.key"
          >
            {{ o.label }}
          </button>
        </div>
      </div>
      <label v-if="mode === 'manual'" class="both"
        >每号周预算（万银子）<input
          v-model.number="form.weeklyIncomeWan"
          min="0"
          type="number"
          inputmode="decimal"
          step="0.0001"
          required
      /></label>
      <div class="both rates" :data-mode="mode">
        <div class="rate muted">
          <span>账号</span><span>7 天所得</span><span>30 天所得</span><span>每周可用</span>
        </div>
        <div v-for="row in accounts" :key="row.id" class="rate">
          <b>{{ row.id }}</b>
          <span v-for="r in [row.short, row.long]" :key="r === row.short ? 7 : 30"
            >{{ r.income === null ? "—" : amount(r.income)
            }}<small v-if="r.days">计 {{ r.days }} 天</small></span
          >
          <b class="positive">{{ !Number.isFinite(row.budget) ? "—" : amount(row.budget!) }}</b>
        </div>
      </div>
      <small v-if="mode !== 'manual' && accounts.some((row) => row.budget !== null)" class="both muted">
        按已核算天数折算周预算，负数按 0 计。
      </small>
      <div class="both"><h3>每号每周预计获得</h3></div>
      <div class="both expected">
        <label
          >专用蛋（个）<input
            v-model.number="form.weeklyDedicatedEggs"
            type="number"
            min="0"
            step="0.01"
            inputmode="decimal"
            required
        /></label>
        <label
          >普通蛋（个）<input
            v-model.number="form.weeklyRegularEggs"
            type="number"
            min="0"
            step="0.01"
            inputmode="decimal"
            required
        /></label>
        <label
          >内丹碎片（片）<input
            v-model.number="form.weeklyInnerShards"
            type="number"
            min="0"
            step="1"
            inputmode="numeric"
            required
        /></label>
      </div>
    </form>
    <template #footer>
      <button class="btn" :disabled="busy" @click="emit('close')">取消</button>
      <button class="btn primary" form="goal-budget" type="submit" :disabled="busy">保存预算</button>
    </template>
  </Modal>
</template>

<style scoped>
.budget,
.expected {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 15px 16px;
  font-size: 14px;
}
.budget label {
  display: grid;
  gap: 7px;
  min-width: 0;
}
.budget label:focus-within {
  color: var(--accent);
}
.budget input,
.budget select {
  width: 100%;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.both {
  grid-column: 1/-1;
}
.budget h3 {
  font-size: 16px;
  line-height: 1.5;
}
.tabs {
  display: flex;
  margin-top: 10px;
}
.tabs button {
  flex: 1;
}
.budget small {
  font-size: 13px;
  line-height: 1.55;
}
.rates {
  font-variant-numeric: tabular-nums;
}
.rate {
  display: grid;
  grid-template-columns: 0.81fr 1.2fr 1.2fr 0.86fr;
  text-align: right;
  align-items: stretch;
  border-bottom: 1px solid var(--line);
}
.rate.muted {
  font-size: 12px;
  color: var(--muted);
  background: var(--wash);
}
.rate > * {
  min-width: 0;
  overflow-wrap: anywhere;
  padding: 8px 10px;
}
.rate > :first-child {
  text-align: left;
}
.rate > :last-child {
  font-weight: 600;
  color: var(--ink);
}
.rate small {
  font-size: 11px;
  color: var(--muted);
  margin-left: 6px;
}
.rates[data-mode="7"] .rate > :nth-child(2),
.rates[data-mode="30"] .rate > :nth-child(3) {
  color: var(--accent);
  background: var(--soft);
}
.expected {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
@media (max-width: 540px) {
  .budget,
  .expected {
    font-size: 13px;
    column-gap: 8px;
  }
  .expected label {
    font-size: 12px;
  }
  .rate > * {
    padding: 7px 4px;
  }

  .rate small {
    display: block;
    margin: 0;
  }
  .rate {
    font-size: 13px;
  }
  .tabs button {
    padding-inline: 5px;
  }
}
</style>
