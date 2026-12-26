<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { formatGemLevel } from "../../domain/gems";
import { useBook } from "../context";
import Account from "../Account.vue";
import Modal from "../Modal.vue";
import { amount, type plan } from "./engine";

const props = defineProps<{ page: ReturnType<typeof plan> }>();
const emit = defineEmits<{ close: []; saved: [level: string] }>();
const { book, commit } = useBook();
const busy = ref(false);
const mode = ref(book.value.forecast);
const level = ref(props.page.target);
const options = [
  { key: "7", label: "近 7 天" },
  { key: "30", label: "近 30 天" },
  { key: "manual", label: "手动预算" },
] as const;
const settings = book.value.settings.settings;
const form = reactive({
  weeklyIncomeWan: book.value.settings.gemPlan.weeklyIncomeWan,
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
async function save() {
  if (busy.value) return;
  busy.value = true;
  try {
    const ok = await commit("已更新目标与预算", (draft) => {
      const { weeklyIncomeWan, ...other } = form;
      draft.forecast = mode.value;
      draft.settings.gemPlan = { targetLevel: level.value, weeklyIncomeWan };
      Object.assign(draft.settings.settings, other);
    });
    if (ok) emit("saved", level.value);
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
        <h3>每号每周可投入多少</h3>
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
          <span>账号</span><span>7 天所得</span><span>30 天所得</span><span>周预算</span>
        </div>
        <div v-for="row in accounts" :key="row.id" class="rate">
          <Account :id="row.id" />
          <span v-for="r in [row.short, row.long]" :key="r === row.short ? 7 : 30"
            >{{ r.income === null ? "—" : amount(r.income) }}<small v-if="r.days">{{ r.days }} 天</small></span
          >
          <b class="positive">{{ !Number.isFinite(row.budget) ? "—" : amount(row.budget!) }}</b>
        </div>
      </div>
      <small class="both muted"
        >单位为万银子。实际所得按已核算天数折算一周，负数按 0
        投入。缺记录时保留空值。每号预算优先用于神兽，余款用于宝石。</small
      >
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
.budget {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.budget label {
  display: grid;
  gap: 8px;
  font-size: 14px;
  min-width: 0;
}
.budget input,
.budget select {
  width: 100%;
  min-width: 0;
}
.both {
  grid-column: 1/-1;
}
.tabs {
  margin-top: 12px;
}
.budget small {
  font-size: 13px;
  line-height: 1.55;
}
.rate {
  display: grid;
  grid-template-columns: 0.65fr repeat(3, 1fr);
  gap: 6px;
  padding: 9px 0;
  align-items: center;
  border-bottom: 1px solid var(--line);
  font-size: 14px;
}
.rate > * {
  min-width: 0;
  overflow-wrap: anywhere;
}
.rate small {
  font-size: 12px;
  color: var(--muted);
  margin-left: 6px;
}
.expected {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.budget .tabs {
  display: flex;
  width: 100%;
}
.tabs button {
  flex: 1;
}
.rates {
  border-radius: 12px;
  border: 1px solid var(--line);
  overflow: hidden;
  font-variant-numeric: tabular-nums;
}
.rate {
  padding: 10px 12px;
  grid-template-columns: 0.86fr repeat(3, 1fr);
  text-align: right;
}
.rate.muted {
  background: var(--bg);
  font-size: 12px;
}
.rate:last-child {
  border: 0;
}
.rate > :first-child {
  text-align: left;
}
.rate > :last-child {
  color: var(--accent);
}
.rates[data-mode="7"] .rate > :nth-child(2),
.rates[data-mode="30"] .rate > :nth-child(3) {
  color: var(--accent);
  font-weight: 650;
}
@media (max-width: 540px) {
  .rate {
    padding-inline: 7px;
  }
  .rate .code {
    gap: 4px;
  }
  .expected {
    gap: 6px;
  }
  .expected label {
    font-size: 12px;
  }
  .rate small {
    display: block;
    margin: 0;
  }
  .rate {
    font-size: 13px;
  }
  .budget label {
    font-size: 13px;
  }
  .tabs {
    display: flex;
  }
  .tabs button {
    flex: 1;
    padding-inline: 4px;
  }
}
</style>
