<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { accountIds, type AccountId, type InventorySnapshot, type InventoryBalance } from "../domain/types";
import { isDateKey } from "../domain/inventory";
import type { AccountingEntry } from "../domain/accounting";
import { useBook } from "./context";
import { stamp } from "./model";
import { clock } from "./ledger/display";
import { latest } from "./ledger/engine";
import Account from "./Account.vue";
import Portrait from "./assets/Portrait.vue";
import { accounts } from "./accounts";
import Modal from "./Modal.vue";

const props = defineProps<{ mode: "inventory" | "record"; date: string; account?: AccountId }>();
const emit = defineEmits<{ close: [] }>();
const { book, today, commit } = useBook();
const date = ref(props.date),
  time = ref(""),
  notice = ref(""),
  dirty = ref(false),
  busy = ref(false);
const account = ref<AccountId>(props.account || book.value.ui.recentAccount);
const destination = ref<AccountId>(accountIds.find((id) => id !== account.value)!);
const fields = [
  ["silverWan", "银子（万）"],
  ["dedicatedEggs", "专用蛋"],
  ["regularEggs", "普通蛋"],
  ["innerShardCount", "内丹碎片"],
] as const;
const types = { expense: "支出", income: "收入", transfer: "转账", adjust: "调整" };
const type = ref<keyof typeof types>("expense");
const decrease = ref(false),
  note = ref("");
const isStock = props.mode === "inventory";
const balances = ref<InventorySnapshot["accounts"]>({} as InventorySnapshot["accounts"]);
const resource = ref<InventoryBalance>({ silverWan: 0, dedicatedEggs: 0, regularEggs: 0, innerShardCount: 0 });
const prior = computed(() => latest(book.value, date.value));
const exists = computed(() => prior.value?.effectiveDate === date.value);
const cost = computed(() => accountIds.reduce((n, id) => n + Number(balances.value[id]?.silverWan || 0), 0));
function ifChanged(e: Event) {
  if ((e.target as Element).getAttribute("type") !== "date") dirty.value = true;
}
function changeDate(e: Event) {
  const target = e.target as HTMLInputElement;
  if (isStock && dirty.value && !window.confirm("切换日期将放弃尚未保存的库存输入，继续吗？")) {
    target.value = date.value;
    return;
  }
  date.value = target.value;
}
watch(
  date,
  () => {
    if (isStock) {
      const source = prior.value?.accounts;
      balances.value = Object.fromEntries(
        accountIds.map((id) => [
          id,
          source ? { ...source[id] } : { silverWan: 0, dedicatedEggs: 0, regularEggs: 0, innerShardCount: 0 },
        ]),
      ) as InventorySnapshot["accounts"];
      dirty.value = false;
    }
    // A correction to one balance must not advance all five cutoffs.
    time.value = isStock && exists.value ? clock(prior.value!.recordedAt) : "";
    notice.value = "";
  },
  { immediate: true },
);
watch(account, () => {
  if (destination.value === account.value) destination.value = accountIds.find((id) => id !== account.value)!;
});
function check(b: InventoryBalance) {
  for (const [key] of fields) {
    const val = b[key];
    if (val === null && key === "innerShardCount" && isStock) continue;
    if (
      typeof val !== "number" ||
      !Number.isFinite(val) ||
      val < 0 ||
      (key !== "silverWan" && !Number.isSafeInteger(val))
    )
      throw new Error("请检查数量，物品数量须为非负整数，空白项请填写 0");
  }
}
function close() {
  if (busy.value) return;
  if (!dirty.value || window.confirm("放弃未保存的输入？")) emit("close");
}
async function save() {
  if (busy.value) return;
  busy.value = true;
  try {
    if (!isDateKey(date.value) || date.value > today.value) throw new Error("请选择今天或之前的日期");
    const sameMoment = isStock && exists.value && time.value === clock(prior.value!.recordedAt);
    const at = sameMoment
      ? prior.value!.recordedAt
      : stamp(date.value, time.value || (date.value !== today.value && isStock ? "23:59:59" : undefined));
    if (Date.parse(at) > Date.now()) throw new Error("记录时间不能晚于当前时间");
    let ok = false;
    if (isStock) {
      for (const id of accountIds) check(balances.value[id]);
      const snapshot = { effectiveDate: date.value, recordedAt: at, accounts: balances.value };
      if (
        !prior.value &&
        !cost.value &&
        accountIds.every((id) => !Object.values(balances.value[id]).some(Boolean)) &&
        !window.confirm("五个账号均为零库存，确认保存？")
      )
        return;
      ok = await commit((exists.value ? "更新" : "记录") + "库存 · " + date.value, (b) => {
        b.snapshots = [...b.snapshots.filter((p) => p.effectiveDate !== date.value), snapshot];
      });
    } else {
      const r = resource.value;
      check(r);
      if (!Object.values(r).some(Boolean)) throw new Error("请至少填写一种资源的数量");
      const transfer = type.value === "transfer";
      if (transfer && destination.value === account.value) throw new Error("请选择不同的账号");
      const groupId = transfer ? crypto.randomUUID() : undefined;
      const entries: AccountingEntry[] = [];
      const add = (accountId: AccountId, kind: AccountingEntry["legs"][number]["kind"]) => {
        entries.push({
          id: crypto.randomUUID(),
          accountId,
          effectiveDate: date.value,
          recordedAt: new Date().toISOString(),
          occurredAt: at,
          note: note.value.trim() || types[type.value],
          status: "confirmed",
          source: type.value,
          groupId,
          legs: [
            {
              kind,
              resources: {
                silverWan: r.silverWan,
                dedicatedEggs: r.dedicatedEggs,
                regularEggs: r.regularEggs,
                innerShards: r.innerShardCount,
              },
            },
          ],
        });
      };
      if (transfer) {
        add(account.value, "transfer-out");
        add(destination.value, "transfer-in");
      } else
        add(
          account.value,
          type.value === "expense"
            ? "expense"
            : type.value === "adjust" && decrease.value
              ? "adjustment-decrease"
              : "adjustment-increase",
        );
      ok = await commit(account.value + " · " + types[type.value], (b) => {
        b.entries.push(...entries);
        b.ui.recentAccount = account.value;
      });
    }
    if (ok) emit("close");
  } catch (e) {
    notice.value = e instanceof Error ? e.message : "请检查输入";
  } finally {
    busy.value = false;
  }
}
function select(e: Event) {
  (e.target as HTMLInputElement).select();
}
</script>

<template>
  <Modal :title="isStock ? '五号库存' : '记一笔'" :width="isStock ? 820 : 560" @close="close">
    <form id="edit-record" @submit.prevent="save" @input="ifChanged">
      <div v-if="!isStock" class="tabs">
        <button
          v-for="(name, key) in types"
          :key="key"
          type="button"
          :class="{ active: type === key }"
          @click="type = key"
        >
          {{ name }}
        </button>
      </div>
      <div class="line">
        <label
          >{{ isStock ? "盘点日期" : "发生日期"
          }}<input type="date" :value="date" :max="today" required @change="changeDate"
        /></label>
        <label
          >{{ isStock ? "盘点时间" : "发生时间" }} · 北京时间<input
            v-model="time"
            type="time"
            step="1"
            placeholder="时:分:秒"
            @focus="select"
        /></label>
      </div>
      <div v-if="isStock && exists && date === today" class="cutoff">
        <small>{{
          time === clock(prior!.recordedAt)
            ? "更正余额会保留原盘点时间。"
            : "盘点时间已改动，请核对五个账号的最新余额。"
        }}</small>
        <button type="button" class="btn small" @click="time = time ? '' : clock(prior!.recordedAt)">
          {{ time ? "按保存时刻重新盘点" : "保留原盘点时间" }}
        </button>
      </div>
      <small class="muted"
        >{{
          !time
            ? date === today
              ? "时间留空时按保存时刻记录。"
              : isStock
                ? "未指定时间时按当天 23:59:59 盘点。"
                : "未指定时间时按当天 12:00 记录。"
            : ""
        }}{{
          isStock
            ? exists
              ? "当日已有记录，保存后可在版本历史找回原值。"
              : prior
                ? "已沿用 " + prior.effectiveDate + " 的库存，请核对实际余额。"
                : "首次盘点建立基线，请核对全部五个账号。"
            : "时间决定流水归属哪一次盘点。"
        }}</small
      >
      <div v-if="isStock" class="inventory">
        <div class="row header">
          <span>账号</span><span v-for="[key, label] in fields" :key="key">{{ label }}</span>
        </div>
        <div v-for="{ id, avatar } in accounts" :key="id" class="row">
          <span class="role"><Portrait :asset="avatar" /><Account :id="id" /></span>
          <label v-for="[key, label] in fields" :key="key"
            ><span>{{ label }}</span>
            <input
              v-model.number="balances[id][key]"
              :aria-label="id + ' ' + label"
              type="number"
              :inputmode="key === 'silverWan' ? 'decimal' : 'numeric'"
              @focus="select"
              min="0"
              :step="key === 'silverWan' ? '0.0001' : '1'"
              :required="balances[id][key] !== null"
              placeholder="未记录"
            />
          </label>
        </div>
      </div>
      <template v-else>
        <div class="line">
          <label
            >所属账号<select v-model="account">
              <option v-for="id in accountIds" :key="id">{{ id }}</option>
            </select></label
          >
          <label v-if="type === 'transfer'"
            >转入账号<select v-model="destination">
              <option v-for="id in accountIds.filter((i) => i !== account)" :key="id">{{ id }}</option>
            </select></label
          >
          <label v-if="type === 'adjust'"
            >调整方向<select v-model="decrease">
              <option :value="false">增加</option>
              <option :value="true">减少</option>
            </select></label
          >
        </div>
        <div class="line">
          <label v-for="[key, label] in fields" :key="key"
            >{{ label
            }}<input
              v-model.number="resource[key]"
              type="number"
              min="0"
              :step="key === 'silverWan' ? '0.0001' : '1'"
              :inputmode="key === 'silverWan' ? 'decimal' : 'numeric'"
              @focus="select"
              required
          /></label>
        </div>
        <label>用途或备注<input v-model="note" maxlength="120" placeholder="如打书、购买材料" /></label>
        <small class="muted">{{
          {
            income: "收入只作标记，盘点时不会再加一次。",
            expense: "下一次盘点时计入核算，已结算的养成消费无需重复记账。",
            transfer: "仅记录两号之间已经发生的转移，转入转出同时记账。",
            adjust: "非收入的余额修正，不计作所得。",
          }[type]
        }}</small>
      </template>
    </form>
    <template #footer>
      <span v-if="notice" class="negative" role="alert">{{ notice }}</span>
      <b v-else-if="isStock" class="sum">合计 {{ Number(cost.toFixed(4)) }} 万</b>
      <button class="btn" @click="close">取消</button
      ><button class="btn primary" form="edit-record" type="submit" :disabled="busy">
        {{ isStock ? "保存五号库存" : "保存" + types[type] }}
      </button>
    </template>
  </Modal>
</template>
<style scoped>
form {
  display: grid;
  gap: 16px;
}
label {
  min-width: 0;
  display: grid;
  gap: 6px;
  font-weight: 500;
  font-size: 14px;
}
.line {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.cutoff {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
}
input,
select {
  width: 100%;
  min-width: 0;
}
small {
  font-size: 13px;
  line-height: 1.6;
}
.row {
  display: grid;
  grid-template-columns: 105px repeat(4, minmax(0, 1fr));
  align-items: center;
  gap: 12px;
  padding: 9px 0;
}
.row label span {
  display: none;
}
.header {
  font-size: 13px;
  color: var(--muted);
}
.sum {
  margin-right: auto;
  font-size: 16px;
  color: var(--gold);
}
.negative {
  flex: 1;
  min-width: 130px;
}
.tabs button {
  flex: 1;
}
.role {
  display: flex;
  gap: 8px;
  align-items: center;
  --portrait: 33px;
}
.role .portrait {
  box-shadow:
    0 0 0 1px var(--border),
    0 0 0 2px #effbff;
}
.role .code {
  gap: 0;
}
.role .code:before {
  display: none;
}
.inventory {
  display: grid;
  gap: 5px;
}
.row {
  padding: 6px 10px;
  border-radius: 7px;
}
.row:not(.header) {
  background: color-mix(in srgb, var(--wash) 53%, transparent);
  box-shadow:
    inset 0 1px #f3fbff90,
    0 1px var(--line);
}
.row:not(.header):focus-within {
  background: var(--selected);
}
.tabs button {
  font-weight: 600;
}
@media (max-width: 660px) {
  .row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    padding: 10px;
    border-top: 1px solid var(--line);
  }
  .row .role {
    grid-column: 1/-1;
  }
  .row label span {
    display: block;
    font-size: 13px;
    color: var(--muted);
  }
  .header {
    display: none;
  }
  .line {
    gap: 9px;
  }
  .sum {
    font-size: 12px;
  }
  label {
    font-size: 13px;
  }
  input {
    padding-inline: 6px;
  }
}
</style>
