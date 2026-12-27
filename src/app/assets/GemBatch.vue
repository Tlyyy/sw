<script setup lang="ts">
import { computed, ref } from "vue";
import { catalog } from "../../data/catalog";
import { formatGemLevel } from "../../domain/gems";
import { accountIds, type AccountId } from "../../domain/types";
import { useBook } from "../context";
import { currentCatalog, stamp, type AssetChange } from "../model";
import Account from "../ui/Account.vue";
import Modal from "../ui/Modal.vue";
import { diff } from "./archive";
import { adjustGem, changedGem, gemDraft, gemNames } from "./gemEdits";

const props = defineProps<{ account: AccountId }>();
const emit = defineEmits<{ close: []; saved: [account: AccountId] }>();
const { book, today, commit } = useBook();
const selected = ref(props.account);
const busy = ref(false);
const error = ref("");
const steps = new Map(catalog.gemUpgradeSteps.map((step) => [step.from, step]));

function load(account: AccountId) {
  return currentCatalog(book.value)
    .equipment.filter((item) => item.accountId === account)
    .map((item) => {
      const initial = gemDraft(item);
      return { item, initial, draft: { ...initial } };
    });
}
const rows = ref(load(selected.value));
const edited = computed(() =>
  rows.value.filter(({ initial, draft }) => Object.keys(diff(initial, draft)).length > 0),
);

function canLeave() {
  return (
    !busy.value && (!edited.value.length || window.confirm("放弃 " + selected.value + " 未保存的宝石修改？"))
  );
}
function select(id: AccountId) {
  if (id === selected.value || !canLeave()) return;
  selected.value = id;
  rows.value = load(id);
  error.value = "";
}
async function save() {
  if (busy.value || !edited.value.length) return;
  busy.value = true;
  error.value = "";
  try {
    const date = today.value;
    const at = stamp(date);
    const changes: AssetChange[] = [];
    for (const { item, draft } of edited.value) {
      try {
        const gem = changedGem(item, draft);
        if (gem)
          changes.push({
            id: crypto.randomUUID(),
            date,
            at,
            assetId: item.id,
            label: "更正宝石",
            equipment: { gem },
          });
      } catch (e) {
        throw new Error(item.slot + " · " + (e instanceof Error ? e.message : "请核对宝石信息。"));
      }
    }
    if (!changes.length) {
      emit("close");
      return;
    }
    const account = selected.value;
    const saved = await commit(account + " · 更正 " + changes.length + " 件装备的宝石", (book) => {
      const latest = currentCatalog(book).equipment;
      for (const { item } of edited.value) {
        const current = latest.find((gear) => gear.accountId === account && gear.id === item.id);
        if (
          !current ||
          JSON.stringify(current.gem) !== JSON.stringify(item.gem) ||
          current.effects.includes("易成长") !== item.effects.includes("易成长")
        ) {
          throw new Error(item.slot + "的宝石已更新，请重新打开后核对。");
        }
      }
      book.changes.push(...changes);
    });
    if (saved) {
      emit("saved", account);
      emit("close");
    } else error.value = "修改未保存，请核对最新档案。";
  } catch (e) {
    error.value = e instanceof Error ? e.message : "无法保存宝石修改。";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Modal title="批量改宝石" :width="1040" @close="canLeave() && emit('close')">
    <div class="accounts" role="group" aria-label="选择账号">
      <button
        v-for="id in accountIds"
        :key="id"
        :aria-pressed="selected === id"
        :disabled="busy"
        @click="select(id)"
      >
        <Account :id avatar :size="28" />
      </button>
    </div>
    <form id="edit-gems" @submit.prevent="save" @input="error = ''">
      <div class="row headings" aria-hidden="true">
        <span>装备</span><span>宝石</span><span>当前段位</span><span>镶嵌进度（颗）</span>
        <span>当前效果</span><span>下次提升</span>
      </div>
      <fieldset
        v-for="row in rows"
        :key="row.item.id"
        class="row"
        :class="{ edited: edited.includes(row) }"
        :disabled="busy"
        :aria-label="row.item.slot"
      >
        <div class="gear">
          <b>{{ row.item.slot }}</b
          ><small>{{ row.item.name }}</small>
        </div>
        <label
          ><span>宝石</span>
          <select
            v-model="row.draft.gemName"
            :aria-label="row.item.slot + ' 宝石'"
            @change="adjustGem(row.item, row.draft)"
          >
            <option v-for="name in gemNames" :key="name">{{ name }}</option>
          </select>
        </label>
        <label
          ><span>当前段位</span>
          <select
            v-model="row.draft.level"
            :aria-label="row.item.slot + ' 当前段位'"
            @change="adjustGem(row.item, row.draft)"
          >
            <option v-for="step in catalog.gemUpgradeSteps" :key="step.to" :value="step.to">
              {{ formatGemLevel(step.to) }}
            </option>
          </select>
        </label>
        <label v-if="steps.has(row.draft.level)" class="progress"
          ><span>镶嵌进度（颗）</span>
          <span class="quantity">
            <input
              v-model.number="row.draft.current"
              type="number"
              min="0"
              :max="steps.get(row.draft.level)?.cost"
              step="1"
              inputmode="numeric"
              required
              :aria-label="row.item.slot + ' 镶嵌进度'"
            />
            <span>/ {{ steps.get(row.draft.level)?.cost }}</span>
          </span>
        </label>
        <span v-else class="progress muted">已达收录上限</span>
        <label
          ><span>当前效果</span>
          <input
            v-model.trim="row.draft.effect"
            maxlength="48"
            :aria-label="row.item.slot + ' 当前效果'"
          />
        </label>
        <label v-if="steps.has(row.draft.level)"
          ><span>下次提升</span>
          <input
            v-model.trim="row.draft.gain"
            maxlength="48"
            :aria-label="row.item.slot + ' 下次提升'"
          />
        </label>
      </fieldset>
    </form>
    <template #footer>
      <span v-if="error" role="alert" class="negative">{{ error }}</span>
      <span v-else class="muted"
        >{{ selected }}<template v-if="edited.length"> · 已改 {{ edited.length }} 件</template></span
      >
      <button class="btn" :disabled="busy" @click="canLeave() && emit('close')">取消</button>
      <button class="btn primary" form="edit-gems" type="submit" :disabled="busy || !edited.length">
        保存修改
      </button>
    </template>
  </Modal>
</template>

<style scoped>
.accounts {
  display: flex;
  gap: 6px;
  margin-bottom: 16px;
}
.accounts button {
  border: 1px solid transparent;
  border-radius: 10px;
  padding: 6px 14px;
  display: grid;
  place-items: center;
}
.accounts button:hover {
  background: var(--wash);
}
.accounts [aria-pressed="true"] {
  color: var(--accent);
  border-color: var(--select-line);
  background: var(--soft);
}
.row {
  display: grid;
  grid-template-columns: 0.86fr 1fr 1.17fr 1.4fr 1.2fr 1.2fr;
  padding: 11px 12px;
  gap: 12px;
  align-items: center;
  min-width: 0;
  margin: 0;
  border: 0;
  border-bottom: 1px solid var(--line);
}
.headings {
  font-size: calc(1rem - 1px);
  color: var(--label);
  background: var(--tint);
  font-weight: 600;
  border-radius: 7px;
  border: 0;
}
.edited {
  background: var(--hover);
  box-shadow: inset 3px 0 var(--accent);
}
.gear {
  display: grid;
  gap: 2px;
}
.gear small,
.quantity span {
  color: var(--muted);
}
.gear small {
  font-size: 0.875rem;
}
label,
input,
select {
  width: 100%;
  min-width: 0;
}
label > span:first-child {
  display: none;
}
.quantity {
  display: flex;
  gap: 8px;
  align-items: center;
  white-space: nowrap;
}
.quantity span {
  font-size: 0.925rem;
  min-width: 3.5em;
}
.quantity input {
  text-align: right;
}
.negative,
span.muted {
  margin-right: auto;
}
@media (max-width: 970px) {
  .row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    padding: 16px 6px;
    gap: 10px;
  }
  .headings {
    display: none;
  }
  .gear {
    display: flex;
    gap: 10px;
    align-items: center;
    grid-column: 1/-1;
  }
  .progress {
    grid-column: 1/-1;
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .quantity {
    flex: 1;
    min-width: 0;
  }
  label > span:first-child {
    display: block;
    font-size: 13px;
    color: var(--label);
    margin-bottom: 4px;
  }
  .accounts {
    position: sticky;
    top: -15px;
    z-index: 1;
    background: var(--paper);
    padding-block: 6px;
    border-bottom: 1px solid var(--line);
    margin: -6px 0 0;
    gap: 2px;
  }
  .accounts button {
    flex: 1;
    min-width: 0;
    padding: 5px 0;
    font-size: 13px;
  }
  .accounts :deep(.code) {
    flex-direction: column;
    gap: 4px;
  }
  .row input,
  .row select {
    scroll-margin-top: 86px;
  }
}
</style>
