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
  border: 3px solid #8cc2ed;
  padding: 0;
  color: inherit;
  background: var(--pet);
  border-radius: 14px;
  max-height: 90dvh;
  max-width: calc(100vw - 36px);
  box-shadow:
    0 0 0 2px #2867ac,
    0 0 0 4px #6bbaf2,
    0 0 0 6px #113466,
    0 22px 100px #020711a8;
}
.sheet[open] {
  display: flex;
  flex-direction: column;
}
.sheet::backdrop {
  background: #030a16b0;
  backdrop-filter: blur(6px);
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
  background: linear-gradient(#6198d4, #78b3e9 50%, #94c0ef);
  text-shadow: 0 1px #f4fbff;
  padding-block: 10px;
  box-shadow: inset 0 -1px #d5f4ff;
  justify-content: space-between;
  border-bottom: 1px solid var(--line);
}
header h2 {
  color: white;
  text-shadow: var(--title);
}
header .icon-btn {
  background: var(--frost);
  color: #214f82;
  box-shadow: var(--rim);
  border-radius: 50%;
  width: 34px;
  height: 34px;
  min-height: 34px;
  border: 1px solid #4888c9;
}
footer {
  background: var(--pet);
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
    width: calc(100% - 8px) !important;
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
