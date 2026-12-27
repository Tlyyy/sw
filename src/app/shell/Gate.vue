<script setup lang="ts">
import { ref } from "vue";
import { KeyRound, LockKeyhole, LoaderCircle } from "lucide-vue-next";
import { canSwitch, local } from "./useSession";
defineProps<{ loading: boolean; error: string }>();
const emit = defineEmits<{ open: [password: string] }>();
const password = ref("");
function submit() {
  emit("open", password.value);
  password.value = "";
}
</script>
<template>
  <div class="gate">
    <span v-if="loading && local" role="status" class="brand">日常台账</span>
    <form v-else @submit.prevent="submit" class="panel">
      <div class="cover"><h1 class="brand">日常台账</h1></div>
      <div class="fields">
        <h2>{{ local ? "读取账本" : "解锁账本" }}</h2>
        <label v-if="!local"
          >工作区访问密码
          <span class="field"
            ><KeyRound :size="18" /><input
              v-model="password"
              type="password"
              autocomplete="current-password"
              required
              :disabled="loading"
          /></span>
        </label>
        <p v-if="error" role="alert" class="negative">{{ error }}</p>
        <button type="submit" class="btn primary" :disabled="loading">
          <LoaderCircle v-if="loading" :size="18" class="spinner" /><LockKeyhole v-else :size="17" />
          {{ local ? "重新读取本机数据" : loading ? "正在解锁…" : "解锁账本" }}
        </button>
        <a v-if="canSwitch && !local" class="btn" href="./">返回独立本机账本</a>
      </div>
    </form>
  </div>
</template>
<style scoped>
.gate {
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: 20px;
}
form.panel {
  width: min(100%, 420px);
  padding: 0;
  overflow: hidden;
  box-shadow: 0 16px 65px #17483d14;
}
.cover {
  display: flex;
  align-items: center;
  padding: 30px;
  height: 124px;
  background: url("../art/landscape.webp") center/cover;
}
.cover .brand {
  background: transparent;
  font-size: 23px;
  gap: 6px;
}
.cover .brand:before {
  width: 43px;
}
.fields {
  display: grid;
  gap: 20px;
  padding: 28px;
}
label {
  display: grid;
  gap: 8px;
}
.field {
  position: relative;
}
.field svg {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--muted);
}
.field input[type] {
  width: 100%;
  padding: 12px 10px 12px 39px;
}
p {
  font-size: 13px;
}
.spinner {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-color-scheme: dark) {
  .cover {
    background-image: url("../art/night.webp");
  }
}
@media (max-width: 380px) {
  .cover {
    padding: 18px;
    background-position: 35% center;
  }
  .fields {
    padding: 21px;
  }
}
</style>
