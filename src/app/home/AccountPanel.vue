<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ArrowDown, ArrowUp, ChevronRight } from "lucide-vue-next";
import { accountIds, type InventoryDay } from "../../domain/types";
import { useBook } from "../context";
import type { Planning } from "../goals/engine";
import { clock, fmt, shortDay, tone } from "../ledger/display";
import { balances, fields, orderedRows, type Field } from "./balances";
import Account from "../ui/Account.vue";
import AccountArchive from "./AccountArchive.vue";

const props = defineProps<{
  summary: ReturnType<typeof balances>;
  planning: Planning;
  point?: InventoryDay;
  pending: number;
  historical: boolean;
}>();
defineEmits<{ latest: [] }>();
const selected = defineModel<number>("selected", { required: true });
const materials = defineModel<boolean>("materials", { required: true });
const { go, record, inventory } = useBook();
const showArchive = defineModel<boolean>("showArchive", { required: true });
const petIndex = ref(0);
const sortKey = ref<Field>();
const order = ref(-1);
const columns = computed(() =>
  fields.filter(
    ({ key }) => key === "balance" || ["regular", "dedicated", "shards"].includes(key) === materials.value,
  ),
);
const rows = computed(() => orderedRows(props.summary, sortKey.value, order.value));
const period = computed(() => {
  const { sum } = props.summary;
  if (props.point && sum.from && sum.settled.length === accountIds.length) {
    return shortDay(sum.from) + " 至 " + shortDay(props.point.effectiveDate) + " · " + sum.days + " 天";
  }
  if (!sum.settled.length && sum.accounts.length === accountIds.length) return "期初库存";
  const ids = sum.settled.length ? sum.settled : sum.accounts;
  const scope = ids.length <= 2 ? ids.join("、") : ids.length + " 个号";
  return sum.settled.length ? "本次收支合计 · " + scope : "期初库存 · " + scope;
});
watch(materials, () => {
  sortKey.value = undefined;
});
watch(selected, () => {
  petIndex.value = 0;
});
function sort(key: Field) {
  if (sortKey.value !== key) {
    sortKey.value = key;
    order.value = -1;
  } else if (order.value === -1) order.value = 1;
  else sortKey.value = undefined;
}
function details(i: number) {
  selected.value = i;
  petIndex.value = 0;
  showArchive.value = true;
}
function valueFor(key: Field, n: number | null) {
  return key === "expense" && n ? -n : n;
}
function display(key: Field, n: number | null) {
  return fmt(valueFor(key, n), key === "net" || key === "income");
}
// On narrow screens a long amount can wrap before the decimal fraction.
function parts(key: Field, n: number | null) {
  return display(key, n).split(/(?=\.)/);
}
function styleFor(key: Field, n: number | null) {
  return n === null ? "missing" : ["expense", "income", "net"].includes(key) ? tone(valueFor(key, n)) : "";
}
</script>

<template>
  <section class="panel sheet" aria-label="五号合计">
    <header>
      <h2>{{ showArchive ? "五号档案" : "账号概况" }}</h2>
      <div class="tabs" role="group" aria-label="账号视图">
        <button :class="{ active: !showArchive }" :aria-pressed="!showArchive" @click="showArchive = false">
          库存
        </button>
        <button :class="{ active: showArchive }" :aria-pressed="showArchive" @click="showArchive = true">
          档案
        </button>
      </div>
    </header>
    <AccountArchive v-if="showArchive" v-model:selected="selected" v-model:pet-index="petIndex" :planning />
    <template v-else>
      <table aria-label="五号库存与区间收支">
        <thead>
          <tr>
            <th scope="col">账号</th>
            <th
              v-for="col in columns"
              :key="col.key"
              scope="col"
              :aria-sort="sortKey === col.key ? (order === 1 ? 'ascending' : 'descending') : 'none'"
            >
              <button @click="sort(col.key)" :title="'按' + col.label + '排序'">
                <component v-if="sortKey === col.key" :is="order === 1 ? ArrowUp : ArrowDown" :size="13" />
                {{ col.label }}
              </button>
            </th>
            <th scope="col" class="operations">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in rows"
            :key="row.id"
            :class="{ selected: selected === row.i }"
            @click="details(row.i)"
          >
            <th scope="row">
              <button
                class="id"
                :class="{ dated: point }"
                :aria-label="row.id + ' 详情'"
                @click.stop="details(row.i)"
              >
                <Account :id="row.id" avatar :size="36" />
                <time
                  v-if="row.date && row.recordedAt"
                  :datetime="row.recordedAt"
                  :title="row.date + ' ' + clock(row.recordedAt)"
                  >{{ shortDay(row.date) }} {{ clock(row.recordedAt).slice(0, 5) }}</time
                >
                <small v-else-if="point">未盘点</small>
              </button>
            </th>
            <td
              v-for="{ key } in columns"
              :key
              :class="[key, styleFor(key, row[key]), { compact: display(key, row[key]).length > 7 }]"
            >
              <span v-for="part in parts(key, row[key])" :key="part">{{ part }}</span>
            </td>
            <td class="operations">
              <button
                class="text-action stock"
                :aria-label="row.id + ' 盘点'"
                @click.stop="
                  selected = row.i;
                  inventory(historical ? point?.effectiveDate : undefined, row.id);
                "
              >
                盘点
              </button>
              <button
                class="text-action"
                :aria-label="row.id + ' 记账'"
                @click.stop="
                  selected = row.i;
                  record(row.id);
                "
              >
                记账
              </button>
              <button
                class="text-action"
                :aria-label="'查看 ' + row.id + ' 档案'"
                @click.stop="details(row.i)"
              >
                详情<ChevronRight :size="14" />
              </button>
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">
              {{ summary.sum.observed && summary.sum.observed < accountIds.length ? "小计" : "合计" }}
            </th>
            <td
              v-for="{ key } in columns"
              :key
              :class="[
                key,
                styleFor(key, summary.sum[key]),
                { compact: display(key, summary.sum[key]).length > 7 },
              ]"
            >
              <span v-for="part in parts(key, summary.sum[key])" :key="part">{{ part }}</span>
            </td>
            <td class="operations">
              <button class="text-action" @click="go('ledger', 'inventory')">盘点记录</button>
            </td>
          </tr>
        </tfoot>
      </table>
      <div v-if="point" class="note">
        <span>{{ period }}</span>
        <button v-if="historical" class="text-action" @click="$emit('latest')">回到最近</button>
        <button v-else-if="pending" class="text-action" @click="go('ledger', 'pending')">
          {{ pending }} 笔待核算<ChevronRight :size="14" />
        </button>
        <button v-else class="text-action" @click="materials = !materials">
          {{ materials ? "查看收支" : "查看物品" }}<ChevronRight :size="14" />
        </button>
      </div>
    </template>
  </section>
</template>
<style scoped>
.sheet {
  padding: 11px 18px 6px;
  container-type: inline-size;
}
header,
.note {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 37px;
}
header {
  margin-bottom: 9px;
}
.tabs button {
  padding-inline: 23px;
}
table {
  border-collapse: separate;
  border-spacing: 0;
  font-size: calc(1rem + 2px);
  table-layout: fixed;
}
tr > :first-child {
  width: 19%;
  padding-inline: 10px 2px;
  text-align: left;
}
tr > :nth-child(2) {
  width: 18%;
}
thead tr > :last-child,
tfoot tr > :last-child {
  border-radius: 0 6px 6px 0;
}
thead tr > :first-child,
tfoot tr > :first-child {
  border-radius: 6px 0 0 6px;
}
.operations {
  text-align: center;
  width: 22%;
  white-space: nowrap;
}
.operations .text-action + button {
  margin-left: 0.85rem;
}
td,
th {
  text-align: right;
  padding: 0 9px;
  line-height: 1.3;
}
thead th,
tfoot th,
tfoot td {
  border: none;
  height: calc(2rem + 8px);
  background: var(--tint);
  font-size: calc(1rem + 1px);
}
thead button {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  width: 100%;
  min-height: 37px;
  position: relative;
}
thead button:hover {
  color: var(--accent);
}
thead button svg {
  position: absolute;
  right: calc(100% - 5px);
}
tbody tr {
  cursor: pointer;
}
tbody tr:hover {
  background: var(--hover);
}
tbody tr.selected {
  background: color-mix(in srgb, var(--soft) 48%, transparent);
}
.selected .id {
  color: var(--accent);
}
tbody th {
  background: transparent;
  color: var(--ink);
  font-size: calc(1rem + 3px);
}
tbody td:not(.missing) {
  font-weight: 500;
}
.positive,
.negative {
  font-weight: 600;
}
tbody tr:last-child th {
  border-bottom: 0;
}
.id {
  display: flex;
  align-items: center;
  text-align: left;
  height: calc(3rem + 2px);
}
.id.dated {
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 0.55rem;
  align-content: center;
  line-height: 1.15;
}
.id.dated :deep(.code) {
  display: contents;
}
.id.dated :deep(.portrait) {
  grid-row: 1 / span 2;
}
.id time,
.id small {
  font-size: calc(1rem - 2px);
  line-height: 1.25;
  color: var(--muted);
  font-weight: 400;
  white-space: nowrap;
}
tfoot th,
tfoot td {
  font-weight: 650;
  background: var(--total);
  font-size: calc(1rem + 1px);
}
.missing {
  color: #91a7a1;
  font-weight: 400;
}
td.compact span {
  display: inline-block;
  max-width: 100%;
}
.note {
  padding: 0 4px;
  color: var(--muted);
  font-size: calc(1rem - 1px);
  min-height: 32px;
}
.note button {
  font-size: calc(1rem - 1px);
  min-height: 28px;
}
@container (max-width:680px) {
  td.compact {
    font-size: 12px;
    letter-spacing: -0.03em;
  }
  td,
  th {
    padding-inline: 5px;
  }
  tr > :first-child {
    width: 114px;
    padding-left: 6px;
  }
  .operations {
    width: 80px;
  }
  tbody .operations button:last-child {
    display: none;
  }
  .operations .text-action {
    font-size: 13px;
    gap: 0;
  }
  tbody th {
    font-size: 14px;
  }
  table,
  tfoot td,
  tfoot th {
    font-size: 14px;
  }
  .id :deep(.portrait) {
    max-width: 30px;
  }
  .id.dated {
    column-gap: 6px;
  }
  .id time,
  .id small {
    font-size: 11px;
  }
}
@container (max-width:525px) {
  td.compact {
    font-size: 11px;
  }
  .operations {
    width: 44px;
    padding-inline: 0;
  }
  .operations .stock {
    width: 100%;
    min-height: 44px;
  }
  .operations .text-action:not(.stock) {
    display: none;
  }
  tr > :first-child {
    width: 80px;
  }
  tr > :nth-child(2) {
    width: 20%;
  }
  td,
  th {
    padding-inline: 3px;
  }
  thead th {
    font-size: 12px;
  }
  thead button svg {
    right: auto;
    left: 0;
    width: 10px;
  }
  .id {
    height: 46px;
  }
  .id.dated {
    grid-template-columns: 1fr;
    row-gap: 2px;
  }
  .id.dated :deep(.code) {
    display: inline-flex;
  }
  .id :deep(.code) {
    gap: 6px;
  }
  .id :deep(.portrait) {
    max-width: 27px;
  }
  .note,
  .note button {
    font-size: 12px;
  }
}
@container (max-width:380px) {
  table,
  tbody th,
  tfoot td,
  tfoot th {
    font-size: 13px;
  }
  .tabs button {
    padding-inline: 16px;
  }
  .id :deep(.portrait) {
    max-width: 24px;
  }
  .id :deep(.code) {
    gap: 4px;
  }
  tr > :first-child {
    width: 70px;
    padding-left: 4px;
  }
  .operations {
    width: 38px;
  }
  thead button svg {
    position: static;
  }
}
@container (max-width:310px) {
  table,
  tbody th,
  tfoot td,
  tfoot th,
  thead th {
    font-size: 11px;
  }
  .id :deep(.portrait) {
    max-width: 21px;
  }
  .id :deep(.code) {
    gap: 3px;
  }
  tr > :first-child {
    width: 66px;
  }
  .operations {
    width: 34px;
  }
  td,
  th {
    padding-inline: 1px;
  }
  .id time,
  td.compact {
    font-size: 10px;
  }
  .note {
    flex-wrap: wrap;
    gap: 0;
  }
}
@media (min-width: 1081px) {
  .sheet {
    display: grid;
    padding-top: var(--panel-top);
    grid-template-rows: max-content auto max-content;
    grid-template-columns: minmax(0, 1fr);
  }
  header {
    min-height: var(--header-height);
    margin-bottom: var(--header-gap);
  }
  thead th,
  thead button {
    height: var(--column-height);
    min-height: 0;
  }
  .id {
    height: var(--row-height);
  }
  tfoot th,
  tfoot td {
    height: var(--total-height);
  }
  .note {
    min-height: var(--note-height);
  }
}
@media (min-width: 1081px) and (max-height: 1060px) {
  .id :deep(.portrait) {
    max-width: 30px;
  }
}
@media (max-width: 1060px) {
  .sheet {
    padding: 11px 13px 6px;
  }
}
@media (max-width: 760px) {
  .sheet {
    padding: 10px 10px 5px;
  }
  header {
    margin: 0 3px 9px;
  }
  .tabs button {
    padding-block: 5px;
  }
}
</style>
