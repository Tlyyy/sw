<script setup lang="ts">
import type { AccountId } from "../domain/types";
defineProps<{ id: AccountId }>();
</script>
<template>
  <span class="code" :data-id="id">{{ id }}</span>
</template>
<style scoped>
.code {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--ink);
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: 0.015em;
}
</style>
