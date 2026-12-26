<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { X } from "lucide-vue-next";
defineProps<{ title: string; width?: number }>();
defineEmits<{ close: [] }>();
const el = ref<HTMLDialogElement>();
onMounted(() => el.value!.showModal());
onBeforeUnmount(() => el.value?.close());
</script>
<template>
  <Teleport to="body">
    <dialog
      ref="el"
      class="sheet"
      :aria-label="title"
      :style="{ width: (width || 560) + 'px' }"
      @cancel.prevent="$emit('close')"
    >
      <header>
        <h2>{{ title }}</h2>
        <button type="button" class="icon-btn" aria-label="关闭" @click="$emit('close')"><X :size="21" /></button>
      </header>
      <div class="body"><slot /></div>
      <footer v-if="$slots.footer"><slot name="footer" /></footer>
    </dialog>
  </Teleport>
</template>
<style scoped>
.sheet {
  border: 1px solid var(--line);
  padding: 0;
  color: inherit;
  background: var(--paper);
  border-radius: 20px;
  max-height: 90dvh;
  max-width: calc(100vw - 36px);
  box-shadow: 0 22px 100px #102d282b;
}
.sheet[open] {
  display: flex;
  flex-direction: column;
}
.sheet::backdrop {
  background: #11292366;
  backdrop-filter: blur(3px);
}
header,
footer {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 15px 24px;
  flex: none;
}
header {
  justify-content: space-between;
  border-bottom: 1px solid var(--line);
}
footer {
  justify-content: flex-end;
  border-top: 1px solid var(--line);
  flex-wrap: wrap;
}
.body {
  padding: 22px 24px;
  overflow: auto;
  overscroll-behavior: contain;
}
@media (max-width: 760px) {
  .sheet {
    margin: auto 0 0;
    border-radius: 20px 20px 0 0;
    max-height: 94dvh;
    width: 100% !important;
    max-width: 100vw;
  }
  header,
  footer,
  .body {
    padding: 15px 16px;
  }
  header {
    padding-block: 10px;
  }
  footer {
    padding-bottom: max(15px, env(safe-area-inset-bottom));
  }
}
</style>
