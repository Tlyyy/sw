<script setup lang="ts">
import type { AccountId, InventoryBalance } from "../../domain/types";
import { fields } from "./draft";
defineProps<{ account?: AccountId; compact?: boolean; disabled?: boolean }>();
const value = defineModel<InventoryBalance>({ required: true });
</script>
<template>
  <label v-for="[key, label] in fields" :key>
    <span :class="{ column: compact }">{{ label }}</span>
    <input
      v-model.number="value[key]"
      :aria-label="account ? account + ' ' + label : label"
      :disabled="disabled"
      type="number"
      :inputmode="key === 'silverWan' ? 'decimal' : 'numeric'"
      @focus="($event.target as HTMLInputElement).select()"
      min="0"
      :step="key === 'silverWan' ? '0.0001' : '1'"
      :required="value[key] !== null"
      placeholder="未记录"
    />
  </label>
</template>
<style scoped>
label {
  display: grid;
  min-width: 0;
  gap: 6px;
}
input[type] {
  min-width: 0;
  width: 100%;
}
.column {
  display: none;
}
.column + input[type] {
  text-align: right;
}
@media (max-width: 760px) {
  .column {
    display: block;
    color: var(--muted);
    font-size: 13px;
  }
  input[type] {
    padding-inline: 7px;
  }
}
</style>
