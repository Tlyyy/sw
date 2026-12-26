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
.code::before {
  content: "";
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--hue, #b76414);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--hue, #b76414) 12%, transparent);
  margin-inline: 4px;
}
[data-id="LG1"] {
  --hue: #1662be;
}
[data-id="PT"] {
  --hue: #087d5e;
}
[data-id="LG2"] {
  --hue: #7f42b2;
}
[data-id="MYT"] {
  --hue: #bc3346;
}
</style>
