<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { X } from "lucide-vue-next";
defineProps<{ title: string; width?: number; height?: string }>();
defineEmits<{ close: [] }>();
const el = ref<HTMLDialogElement>();
onMounted(() => {
  const dialog = el.value!;
  dialog.showModal();
  if (!dialog.querySelector("[autofocus]")) dialog.querySelector("h2")?.focus({ preventScroll: true });
});
onBeforeUnmount(() => el.value?.close());
</script>
<template>
  <Teleport to="body">
    <dialog
      ref="el"
      class="sheet"
      :aria-label="title"
      :style="{ width: (width || 560) + 'px', height }"
      @cancel.prevent="$emit('close')"
    >
      <header>
        <h2 tabindex="-1">{{ title }}</h2>
        <button type="button" class="icon-btn" aria-label="关闭" @click="$emit('close')">
          <X :size="21" />
        </button>
      </header>
      <div class="body"><slot /></div>
      <footer v-if="$slots.footer"><slot name="footer" /></footer>
    </dialog>
  </Teleport>
</template>
<style scoped>
.sheet {
  color: var(--ink);
  border: 1px solid var(--border);
  background: var(--paper);
  padding: 0;
  border-radius: 16px;
  max-height: 90dvh;
  max-width: calc(100vw - 28px);
  box-shadow: 0 12px 56px #17263930;
}
.sheet[open] {
  display: flex;
  flex-direction: column;
}
.sheet::backdrop {
  background: #0e272453;
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
}
header,
footer {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 13px 20px;
  flex: none;
}
header {
  justify-content: space-between;
  border-bottom: 1px solid var(--line);
  padding-block: 9px;
}
header h2:focus {
  outline: none;
}
header .icon-btn {
  color: var(--muted);
  width: 32px;
  height: 32px;
}
header .icon-btn:hover {
  background: var(--wash);
}
footer {
  background: var(--paper);
  justify-content: flex-end;
  border-top: 1px solid var(--line);
  flex-wrap: wrap;
}
.body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 22px 24px;
  overflow: auto;
  overscroll-behavior: contain;
}
@media (max-width: 760px) {
  .sheet {
    margin: auto 0 0;
    border-radius: 18px 18px 0 0;
    max-height: 94dvh;
    width: 100% !important;
    margin-inline: auto;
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
