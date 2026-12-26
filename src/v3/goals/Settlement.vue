<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { useBook } from "../context";
import { currentCatalog } from "../model";
import { formatGemLevel } from "../../domain/gems";
import Modal from "../Modal.vue";
import GemIcon from "./GemIcon.vue";
import Portrait from "../assets/Portrait.vue";
import Account from "../Account.vue";
import { amount, gemProgress } from "./engine";
import { settle, validateActual, type Actual, type Goal } from "./transactions";

const props = defineProps<{ goal: Goal }>();
const emit = defineEmits<{ close: [] }>();
const { book, today, commit } = useBook();
const beast = "task" in props.goal ? props.goal : undefined;
const gem = "item" in props.goal ? props.goal : undefined;
const busy = ref(false);
const sent = ref(false);
const dirty = ref(false);
const form = reactive<Actual>({
  date: today.value,
  time: "",
  note: "",
  complete: false,
  zero: false,
  dedicated: beast?.split.dedicatedEggs ?? 0,
  regular: beast?.split.regularEggs ?? 0,
  silver: beast && (beast.task.shardCount || (beast.task.eggCount && !beast.buy)) ? 0 : "",
  count: gem?.stepGap ?? "",
});
const shortage = computed(() => (beast?.task.eggCount ?? 0) - Number(form.dedicated) - Number(form.regular));
const zeroNeedsCheck = computed(
  () => !beast?.task.shardCount && (!beast?.task.eggCount || shortage.value > 0),
);
const validation = computed(() => validateActual(props.goal, form, today.value));
function close() {
  if (!busy.value && (!dirty.value || window.confirm("放弃未保存的养成进度？"))) emit("close");
}
const next = computed(() => {
  if (!gem || !form.count || !Number.isSafeInteger(form.count) || form.count < 0 || form.count > gem.gap)
    return;
  return gemProgress(currentCatalog(book.value), gem.item, form.count);
});
async function save() {
  if (busy.value) return;
  sent.value = true;
  if (validation.value) return;
  busy.value = true;
  try {
    if (await commit("已记录养成进度", (draft) => settle(draft, props.goal, { ...form }, today.value)))
      emit("close");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Modal :title="gem ? '记录宝石镶嵌' : '记录神兽养成'" @close="close">
    <form id="goal-actual" class="fields" @submit.prevent="save" @input="dirty = true">
      <div class="both summary">
        <template v-if="beast">
          <Portrait :asset="beast.pet" />
          <b><Account :id="beast.task.accountId" />{{ beast.label }} · #{{ beast.pet.sourceRecordId }}</b>
          <span>{{ beast.detail }}{{ beast.spent ? " · 已花 " + amount(beast.spent) + " 万" : "" }}</span>
        </template>
        <template v-if="gem">
          <Portrait :asset="gem.item" />
          <b
            ><Account :id="gem.item.accountId" />{{ gem.item.slot }} <GemIcon :name="gem.item.gem.name" />{{
              gem.item.gem.name
            }}</b
          >
          <span>{{ formatGemLevel(gem.item.gem.level) }} · 距目标还差 {{ amount(gem.gap) }} 颗</span>
        </template>
      </div>
      <label>发生日期<input v-model="form.date" type="date" :max="today" required /></label>
      <label>时间（可选）<input v-model="form.time" type="time" step="1" /></label>
      <small class="both muted">按北京时间记录。时间留空时，今天按保存时刻，补录按当天中午。</small>
      <template v-if="beast?.task.eggCount">
        <label
          >用掉专用蛋<input
            v-model.number="form.dedicated"
            type="number"
            min="0"
            :max="beast.task.eggCount"
            inputmode="numeric"
            required
        /></label>
        <label
          >用掉普通蛋<input
            v-model.number="form.regular"
            type="number"
            min="0"
            :max="beast.task.eggCount"
            inputmode="numeric"
            required
        /></label>
        <small v-if="shortage > 0" class="both shortage"
          >另补
          {{ shortage }}
          个蛋。只记实际补购支出，已单独记账的费用无需重复填写。</small
        >
      </template>
      <template v-if="gem">
        <label
          >本次镶嵌（颗）<input
            v-model.number="form.count"
            type="number"
            min="1"
            :max="gem.gap"
            inputmode="numeric"
            required
        /></label>
        <div v-if="next" class="preview">
          <span>镶嵌后 {{ formatGemLevel(next.level) }}</span
          ><small class="muted">参考价 {{ amount(Number(form.count) * gem.price) }} 银币</small>
        </div>
      </template>
      <label v-if="!beast?.task.shardCount" class="both">
        {{ beast?.task.eggCount ? "实际补购" : "实际支出" }}（万银子）
        <input
          v-model.number="form.silver"
          type="number"
          inputmode="decimal"
          min="0"
          step="0.0001"
          placeholder="填写实际花费，未支出填 0"
          required
          @input="form.zero = false"
        />
      </label>
      <label v-if="form.silver === 0 && zeroNeedsCheck" class="check both">
        <input v-model="form.zero" type="checkbox" />确认本次没有额外银子支出
      </label>
      <label v-if="beast?.task.actionKey === 'talisman'" class="check both">
        <input v-model="form.complete" type="checkbox" />护符已洗成（未勾选只记本次消耗）
      </label>
      <label class="both"
        >备注（可选）<input v-model="form.note" maxlength="80" placeholder="补充这次操作的情况"
      /></label>
      <small class="both muted">保存后写入统一流水，完成时同步更新资产记录。预算和参考价不会自动入账。</small>
      <span v-if="sent && validation" role="alert" class="both negative">{{ validation }}</span>
    </form>
    <template #footer>
      <button class="btn" :disabled="busy" @click="close">取消</button>
      <button class="btn primary" type="submit" form="goal-actual" :disabled="busy">确认记录</button>
    </template>
  </Modal>
</template>

<style scoped>
.fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 15px 16px;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.fields label,
.summary,
.preview {
  display: grid;
  gap: 7px;
  min-width: 0;
}
.fields input:not([type="checkbox"]) {
  width: 100%;
  min-width: 0;
}
.both {
  grid-column: 1/-1;
}
.summary {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 4px 14px;
  --portrait: 54px;
  --gem-size: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--line);
  color: var(--muted);
}
.summary .portrait {
  grid-row: 1/3;
}
.summary b,
.fields label.check {
  display: flex;
  align-items: center;
  gap: 8px;
}
.summary b {
  color: var(--ink);
  font-size: 16px;
  flex-wrap: wrap;
}
.fields label.check {
  padding: 10px 12px;
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--wash);
}
.fields label.check:has(input:checked) {
  background: var(--selected);
  box-shadow: inset 0 0 0 2px var(--select-line);
}
.check input {
  flex: none;
  width: 18px;
  height: 18px;
  accent-color: var(--blue);
}
.preview {
  align-self: end;
  background: var(--wash);
  font-weight: 600;
  gap: 3px;
  color: var(--blue);
  border-radius: var(--radius);
  padding: 10px 12px;
}
.preview small {
  font-weight: 400;
}
.fields small {
  font-size: 13px;
  line-height: 1.6;
}
.fields label:focus-within {
  color: var(--blue);
}
.shortage {
  color: var(--red);
}
.fields small:last-of-type {
  padding-top: 10px;
  border-top: 1px solid var(--line);
}
@media (max-width: 460px) {
  .fields {
    gap: 12px 8px;
    font-size: 13px;
  }
  .summary {
    gap: 6px 10px;
    --portrait: 44px;
  }
  .summary b {
    font-size: 15px;
  }
  .fields input {
    padding-inline: 7px;
  }
}
</style>
