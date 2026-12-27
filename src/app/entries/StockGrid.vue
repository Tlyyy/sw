<script setup lang="ts">
import { accountIds, type InventorySnapshot } from "../../domain/types";
import Account from "../ui/Account.vue";
import { fields } from "./draft";
import ResourceInputs from "./ResourceInputs.vue";
const accounts = defineModel<InventorySnapshot["accounts"]>({ required: true });
</script>
<template>
  <div class="grid">
    <div class="header row">
      <span>账号</span><span v-for="[key, label] of fields" :key>{{ label }}</span>
    </div>
    <div class="row" v-for="id of accountIds" :key="id">
      <Account :id avatar :size="29" />
      <ResourceInputs v-model="accounts[id]" :account="id" />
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
  grid-template-columns: 94px repeat(4, minmax(0, 1fr));
  align-items: center;
  gap: 12px;
  padding: 8px 13px;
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
@media (max-width: 660px) {
  .grid {
    border: 0;
    border-radius: 0;
  }
  .row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 9px 12px;
    padding: 12px 0;
  }
  .row:focus-within {
    background: transparent;
  }
  .header {
    display: none;
  }
  .row .code {
    grid-column: 1/-1;
  }
}
</style>
