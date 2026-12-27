<script setup lang="ts">
import type { AccountId } from "../../domain/types";
withDefaults(defineProps<{ id: AccountId; avatar?: boolean; size?: number }>(), { size: 26 });
</script>
<template>
  <span class="code" :data-id="id">
    <i v-if="avatar" class="portrait" aria-hidden="true" :style="{ width: `calc(${size}rem / 14)` }" />{{
      id
    }}
  </span>
</template>
<style scoped>
.code {
  display: inline-flex;
  align-items: center;
  gap: 0.65em;
  color: inherit;
  font-weight: 650;
  line-height: 1.35;
  letter-spacing: 0.01em;
  white-space: nowrap;
}
.portrait {
  flex: none;
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--wash) url("../art/portraits.webp") 0 0/500% 100%;
  box-shadow: inset 0 0 0 1px #0c302311;
}
[data-id="LG1"] .portrait {
  background-position: 25% 0;
}
[data-id="PT"] .portrait {
  background-position: 50% 0;
}
[data-id="LG2"] .portrait {
  background-position: 75% 0;
}
[data-id="MYT"] .portrait {
  background-position: 100% 0;
}
</style>
