<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { accountIds, type AccountId } from "../../domain/types";
import { useBook } from "../context";
import { clock, fmt } from "../ledger/display";
import { latest } from "../ledger/engine";
import { types, inventoryDraft, entryTime, movementDraft, movements, validateAmounts } from "./draft";
import StockGrid from "./StockGrid.vue";
import MovementFields from "./MovementFields.vue";
import Modal from "../ui/Modal.vue";

const props = defineProps<{ mode: "inventory" | "record"; date: string; account?: AccountId }>();
const emit = defineEmits<{ close: [] }>();
const { book, today, commit } = useBook();
const stock = props.mode === "inventory";
const date = ref(props.date);
const time = ref("");
const notice = ref("");
const dirty = ref(false);
const busy = ref(false);
const prior = computed(() => latest(book.value, date.value));
const exists = computed(() => prior.value?.effectiveDate === date.value);
const originalTime = computed(() => (exists.value ? clock(prior.value!.recordedAt) : ""));
const accounts = ref(inventoryDraft());
const draft = ref(movementDraft(props.account ?? book.value.ui.recentAccount));
const total = computed(() =>
  accountIds.reduce((sum, id) => sum + Number(accounts.value[id].silverWan || 0), 0),
);

watch(
  date,
  () => {
    if (stock) {
      accounts.value = inventoryDraft(prior.value);
      dirty.value = false;
      time.value = originalTime.value;
    }
    notice.value = "";
  },
  { immediate: true },
);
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
  if (time.value || date.value === today.value) return "";
  return stock ? "默认盘点时间 23:59:59" : "默认发生时间 12:00";
});
const hint = computed(() => {
  if (!stock) return "";
  if (exists.value) return time.value === originalTime.value ? "" : "盘点时间已改动，请核对全部账号。";
  return prior.value ? "沿用 " + prior.value.effectiveDate + " 库存" : "";
});
async function saveStock(recordedAt: string) {
  for (const id of accountIds) validateAmounts(accounts.value[id], true);
  const isZero = accountIds.every((id) => !Object.values(accounts.value[id]).some(Boolean));
  if (isZero && !confirm("五个账号均为零库存，确认保存？")) return false;
  const snapshot = { effectiveDate: date.value, recordedAt, accounts: accounts.value };
  return commit((exists.value ? "更新" : "记录") + "库存 · " + date.value, (b) => {
    b.snapshots = [...b.snapshots.filter((s) => s.effectiveDate !== date.value), snapshot];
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
    const at = entryTime(date.value, time.value, today.value, stock, prior.value);
    const saved = stock ? await saveStock(at) : await saveMovement(at);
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
    :title="stock ? '五号库存' : '记一笔'"
    :width="stock ? 820 : 540"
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
      <div class="line">
        <label
          >{{ stock ? "盘点日期" : "发生日期"
          }}<input type="date" :value="date" :max="today" required @input.stop @change="changeDate"
        /></label>
        <label>
          {{ stock ? "盘点时间" : "发生时间" }} · 北京时间
          <input
            type="time"
            v-model="time"
            step="1"
            :title="!time && date === today ? '默认使用保存时间' : undefined"
          />
        </label>
      </div>
      <div v-if="hint || timing || (stock && exists && date === today)" class="hint muted">
        <span v-if="timing">{{ timing }}</span>
        <span v-if="hint">{{ hint }}</span>
        <button
          v-if="stock && exists && date === today"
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
      <StockGrid v-if="stock" v-model="accounts" />
      <MovementFields v-else v-model="draft" />
    </form>
    <template #footer>
      <span v-if="notice" class="negative" role="alert">{{ notice }}</span>
      <b v-else-if="stock" class="sum">合计 {{ fmt(total) }} 万</b>
      <small v-else-if="draft.type === 'income'" class="income-note muted"
        >收入仅作标记，不重复计入所得。</small
      >
      <button class="btn" @click="close">取消</button>
      <button class="btn primary" type="submit" form="edit-record" :disabled="busy">
        {{ stock ? "保存五号库存" : "保存" + types[draft.type] }}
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
@media (max-width: 660px) {
  .sum {
    font-size: 13px;
  }
  .line {
    gap: 9px;
  }
  input[type] {
    padding-inline: 6px;
  }
  form {
    gap: 13px;
  }
}
</style>
