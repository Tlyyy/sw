<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import { accountIds, type AccountId, type InventoryDay } from "../../domain/types";
import { accountTime, updateInventory } from "../../domain/inventory";
import { useBook } from "../context";
import { clock, fmt } from "../ledger/display";
import { latest } from "../ledger/engine";
import {
  types,
  stockDraft,
  stockSourceChanged,
  entryTime,
  movementDraft,
  movements,
  validateAmounts,
} from "./draft";
import StockGrid from "./StockGrid.vue";
import ResourceInputs from "./ResourceInputs.vue";
import MovementFields from "./MovementFields.vue";
import Modal from "../ui/Modal.vue";

const props = defineProps<{ mode: "inventory" | "record"; date: string; account?: AccountId }>();
const emit = defineEmits<{ close: [] }>();
const { book, today, commit } = useBook();
const stock = props.mode === "inventory";
const single = stock ? props.account : undefined;
const date = ref(props.date);
const time = ref("");
const notice = ref("");
const dirty = ref(false);
const busy = ref(false);
// Revisions are immutable. Keep the form and its time controls on the same
// revision even if a newer cloud copy arrives while the user is typing.
const opened = shallowRef<InventoryDay[]>([]);
const prior = computed(() => latest({ snapshots: opened.value }, date.value, single));
const exists = computed(() => prior.value?.effectiveDate === date.value);
const originalTime = computed(() => {
  const day = prior.value;
  if (!day || !exists.value) return "";
  if (single) return clock(accountTime(day, single)!);
  return day.accountTimes ? "" : clock(day.recordedAt);
});
const sheet = ref(stockDraft([], date.value, single));
const draft = ref(movementDraft(props.account ?? book.value.ui.recentAccount));
const total = computed(() =>
  sheet.value.selected.reduce((sum, id) => sum + Number(sheet.value.balances[id].silverWan || 0), 0),
);
const stockLabel = computed(() => {
  const ids = sheet.value.selected;
  if (ids.length === 1) return ids[0] + " 库存";
  return ids.length === accountIds.length ? "五号库存" : "所选库存";
});

watch(
  date,
  () => {
    if (stock) {
      opened.value = book.value.snapshots;
      sheet.value = stockDraft(opened.value, date.value, single);
      dirty.value = false;
      time.value = originalTime.value;
    }
    notice.value = "";
  },
  { immediate: true },
);
function toggleTimes() {
  const state = sheet.value;
  if (!state.separate) {
    for (const id of accountIds) state.times[id] = time.value;
  } else {
    const stamps = new Set(state.selected.map((id) => state.times[id]));
    if (stamps.size > 1 && !confirm("统一设置会替换所选账号的盘点时间，继续吗？")) return;
    time.value = stamps.size === 1 ? [...stamps][0] : "";
  }
  state.separate = !state.separate;
  dirty.value = true;
}
function changeDate(event: Event) {
  const input = event.target as HTMLInputElement;
  if (stock && dirty.value && !confirm("切换日期将放弃尚未保存的库存输入，继续吗？"))
    input.value = date.value;
  else date.value = input.value;
}
function close() {
  if (!busy.value && (!dirty.value || confirm("放弃未保存的输入？"))) emit("close");
}
const timing = computed(() => {
  if (sheet.value.separate) return "";
  if (time.value || date.value === today.value) return "";
  return stock ? "默认盘点时间 23:59:59" : "默认发生时间 12:00";
});
const hint = computed(() => {
  if (!single || !prior.value || exists.value) return "";
  return "上次盘点 " + prior.value.effectiveDate + " " + clock(accountTime(prior.value, single)!);
});
async function saveStock() {
  const { balances, selected, times, separate } = sheet.value;
  const effectiveDate = date.value;
  const baseline = opened.value;
  const day = exists.value ? prior.value : undefined;
  // A common blank time means one save instant. Individual corrections retain
  // the original milliseconds, even when the time input only displays seconds.
  const defaultAt = entryTime(effectiveDate, "", today.value, true);
  const updates = selected.map((id) => {
    const balance = balances[id];
    validateAmounts(balance, true);
    const recordedAt = day && accountTime(day, id);
    const input = separate ? times[id] : time.value;
    const at = input
      ? entryTime(
          effectiveDate,
          input,
          today.value,
          true,
          recordedAt ? { effectiveDate, recordedAt } : undefined,
        )
      : defaultAt;
    return { id, balance: { ...balance }, at };
  });
  if (
    selected.length === accountIds.length &&
    updates.every(({ balance }) => !Object.values(balance).some(Boolean)) &&
    !confirm("五个账号均为零库存，确认保存？")
  )
    return false;
  const verb = exists.value ? "更新" : "记录";
  return commit(verb + " " + stockLabel.value + " · " + effectiveDate, (b) => {
    for (const { id } of updates) {
      if (stockSourceChanged(baseline, b.snapshots, effectiveDate, id)) {
        notice.value = id + " 的库存已更新。输入仍保留，请记下修改后重新打开核对。";
        throw new Error(notice.value);
      }
    }
    b.snapshots = updateInventory(b.snapshots, effectiveDate, updates);
  });
}
async function saveMovement(at: string) {
  const entries = movements(draft.value, date.value, at);
  const { account, type } = draft.value;
  return commit(account + " · " + types[type], (b) => {
    b.entries.push(...entries);
    b.ui.recentAccount = account;
  });
}
async function save() {
  if (busy.value) return;
  busy.value = true;
  try {
    const saved = stock
      ? await saveStock()
      : await saveMovement(entryTime(date.value, time.value, today.value, false));
    if (saved) emit("close");
  } catch (e) {
    notice.value = e instanceof Error ? e.message : "请检查输入";
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Modal
    :title="stock ? (single ? single + ' 库存' : '五号库存') : '记一笔'"
    :width="stock && !single ? 920 : 540"
    :height="stock ? undefined : 'clamp(640px, 43rem, 780px)'"
    @close="close"
  >
    <form id="edit-record" @input="dirty = true" @submit.prevent="save">
      <div v-if="!stock" class="tabs">
        <button
          v-for="(name, key) in types"
          :key
          type="button"
          :class="{ active: draft.type === key }"
          :aria-pressed="draft.type === key"
          @click="
            draft.type = key;
            notice = '';
          "
        >
          {{ name }}
        </button>
      </div>
      <div class="line" :class="{ batch: stock && !single }">
        <label
          >{{ stock ? "盘点日期" : "发生日期"
          }}<input type="date" :value="date" :max="today" required @input.stop @change="changeDate"
        /></label>
        <label v-if="!sheet.separate">
          {{ stock ? "盘点时间" : "发生时间" }} · 北京时间
          <input
            type="time"
            v-model="time"
            step="1"
            :title="!time && date === today ? '默认使用保存时间' : undefined"
          />
        </label>
        <span v-else class="muted separate">各号盘点时间 · 北京时间</span>
        <button v-if="stock && !single" type="button" class="text-action switch" @click="toggleTimes">
          {{ sheet.separate ? "统一设置时间" : "分别设置时间" }}
        </button>
      </div>
      <div v-if="hint || timing || (originalTime && !sheet.separate && date === today)" class="hint muted">
        <span v-if="timing">{{ timing }}</span>
        <span v-if="hint">{{ hint }}</span>
        <button
          v-if="originalTime && !sheet.separate && date === today"
          type="button"
          class="text-action"
          @click="
            time = time ? '' : originalTime;
            dirty = true;
          "
        >
          {{ time ? "按保存时刻重新盘点" : "保留原盘点时间" }}
        </button>
      </div>
      <div v-if="single" class="line">
        <ResourceInputs v-model="sheet.balances[single]" :account="single" />
      </div>
      <StockGrid v-else-if="stock" v-model="sheet" />
      <MovementFields v-else v-model="draft" />
    </form>
    <template #footer>
      <span v-if="notice" class="negative" role="alert">{{ notice }}</span>
      <b v-else-if="stock && !single" class="sum">合计 {{ fmt(total) }} 万</b>
      <small v-else-if="!stock && draft.type === 'income'" class="income-note muted"
        >收入仅作标记，不重复计入所得。</small
      >
      <button class="btn" @click="close">取消</button>
      <button
        class="btn primary"
        type="submit"
        form="edit-record"
        :disabled="busy || (stock && !sheet.selected.length)"
      >
        {{
          stock ? (sheet.selected.length === 1 ? "保存 " : "保存") + stockLabel : "保存" + types[draft.type]
        }}
      </button>
    </template>
  </Modal>
</template>
<style scoped>
form {
  display: grid;
  gap: 15px;
}
.tabs button {
  flex: 1;
  font-weight: 600;
  padding-inline: 6px;
}
label {
  display: grid;
  gap: 6px;
  min-width: 0;
}
.line {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 13px;
}
.batch {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  align-items: end;
}
.switch,
.separate {
  font-size: 13px;
  padding-block: 9px;
}
input {
  min-width: 0;
  width: 100%;
}
.hint {
  font-size: 13px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 14px;
  margin-top: -5px;
}
.hint button {
  margin-left: auto;
}
.sum {
  margin-right: auto;
  font-size: 16px;
}
.negative {
  flex: 1;
  min-width: 124px;
}
.income-note {
  flex: 1;
  min-width: 0;
  font-size: 13px;
}
@media (max-width: 760px) {
  .sum {
    font-size: 13px;
  }
  .line {
    gap: 9px;
  }
  .batch {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .switch {
    grid-column: 1/-1;
    justify-self: end;
    padding-block: 2px;
  }
  input[type] {
    padding-inline: 6px;
  }
  form {
    gap: 13px;
  }
}
</style>
