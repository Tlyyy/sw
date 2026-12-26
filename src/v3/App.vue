<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from "vue";
import {
  House,
  ArrowRightLeft,
  Sprout,
  Layers3,
  Settings2,
  HardDrive,
  Cloud,
  LockKeyhole,
  BookOpen,
  Search,
} from "lucide-vue-next";
import { contextKey, type Page } from "./context";
import { blankBook, shanghai, voidMovement, type Book } from "./model";
import { openVault, openVerifiedBook, type Revision, type Vault } from "./vault";
import { readLegacy } from "./migrate";
import { backupAndImport } from "./transfer";
import { identity, unlock, type CloudCopy } from "./cloud";
import type { AccountId } from "../domain/types";
import Home from "./Home.vue";
import Books from "./Books.vue";
import Entries from "./Entries.vue";

const Finder = defineAsyncComponent(() => import("./Finder.vue"));
const searching = ref(false);
function shortcut(event: KeyboardEvent) {
  if (!vault.value || document.querySelector("dialog[open]") || event.isComposing) return;
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    searching.value = true;
  }
}
const pages = {
  home: { title: "首页", icon: House, view: Home },
  ledger: { title: "收支", icon: ArrowRightLeft, view: defineAsyncComponent(() => import("./ledger/Index.vue")) },
  goals: { title: "养成", icon: Sprout, view: defineAsyncComponent(() => import("./goals/Index.vue")) },
  assets: { title: "资产", icon: Layers3, view: defineAsyncComponent(() => import("./assets/Index.vue")) },
};
const local =
  (import.meta.env.DEV || import.meta.env.MODE === "test") &&
  ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
const migration = ref(!local && location.hostname === "127.0.0.1" && location.hash === "#/migrate");
const step = ref("");
const page = ref<Page>("home");
const focus = ref("");
const vault = shallowRef<Vault>();
const revision = shallowRef<Revision>({ id: 0, label: "", at: "", book: blankBook() });
const book = computed(() => revision.value.book);
const source = ref<string | null>(null);
const cloud = shallowRef<CloudCopy>();
const session = shallowRef<CryptoKey>();
const showBooks = ref(false);
const editing = ref<{ mode: "inventory" | "record"; date: string; account?: AccountId }>();
const notice = ref(""),
  error = ref(""),
  password = ref("");
const message = ref(""),
  loading = ref(true),
  saving = ref(false);
const day = ref(shanghai().slice(0, 10)),
  today = computed(() => day.value);
let timer: number | undefined, clock: number | undefined;
function updateDay() {
  day.value = shanghai().slice(0, 10);
}
function toast(text: string) {
  notice.value = text;
  clearTimeout(timer);
  timer = window.setTimeout(() => (notice.value = ""), 3500);
}
function readable(err: unknown) {
  return err instanceof Error ? err.message.slice(0, 220) : "无法保存，请检查本机存储空间";
}
async function replace(label: string, b: Book, remote?: string) {
  if (!vault.value || saving.value) return false;
  saving.value = true;
  message.value = "";
  try {
    revision.value = await vault.value.save(revision.value.id, label, b, remote);
    toast(label + "，已保存");
    return true;
  } catch (e) {
    const detail = readable(e);
    message.value = detail;
    if (document.querySelector("dialog[open]")) window.alert("未保存。" + detail);
    return false;
  } finally {
    saving.value = false;
  }
}
async function commit(label: string, mutate: (draft: Book) => void) {
  if (saving.value) return false;
  const copy = structuredClone(book.value);
  try {
    mutate(copy);
  } catch (e) {
    window.alert(readable(e));
    return false;
  }
  return replace(label, copy, revision.value.remote);
}
function go(target: Page, key = "") {
  const url = "#/" + (target === "home" ? "" : target);
  if (location.hash !== url) history.pushState({ key }, "", url);
  page.value = target;
  focus.value = key;
  window.scrollTo({ top: 0 });
}
function route() {
  const slug = location.hash.slice(2).split("?")[0];
  page.value = Object.hasOwn(pages, slug) ? (slug as Page) : "home";
  focus.value = history.state?.key || "";
}
watch(page, () => (document.title = pages[page.value].title + " · 万象册"), { immediate: true });
function record(account?: AccountId, date = today.value) {
  editing.value = { mode: "record", account, date };
}
function inventory(date = today.value) {
  editing.value = { mode: "inventory", date };
}
async function voidEntry(id: string) {
  const e = book.value.entries.find((row) => row.id === id);
  if (
    !e ||
    !confirm("撤销 " + e.accountId + " 的“" + (e.note || "流水") + "”？关联转账和成长将一起撤销，原版本仍保留。")
  )
    return;
  await commit("撤销流水", (b) => voidMovement(b, id));
}
provide(contextKey, { book, today, record, inventory, go, focus, voidEntry, commit, toast });
async function open() {
  error.value = "";
  loading.value = true;
  let db: Vault | undefined;
  let review = false;
  try {
    if (!local && !password.value) return;
    db = await openVault(local ? "wanxiang-dev-v3" : "wanxiang-books-v3");
    if (!local) {
      const result = migration.value
        ? await backupAndImport(password.value, db, (text) => (step.value = text))
        : await unlock(password.value);
      session.value = result.key;
      cloud.value = result.copy;
      if (migration.value) {
        review = !("applied" in result && result.applied);
        message.value = review
          ? "两份磁盘备份已验证。本机已有数据，请核对后选择需要的版本。"
          : "旧云端与新版备份均已回读核验，迁移到本机成功。原云端保持不变。";
        if ("receiptSaved" in result && !result.receiptSaved)
          message.value += " 核验报告未能另存，两个加密备份仍已写入。";
        migration.value = false;
        history.replaceState(null, "", "#/");
      }
    }
    const remote = cloud.value;
    revision.value = await openVerifiedBook(
      db,
      remote ? { book: remote.book, legacy: remote.legacy, remote: identity(remote.record) } : undefined,
    );
    vault.value = db;
    try {
      source.value = readLegacy(localStorage);
    } catch {
      message.value = "读取旧版存储失败，原记录未改动，请使用备份导入。";
    }
    if (review || (!revision.value.id && (source.value || cloud.value))) showBooks.value = true;
    if (cloud.value && revision.value.id && identity(cloud.value.record) !== revision.value.remote)
      message.value = "本机和云端版本不同，请在数据与备份中核对。";
  } catch (e) {
    db?.close();
    session.value = undefined;
    cloud.value = undefined;
    error.value = readable(e);
  } finally {
    password.value = "";
    step.value = "";
    loading.value = false;
  }
}
function lock() {
  searching.value = false;
  session.value = undefined;
  cloud.value = undefined;
  vault.value?.close();
  vault.value = undefined;
  showBooks.value = false;
  editing.value = undefined;
  source.value = null;
  revision.value = { id: 0, label: "", at: "", book: blankBook() };
  message.value = "";
  notice.value = "";
}
onMounted(() => {
  route();
  window.addEventListener("keydown", shortcut);
  window.addEventListener("hashchange", route);
  window.addEventListener("focus", updateDay);
  clock = window.setInterval(updateDay, 30000);
  void open();
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  clearInterval(clock);
  window.removeEventListener("keydown", shortcut);
  window.removeEventListener("hashchange", route);
  window.removeEventListener("focus", updateDay);
  vault.value?.close();
});
</script>

<template>
  <div v-if="!vault" class="gate">
    <section v-if="loading" role="status" class="muted">{{ step || "正在打开万象册…" }}</section>
    <form v-else class="panel lock" @submit.prevent="open">
      <div class="brand">万象册</div>
      <p>幻唐志 · 逍遥外传</p>
      <template v-if="!local">
        <template v-if="migration">
          <h2>备份云端并迁移到本机</h2>
          <p>
            先将旧账本加密备份到 D 盘并回读，再转换为新版。全部核验通过后才会导入空白账本。已有本机版本会保留。
          </p>
        </template>
        <label
          >工作区访问密码<input
            v-model="password"
            type="password"
            autocomplete="current-password"
            placeholder="输入原工作区密码"
            required
        /></label>
        <button class="btn primary" type="submit">
          <LockKeyhole :size="17" />{{ migration ? "解锁并备份迁移" : "解锁账本" }}
        </button>
        <small>{{
          migration
            ? "密码仅用于浏览器内解密，迁移过程不会写入云端。"
            : "验证后可核对本机与云端数据。登录不会覆盖原账本。"
        }}</small>
      </template>
      <button v-else class="btn primary" type="submit">重新读取本机数据</button>
      <p v-if="error" role="alert" class="negative">{{ error }}</p>
    </form>
  </div>
  <template v-else>
    <header class="top">
      <div class="bar">
        <a class="brand" href="#/" @click.prevent="go('home')"
          ><span class="crest"><BookOpen :size="23" :stroke-width="1.7" /></span
          ><span>万象册<small>幻唐志 · 逍遥外传</small></span></a
        >
        <nav aria-label="主导航">
          <a
            v-for="(p, key) in pages"
            :key="key"
            :href="key === 'home' ? '#/' : '#/' + key"
            :aria-current="page === key ? 'page' : undefined"
            @click.prevent="go(key)"
          >
            <component :is="p.icon" :size="20" />{{ p.title }}
          </a>
        </nav>
        <div class="tools">
          <button class="lookup" aria-label="快速查找" title="快速查找 (Ctrl K)" @click="searching = true">
            <Search :size="17" /><span>查找资产</span><kbd>Ctrl K</kbd>
          </button>
          <button class="mode" @click="showBooks = true">
            <component :is="cloud ? Cloud : HardDrive" :size="17" />{{
              saving ? "保存中" : cloud ? "手动同步" : "本机账本"
            }}
          </button>
          <button class="icon-btn" aria-label="数据与备份" title="数据与备份" @click="showBooks = true">
            <Settings2 :size="21" />
          </button>
        </div>
      </div>
    </header>
    <main>
      <button v-if="message" class="warning" role="alert" @click="showBooks = true">{{ message }}</button>
      <button v-if="book.unassigned.length" class="warning" @click="showBooks = true">
        有 {{ book.unassigned.length }} 笔历史支出待分配账号，点击核对。
      </button>
      <component :is="pages[page].view" @manage="showBooks = true" />
    </main>
    <Finder v-if="searching" @close="searching = false" />
    <Entries v-if="editing" v-bind="editing" @close="editing = undefined" />
    <Books
      v-if="showBooks"
      :revision="revision"
      :vault="vault"
      :legacy="source"
      :session="session"
      :remote="cloud"
      :replace="replace"
      @cloud="cloud = $event"
      @close="showBooks = false"
      @lock="lock"
    />
    <div v-if="notice" role="status" class="toast">{{ notice }}</div>
  </template>
</template>
<style scoped>
.gate {
  background: linear-gradient(154deg, #0f3d35, #12624e);
  color: #103931;
}
.gate .lock {
  border-top: 4px solid #d8b66f;
  box-shadow: 0 20px 70px #031d1745;
}
.gate > section {
  color: white;
}
.gate {
  display: grid;
  place-items: center;
  min-height: 100dvh;
  padding: 16px;
}
.lock {
  display: grid;
  gap: 16px;
  width: min(100%, 400px);
  padding: 32px;
}
.lock p,
.lock small {
  font-size: 14px;
  color: var(--muted);
}
.lock p.negative {
  color: var(--red);
}
.lock label {
  display: grid;
  gap: 6px;
  margin-top: 8px;
}
.lock input {
  width: 100%;
}
.top {
  position: sticky;
  top: 0;
  z-index: 20;
  background: #fffffffa;
  border-bottom: 1px solid #d9e1dc;
  box-shadow: 0 2px 12px #19393104;
  padding-top: env(safe-area-inset-top);
}
.bar,
main {
  width: min(1260px, calc(100% - 72px));
  margin: auto;
}
.bar {
  display: grid;
  grid-template-columns: minmax(200px, 1fr) auto minmax(300px, 1fr);
  align-items: center;
  height: 76px;
}
.brand {
  font-family: var(--font-display);
  font-size: 25px;
  letter-spacing: 0.08em;
  color: #103d36;
  font-weight: bold;
  line-height: 1.16;
  display: flex;
  align-items: center;
  gap: 11px;
  white-space: nowrap;
}
.brand small {
  display: block;
  font-family: "Microsoft YaHei", sans-serif;
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.1em;
  margin-top: 4px;
  color: var(--muted);
}
.crest {
  display: grid;
  place-items: center;
  width: 42px;
  height: 44px;
  color: #ffe4ac;
  background: #105a4b;
  border-radius: 13px 5px;
  box-shadow:
    inset 0 0 0 3px #105a4b,
    inset 0 0 0 4px #d8c5997a;
}
.lookup {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 7px 10px;
  font-size: 13px;
  color: var(--muted);
  background: var(--bg);
  border: 1px solid #e4e9e5;
  border-radius: 10px;
  margin-right: 8px;
}
.lookup:hover {
  border-color: var(--accent);
  color: var(--accent);
}
kbd {
  border: 1px solid #d4dcd8;
  border-radius: 5px;
  padding: 0 5px;
  background: #fff;
  font: 11px/18px system-ui;
  margin-left: 10px;
}
@media (max-width: 1190px) {
  .lookup {
    background: transparent;
    border: 0;
    margin: 0;
    padding: 8px;
  }
  .lookup span,
  kbd {
    display: none;
  }
  .bar {
    grid-template-columns: 1fr auto 1fr;
  }
}
.tools,
.mode,
nav,
nav a {
  display: flex;
  align-items: center;
}
.tools {
  justify-content: flex-end;
  gap: 12px;
}
.mode {
  gap: 7px;
  font-size: 13px;
  color: var(--muted);
}
.mode:hover {
  color: var(--accent);
}
nav {
  height: 100%;
  gap: 14px;
}
nav a {
  position: relative;
  gap: 9px;
  justify-content: center;
  padding: 0 17px;
  height: 41px;
  border-radius: 11px;
  font-size: 16px;
  color: var(--muted);
  font-weight: 540;
}
nav a[aria-current],
nav a:hover {
  color: var(--accent);
}
nav a[aria-current] {
  font-weight: 700;
  background: #e4f1eb;
}
main {
  padding: 27px 0 60px;
}
.warning {
  display: block;
  width: 100%;
  padding: 12px 16px;
  margin-bottom: 18px;
  color: #955119;
  border-radius: 12px;
  background: #fff0d8;
  text-align: left;
}
.toast {
  position: fixed;
  z-index: 50;
  bottom: 32px;
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: 90%;
  padding: 12px 22px;
  border-radius: 12px;
  font-size: 14px;
  background: var(--ink);
  color: white;
  box-shadow: 0 5px 15px #153d3a26;
}
@media (max-width: 1060px) {
  .bar,
  main {
    width: calc(100% - 40px);
  }
  nav a {
    padding: 0 10px;
  }
  nav {
    gap: 14px;
  }
}
@media (max-width: 760px) {
  .bar,
  main {
    width: calc(100% - 32px);
  }
  .bar {
    display: flex;
    height: 62px;
    justify-content: space-between;
  }
  main {
    padding: 16px 0 calc(94px + env(safe-area-inset-bottom));
  }
  .brand {
    font-size: 21px;
    gap: 8px;
  }
  .brand small {
    font-size: 9px;
    letter-spacing: 0.02em;
  }
  .crest {
    width: 35px;
    height: 37px;
  }
  .lookup {
    padding: 5px;
  }
  .tools {
    gap: 5px;
  }
  .mode {
    font-size: 12px;
  }
  nav {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    height: auto;
    padding: 6px 0 calc(6px + env(safe-area-inset-bottom));
    background: var(--paper);
    border-top: 1px solid var(--line);
    gap: 0;
  }
  nav a {
    gap: 3px;
    flex: 1;
    flex-direction: column;
    font-size: 12px;
    min-height: 50px;
  }
  nav a[aria-current] {
    background: transparent;
  }
  nav a[aria-current] svg {
    stroke-width: 2.4px;
  }
  nav {
    box-shadow: 0 -6px 20px #10282005;
  }
  .toast {
    bottom: calc(85px + env(safe-area-inset-bottom));
  }
}
</style>
