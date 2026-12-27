<script setup lang="ts">
import { Cloud, CloudUpload, CloudAlert, Database, LockKeyhole, Search } from "lucide-vue-next";
import { useBook, type Page } from "../context";
import { pages, link } from "./navigation";
import { local } from "./useSession";

defineProps<{ page: Page; saving: boolean; syncStatus: string; syncing: boolean }>();
defineEmits<{ search: []; manage: []; lock: [] }>();
const { go } = useBook();
</script>
<template>
  <header class="mast">
    <div class="frame bar">
      <a href="#/" class="brand" @click.prevent="go('home')">日常台账</a>
      <nav aria-label="主导航">
        <a
          v-for="(tab, key) in pages"
          :key
          :href="link(key)"
          :aria-current="key === page ? 'page' : undefined"
          @click.prevent="go(key)"
          ><component :is="tab.icon" :size="20" />{{ tab.title }}</a
        >
      </nav>
      <div class="tools">
        <button class="search" aria-label="快速查找" title="快速查找 (Ctrl K)" @click="$emit('search')">
          <Search :size="17" /><span>搜索...</span><kbd>Ctrl K</kbd>
        </button>
        <button class="manage" aria-label="数据与备份" :title="syncStatus || '数据与备份'" @click="$emit('manage')">
          <component :is="local ? Database : syncStatus ? syncing ? CloudUpload : CloudAlert : Cloud" :size="19" /><span>{{
            saving ? "保存中" : syncStatus || "数据与备份"
          }}</span>
        </button>
        <button
          v-if="!local"
          aria-label="锁定账本"
          title="锁定账本"
          :disabled="saving"
          @click="$emit('lock')"
        >
          <LockKeyhole :size="18" />
        </button>
      </div>
    </div>
  </header>
</template>
<style scoped>
.mast {
  background: var(--paper);
  box-shadow: 0 1px 6px #193a3309;
  border-bottom: 1px solid var(--line);
}
.bar,
nav,
nav a,
.tools,
.tools button {
  display: flex;
  align-items: center;
}
.bar {
  min-height: calc(4rem + 8px);
  gap: clamp(24px, 4.5vw, 76px);
  padding-top: env(safe-area-inset-top);
}
nav {
  align-self: stretch;
  gap: clamp(22px, 2.8vw, 45px);
}
nav a {
  color: var(--ink);
  justify-content: center;
  position: relative;
  gap: 8px;
  font-size: calc(1rem + 3px);
  font-weight: 500;
  white-space: nowrap;
  height: 100%;
  padding-inline: 7px;
}
nav a[aria-current] {
  color: var(--accent);
  font-weight: 700;
}
nav a[aria-current]::after {
  content: "";
  position: absolute;
  height: 3px;
  bottom: 0;
  inset-inline: 0;
  background: currentColor;
  border-radius: 4px;
}
.tools {
  gap: 17px;
  margin-left: auto;
  white-space: nowrap;
}
.tools button {
  gap: 8px;
  min-height: 36px;
  font-size: calc(1rem + 1px);
  justify-content: center;
}
.tools .search {
  width: clamp(172px, 17vw, calc(18rem + 10px));
  padding: 0 10px;
  font-size: 1rem;
  justify-content: flex-start;
  background: var(--control);
  border: 1px solid var(--border);
  border-radius: 9px;
  color: var(--muted);
}
kbd {
  margin-left: auto;
  font: 12px var(--font-display);
  border-radius: 4px;
  background: var(--wash);
  color: var(--label);
  padding: 2px 6px;
}
.manage:before {
  content: "";
  height: 20px;
  width: 1px;
  margin-right: 10px;
  background: var(--border);
}
.tools button:hover,
nav a:hover {
  color: var(--accent);
}
@media (max-width: 1200px) {
  .bar {
    gap: 24px;
  }
  nav {
    gap: 16px;
  }
  nav a {
    font-size: 15px;
    gap: 6px;
  }
  .tools .search {
    width: auto;
    background: none;
    border: 0;
    padding: 0 5px;
  }
  .search span,
  kbd {
    display: none;
  }
  .tools {
    gap: 10px;
  }
}
@media (min-width: 761px) and (max-width: 935px) {
  .manage span,
  .manage:before {
    display: none;
  }
  .brand {
    font-size: 20px;
    gap: 6px;
  }
  .brand:before {
    width: 38px;
  }
  .bar {
    gap: 20px;
  }
  nav {
    gap: 12px;
  }
  nav a {
    padding-inline: 2px;
    font-size: 14px;
  }
}
@media (max-width: 760px) {
  .bar {
    min-height: 54px;
    gap: 5px;
  }
  nav {
    position: fixed;
    bottom: 0;
    inset-inline: 0;
    z-index: 30;
    gap: 0;
    justify-content: space-around;
    background: color-mix(in srgb, var(--paper) 97%, transparent);
    -webkit-backdrop-filter: blur(20px) saturate(140%);
    backdrop-filter: blur(20px) saturate(140%);
    border-top: 1px solid var(--line);
    box-shadow: 0 -4px 20px #193a3307;
    padding: 2px max(6px, env(safe-area-inset-right)) env(safe-area-inset-bottom)
      max(6px, env(safe-area-inset-left));
  }
  nav a {
    flex: 1;
    flex-direction: column;
    gap: 3px;
    height: 58px;
    font-size: 12px;
    color: var(--label);
  }
  nav a[aria-current]::after {
    width: 40%;
    bottom: 2px;
    margin: auto;
    height: 2.5px;
  }
  .tools {
    gap: 2px;
  }
  .tools button,
  .tools .search {
    font-size: 13px;
    min-height: 44px;
    min-width: 44px;
    gap: 5px;
  }
  .tools button :deep(svg) {
    width: 19px;
    height: 19px;
  }
  .manage:before {
    display: none;
  }
}
@media (max-width: 389px) {
  .manage span {
    display: none;
  }
}
</style>
