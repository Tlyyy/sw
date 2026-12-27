<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, onMounted, provide, shallowRef } from "vue";
import { contextKey, type Page } from "./context";
import type { AccountId } from "../domain/types";
import { useSession } from "./shell/useSession";
import { useNavigation } from "./shell/navigation";
import Masthead from "./shell/Masthead.vue";
import Gate from "./shell/Gate.vue";
import Home from "./home/Home.vue";

const Books = defineAsyncComponent(() => import("./storage/Books.vue"));
const Finder = defineAsyncComponent(() => import("./shell/Finder.vue"));
const Entries = defineAsyncComponent(() => import("./entries/Entries.vue"));
const views = {
  home: Home,
  ledger: defineAsyncComponent(() => import("./ledger/Index.vue")),
  goals: defineAsyncComponent(() => import("./goals/Index.vue")),
  assets: defineAsyncComponent(() => import("./assets/Index.vue")),
} satisfies Record<Page, unknown>;

const { page, focus, go } = useNavigation();
const {
  vault,
  revision,
  cloud,
  session,
  error,
  warning,
  saving,
  syncStatus,
  stockConflicts,
  resolveStock,
  dataConflicts,
  resolveData,
  syncing,
  syncWarning,
  pauseSync,
  retrySync,
  loading,
  notice,
  open,
  lock,
  replace,
  book,
  today,
  commit,
  toast,
  voidEntry,
} = useSession();
type Overlay =
  { mode: "books" | "search" } | { mode: "record" | "inventory"; date: string; account?: AccountId };
const overlay = shallowRef<Overlay>();
function record(account?: AccountId, date = today.value) {
  overlay.value = { mode: "record", account, date };
}
function inventory(date = today.value, account?: AccountId) {
  overlay.value = { mode: "inventory", date, account };
}
function manage() {
  overlay.value = { mode: "books" };
}
function search() {
  overlay.value = { mode: "search" };
}
function close() {
  overlay.value = undefined;
}
function retry() {
  close();
  retrySync();
}
function logout() {
  close();
  lock();
}
function shortcut(event: KeyboardEvent) {
  if (!vault.value || overlay.value || event.isComposing || document.querySelector("dialog[open]")) return;
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    search();
  }
}
onMounted(() => window.addEventListener("keydown", shortcut));
onBeforeUnmount(() => window.removeEventListener("keydown", shortcut));
provide(contextKey, { book, today, record, inventory, go, focus, voidEntry, commit, toast });
</script>

<template>
  <Gate v-if="!vault" :loading :error @open="open" />
  <template v-else>
    <Masthead :page :saving :sync-status :syncing @manage="manage" @search="search" @lock="logout" />
    <main class="frame">
      <button v-if="warning" class="warning" role="alert" @click="manage">{{ warning }}</button>
      <KeepAlive include="Home"><component :is="views[page]" @manage="manage" /></KeepAlive>
    </main>
    <Finder v-if="overlay?.mode === 'search'" @close="close" />
    <Entries v-if="overlay && 'date' in overlay" v-bind="overlay" @close="close" />
    <Books
      v-if="overlay?.mode === 'books'"
      :revision
      :vault
      :session
      :remote="cloud"
      :replace
      :syncing
      :sync-warning
      :stock-conflicts
      :data-conflicts
      @resolve-stock="resolveStock"
      @resolve-data="resolveData"
      @pause="pauseSync"
      @retry="retry"
      @cloud="cloud = $event"
      @close="close"
      @lock="logout"
    />
    <Transition name="status"
      ><div v-if="notice" role="status" class="toast">{{ notice }}</div></Transition
    >
  </template>
</template>
<style scoped>
main {
  padding-block: 18px 40px;
}
@media (min-width: 1081px) {
  main {
    display: flex;
    flex-direction: column;
    flex: 1 0 auto;
    padding-block: 18px;
  }
  main > :deep(.page) {
    flex: 1 0 auto;
  }
}
.warning {
  text-align: left;
  width: 100%;
  padding: 10px 14px;
  margin-bottom: 14px;
  background: var(--warning-bg);
  color: var(--warning-text);
  border: 1px solid var(--warning-line);
  border-radius: 9px;
}
.toast {
  position: fixed;
  bottom: 32px;
  left: 50%;
  transform: translateX(-50%);
  padding: 11px 18px;
  border-radius: 10px;
  color: white;
  max-width: 90%;
  width: max-content;
  background: #133a34;
  z-index: 50;
  box-shadow: 0 5px 18px #102c2522;
}
.status-enter-active,
.status-leave-active {
  transition:
    opacity 0.2s,
    translate 0.2s;
}
.status-enter-from,
.status-leave-to {
  opacity: 0;
  translate: 0 6px;
}
@media (max-width: 760px) {
  main {
    padding-block: 15px calc(95px + env(safe-area-inset-bottom));
  }
  .toast {
    bottom: calc(74px + env(safe-area-inset-bottom));
  }
}
</style>
