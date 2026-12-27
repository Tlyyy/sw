<script setup lang="ts">
import { computed, watch } from "vue";
import { accountIds } from "../../domain/types";
import ResourceInputs from "./ResourceInputs.vue";
import type { MovementDraft } from "./draft";
const draft = defineModel<MovementDraft>({ required: true });
const others = computed(() => accountIds.filter((id) => id !== draft.value.account));
watch(
  () => draft.value.account,
  (id) => {
    if (draft.value.destination === id) draft.value.destination = others.value[0];
  },
);
</script>
<template>
  <div class="line">
    <label
      >所属账号<select v-model="draft.account">
        <option v-for="id in accountIds" :key="id">{{ id }}</option>
      </select></label
    >
    <label v-if="draft.type === 'transfer'"
      >转入账号<select v-model="draft.destination">
        <option v-for="id in others" :key="id">{{ id }}</option>
      </select></label
    >
    <label v-if="draft.type === 'adjust'"
      >调整方向<select v-model="draft.decrease">
        <option :value="false">增加</option>
        <option :value="true">减少</option>
      </select></label
    >
  </div>
  <div class="line"><ResourceInputs v-model="draft.resource" /></div>
  <label>用途或备注<input v-model="draft.note" maxlength="120" /></label>
</template>
<style scoped>
.line {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 13px;
}
label {
  display: grid;
  gap: 6px;
  min-width: 0;
}
label:only-child {
  grid-column: 1/-1;
}
input,
select {
  width: 100%;
  min-width: 0;
}
</style>
