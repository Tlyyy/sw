<script setup lang="ts">
import { computed } from "vue";
import { ChevronDown } from "lucide-vue-next";
import type { AccountId } from "../../domain/types";
import { useBook } from "../context";
import { amounts } from "../ledger/display";

const props = defineProps<{ account: AccountId }>();
const { book } = useBook();
const history = computed(() =>
  book.value.entries
    .filter(
      (entry) =>
        entry.accountId === props.account &&
        (entry.taskId || entry.source === "gem" || entry.source === "beast") &&
        (!entry.status || entry.status === "confirmed"),
    )
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
    .map((entry) => ({
      entry,
      cost:
        entry.legs
          .filter((leg) => leg.kind === "expense")
          .map((leg) => amounts(leg.resources))
          .filter((value) => value !== "0")
          .join("、") || "零支出",
    })),
);
</script>

<template>
  <details v-if="history.length" class="panel">
    <summary>{{ account }} 操作记录 · {{ history.length }} 笔<ChevronDown :size="18" /></summary>
    <div class="plan-scroll">
      <table class="plan-table">
        <thead>
          <tr>
            <th>日期</th>
            <th>事项</th>
            <th>实际消耗</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="{ entry, cost } in history" :key="entry.id">
            <td>{{ entry.effectiveDate }}</td>
            <td>{{ entry.note || entry.taskId }}</td>
            <td>{{ cost }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </details>
</template>

<style scoped>
summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  list-style: none;
  cursor: pointer;
  font-size: 16px;
  font-weight: 650;
}
summary::-webkit-details-marker {
  display: none;
}
summary svg {
  color: var(--accent);
}
details[open] svg {
  transform: rotate(180deg);
}
summary + * {
  margin-top: 12px;
}
td:first-child {
  white-space: nowrap;
}
</style>
