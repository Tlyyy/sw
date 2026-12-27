<script setup lang="ts">
import { ref } from "vue";
import { Check, Copy } from "lucide-vue-next";
const props = defineProps<{ text: string }>();
const body = ref(props.text);
const input = ref<HTMLTextAreaElement>();
const status = ref<"ready" | "copied" | "manual">("ready");

async function copy() {
  const text = body.value;
  try {
    await navigator.clipboard.writeText(text);
    if (body.value === text) status.value = "copied";
  } catch {
    if (body.value !== text) return;
    input.value?.focus();
    input.value?.select();
    status.value = "manual";
  }
}
</script>

<template>
  <div class="share">
    <p v-if="body !== text && status === 'ready'" class="muted">关闭后不保留文案修改。</p>
    <textarea ref="input" v-model="body" aria-label="分享文案" rows="11" @input="status = 'ready'" />
    <p v-if="status === 'manual'" role="alert">浏览器未允许自动复制，请手动复制已选文字。</p>
    <button type="button" class="btn primary" :disabled="!body" @click="copy">
      <Check v-if="status === 'copied'" :size="16" /><Copy v-else :size="16" />
      {{ status === "copied" ? "已复制" : "复制文案" }}
    </button>
  </div>
</template>

<style scoped>
.share {
  display: grid;
  gap: 14px;
}
textarea {
  width: 100%;
  max-height: 50dvh;
  line-height: 1.65;
  font-size: 16px;
}
button {
  justify-self: end;
}
</style>
