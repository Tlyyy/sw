<script setup lang="ts">
import { accountIds } from "../../domain/types";
import Account from "../ui/Account.vue";
import { fields, type stockDraft } from "./draft";
import ResourceInputs from "./ResourceInputs.vue";
const stock = defineModel<ReturnType<typeof stockDraft>>({ required: true });
</script>
<template>
  <div class="grid" :class="{ separate: stock.separate }">
    <div class="header row">
      <label>
        <input
          type="checkbox"
          aria-label="全选盘点账号"
          :checked="stock.selected.length === accountIds.length"
          :indeterminate="stock.selected.length > 0 && stock.selected.length < accountIds.length"
          @change="stock.selected = ($event.target as HTMLInputElement).checked ? [...accountIds] : []"
        />
        账号
      </label>
      <span v-if="stock.separate">盘点时间</span>
      <span v-for="[key, label] of fields" :key>{{ label }}</span>
    </div>
    <div class="row" v-for="id of accountIds" :key="id" :class="{ skipped: !stock.selected.includes(id) }">
      <label>
        <input type="checkbox" v-model="stock.selected" :value="id" :aria-label="'盘点 ' + id" />
        <Account :id avatar :size="27" />
      </label>
      <input
        v-if="stock.separate"
        type="time"
        step="1"
        v-model="stock.times[id]"
        :aria-label="id + ' 盘点时间'"
        :disabled="!stock.selected.includes(id)"
      />
      <ResourceInputs
        v-model="stock.balances[id]"
        :account="id"
        compact
        :disabled="!stock.selected.includes(id)"
      />
    </div>
  </div>
</template>
<style scoped>
.grid {
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: hidden;
}
.row {
  display: grid;
  grid-template-columns: 112px repeat(4, minmax(0, 1fr));
  align-items: center;
  gap: 12px;
  padding: 8px 13px;
}
.separate .row {
  grid-template-columns: 112px 148px repeat(4, minmax(0, 1fr));
}
.row > label:first-child {
  display: flex;
  align-items: center;
  cursor: pointer;
  gap: 10px;
}
input[type="checkbox"] {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--accent);
  cursor: pointer;
}
input[type="time"] {
  width: 100%;
  min-width: 0;
  padding-inline: 6px;
}
.skipped {
  color: var(--muted);
  background: var(--wash);
}
.skipped :deep(input:disabled) {
  opacity: 0.55;
}
.row + .row {
  border-top: 1px solid var(--line);
}
.row:focus-within {
  background: var(--soft);
}
.header {
  font-size: 13px;
  color: var(--label);
  background: var(--wash);
}
.header span:not(:first-child) {
  text-align: right;
  padding-right: 10px;
}
@media (max-width: 760px) {
  .grid {
    border: 0;
    border-radius: 0;
  }
  .row,
  .separate .row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 9px 12px;
    padding: 12px 0;
  }
  .row:focus-within {
    background: transparent;
  }
  .row.header {
    display: none;
  }
  .grid:not(.separate) .row > label:first-child {
    grid-column: 1/-1;
  }
  .skipped {
    background: transparent;
  }
}
</style>
