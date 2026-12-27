<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { CalendarDays, ChevronDown, PenLine, Plus } from "lucide-vue-next";
import { accountIds } from "../../domain/types";
import { useBook } from "../context";
import { plan } from "../goals/engine";
import { reconcile } from "../ledger/engine";
import Trend from "../ledger/Trend.vue";
import { balances } from "./balances";
import AccountPanel from "./AccountPanel.vue";
import GrowthPanel from "./GrowthPanel.vue";
import Recent from "./Recent.vue";
import Resources from "./Resources.vue";

defineEmits<{ manage: [] }>();
const { book, today, record, inventory, go } = useBook();
const materials = ref(false);
const showArchive = ref(false);
const ledger = computed(() => reconcile(book.value));
const planning = computed(() => plan(book.value, today.value, undefined, ledger.value));
const dates = computed(() => ledger.value.snapshots.filter((s) => s.effectiveDate <= today.value).reverse());
const chosen = ref("");
const index = computed(() =>
  Math.max(
    0,
    dates.value.findIndex((s) => s.effectiveDate === chosen.value),
  ),
);
const point = computed(() => dates.value[index.value]);
const current = computed(() => point.value?.effectiveDate ?? today.value);
const hasToday = computed(() => dates.value[0]?.effectiveDate === today.value);
const summary = computed(() => balances(ledger.value, point.value));
// Keep the same account when browsing older dates, including dates before
// its first count. Only choose a fallback before an account has been picked.
const picked = ref<number>();
const selected = computed({
  get() {
    if (picked.value !== undefined) return picked.value;
    const preferred = accountIds.indexOf(book.value.ui.recentAccount);
    const rows = index.value ? balances(ledger.value, dates.value[0]).rows : summary.value.rows;
    if (rows[preferred].recordedAt) return preferred;
    const latest = rows.reduce((a, b) =>
      b.recordedAt && (!a.recordedAt || Date.parse(b.recordedAt) > Date.parse(a.recordedAt)) ? b : a,
    );
    return latest.recordedAt ? latest.i : preferred;
  },
  set(value: number) {
    picked.value = value;
  },
});
const dateLabel = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});
const pending = computed(
  () =>
    ledger.value.rows.filter((row) => row.status === "pending" && row.entry.effectiveDate <= today.value)
      .length,
);
// A fresh inventory or restored book should open at the most recent observation.
watch(
  () => dates.value[0]?.recordedAt,
  () => {
    chosen.value = "";
  },
);
</script>
<template>
  <div class="page overview">
    <div class="title-row">
      <h1>库存总览</h1>
      <label class="day-picker" :class="{ selectable: dates.length }">
        <CalendarDays :size="18" />
        <time :datetime="current">{{ dateLabel.format(new Date(current)) }}</time>
        <ChevronDown v-if="dates.length" :size="16" />
        <select
          v-if="dates.length"
          aria-label="查看盘点日期"
          :value="current"
          @change="chosen = ($event.target as HTMLSelectElement).value"
        >
          <option v-for="(stamp, i) of dates" :key="stamp.effectiveDate" :value="stamp.effectiveDate">
            {{ stamp.effectiveDate }}{{ i ? "" : " · 最近" }}
          </option>
        </select>
      </label>
    </div>
    <div class="actions">
      <button
        class="btn"
        aria-label="记一笔"
        :title="'为 ' + accountIds[selected] + ' 记一笔'"
        @click="record(accountIds[selected])"
      >
        <PenLine :size="17" />记一笔
      </button>
      <button class="btn primary" @click="inventory()">
        <Plus :size="20" />{{ hasToday ? "更新今日库存" : "记录今日库存" }}
      </button>
    </div>

    <Resources
      v-model:selected="selected"
      :materials
      :rows="summary.rows"
      @show="
        materials = $event;
        showArchive = false;
      "
    />
    <div class="primary-row" :class="{ 'no-inventory': !point }">
      <AccountPanel
        v-model:show-archive="showArchive"
        v-model:selected="selected"
        v-model:materials="materials"
        :summary
        :planning
        :point
        :pending
        :historical="index > 0"
        @latest="chosen = ''"
      />
      <GrowthPanel :planning />
    </div>
    <div class="lower-row">
      <Trend
        :ledger
        :end="current"
        :as-of="current !== today"
        metric="silverWan"
        :price="book.settings.settings.eggPriceWan"
        @pick="go('ledger', $event)"
      />
      <Recent :ledger :end="current" @manage="$emit('manage')" />
    </div>
  </div>
</template>
<style scoped>
.overview {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 16px;
}
.title-row,
.day-picker {
  display: flex;
  align-items: center;
  gap: 24px;
}
.title-row {
  min-height: 3rem;
}
.day-picker {
  gap: 8px;
  position: relative;
  color: var(--label);
  font-size: calc(1rem + 2px);
  white-space: nowrap;
}
.day-picker.selectable:hover {
  color: var(--accent);
}
.day-picker:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
  border-radius: 4px;
}
.day-picker select {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
}
.actions .btn {
  font-size: calc(1rem + 2px);
  padding-inline: 20px;
  border-color: var(--accent);
}
.actions .btn:not(.primary) svg {
  color: var(--accent);
}
.primary-row,
.lower-row {
  grid-column: 1/-1;
  display: grid;
  gap: 18px;
  align-items: stretch;
  grid-template-columns: minmax(0, 1.68fr) minmax(0, 1fr);
}
.lower-row {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
@media (min-width: 1081px) {
  .overview {
    grid-template-rows: max-content max-content auto auto;
    gap: clamp(12px, 3dvh - 15px, 18px);
  }
  .primary-row {
    /* Both cards share the five account baselines, including their headings and totals. */
    --panel-top: 11px;
    --header-height: max(37px, 1.5rem + 14px);
    --header-gap: 9px;
    --column-height: max(37px, 2rem + 8px);
    --row-height: calc(3rem + 2px);
    --total-height: calc(2rem + 8px);
    --note-height: calc(3rem - 10px);
  }
  .primary-row,
  .lower-row {
    align-self: stretch;
  }
}
@media (min-width: 1081px) and (max-height: 1060px) {
  .primary-row {
    --panel-top: 7px;
    --header-height: 35px;
    --header-gap: 5px;
    --column-height: 32px;
    --row-height: 37px;
    --total-height: 32px;
    --note-height: 28px;
  }
  .lower-row > :deep(.panel) {
    padding-block: 10px;
    gap: 6px;
  }
}
.primary-row.no-inventory {
  --note-height: 0px;
}
@media (max-width: 1060px) {
  .primary-row,
  .lower-row {
    gap: 13px;
  }
  .primary-row {
    grid-template-columns: minmax(0, 1.56fr) minmax(0, 1fr);
  }
}
@media (max-width: 930px) {
  .primary-row,
  .lower-row {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 760px) {
  .overview {
    gap: 13px;
    grid-template-columns: minmax(0, 1fr);
  }
  .title-row {
    min-height: 32px;
    gap: 16px;
    padding-inline: 4px;
  }
  .day-picker {
    font-size: 14px;
    gap: 6px;
  }
  .actions {
    grid-row: 3;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .actions .btn {
    padding-inline: 6px;
    gap: 7px;
  }
}
@media (max-width: 359px) {
  .title-row {
    gap: 10px;
    padding: 0;
  }
  .day-picker {
    font-size: 13px;
    gap: 4px;
  }
  .actions .btn {
    font-size: 14px;
  }
}
</style>
