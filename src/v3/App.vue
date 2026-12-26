<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  watch,
} from "vue";
import { Database, KeyRound, ShieldCheck, Cloud, LockKeyhole, Table2, Search } from "lucide-vue-next";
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
  home: { title: "首页", view: Home },
  ledger: { title: "收支", view: defineAsyncComponent(() => import("./ledger/Index.vue")) },
  goals: { title: "计划", view: defineAsyncComponent(() => import("./goals/Index.vue")) },
  assets: { title: "资产", view: defineAsyncComponent(() => import("./assets/Index.vue")) },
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
watch(page, () => (document.title = pages[page.value].title + " · 日常台账"), { immediate: true });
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
    !confirm(
      "撤销 " + e.accountId + " 的“" + (e.note || "流水") + "”？关联转账和成长将一起撤销，原版本仍保留。",
    )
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
    <section v-if="loading && !step" role="status" class="loading">
      <Table2 :size="33" />正在打开日常台账…
    </section>
    <div v-else class="volume">
      <div class="cover">
        <Table2 :size="24" />
        <h1>日常台账</h1>
      </div>
      <form class="lock" @submit.prevent="open">
        <template v-if="loading"
          ><p role="status">{{ step }}</p></template
        >
        <template v-else-if="!local">
          <div class="lock-head">
            <h2>{{ migration ? "备份与迁移" : "解锁账本" }}</h2>
            <p v-if="migration">
              旧账本和新版账本将分别加密备份到项目的本地资料目录。回读核验通过后，再导入本机空白账本。已有版本会保留。
            </p>
            <p v-else>输入原工作区密码，查看五个账号的记录。</p>
          </div>
          <label
            >工作区访问密码
            <span class="field"
              ><KeyRound :size="18" /><input
                v-model="password"
                type="password"
                autocomplete="current-password"
                placeholder="请输入密码"
                required
            /></span>
          </label>
          <button class="btn primary" type="submit">
            <LockKeyhole :size="17" />{{ migration ? "解锁并备份迁移" : "解锁账本" }}
          </button>
          <small
            ><ShieldCheck :size="16" />{{
              migration
                ? "密码仅用于浏览器内解密，迁移过程不会写入云端。"
                : "在浏览器内解密，解锁不会覆盖原账本。"
            }}</small
          >
        </template>
        <button v-else class="btn primary" type="submit">重新读取本机数据</button>
        <p v-if="error" role="alert" class="negative">{{ error }}</p>
      </form>
    </div>
  </div>
  <template v-else>
    <header class="mast">
      <div class="topline">
        <a class="brand" href="#/" @click.prevent="go('home')"
          ><Table2 :size="21" /><strong>日常台账</strong></a
        >
        <nav aria-label="主导航">
          <a
            v-for="(p, key) in pages"
            :key="key"
            :href="key === 'home' ? '#/' : '#/' + key"
            :aria-current="page === key ? 'page' : undefined"
            @click.prevent="go(key)"
          >
            {{ p.title }}
          </a>
        </nav>
        <div class="tools">
          <button class="search" aria-label="快速查找" title="快速查找 (Ctrl K)" @click="searching = true">
            <Search :size="16" /><span>查找</span><kbd>Ctrl K</kbd>
          </button>
          <button class="manage" aria-label="数据与备份" title="数据与备份" @click="showBooks = true">
            <component :is="cloud ? Cloud : Database" :size="18" /><span>{{
              saving ? "保存中" : "数据与备份"
            }}</span>
          </button>
          <button v-if="!local" title="锁定账本" aria-label="锁定账本" :disabled="saving" @click="lock">
            <LockKeyhole :size="17" />
          </button>
        </div>
      </div>
    </header>
    <main>
      <div class="workbook">
        <button v-if="message" class="warning" role="alert" @click="showBooks = true">{{ message }}</button>
        <button v-if="book.unassigned.length" class="warning" @click="showBooks = true">
          有 {{ book.unassigned.length }} 笔历史支出待分配账号，点击核对。
        </button>
        <KeepAlive include="Home"><component :is="pages[page].view" @manage="showBooks = true" /></KeepAlive>
      </div>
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
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: 18px;
}
.volume {
  width: min(100%, 394px);
  padding: 30px;
  background: white;
  border: 1px solid var(--line);
  border-radius: 8px;
  box-shadow: 0 4px 18px #121e3510;
}
.cover,
.loading,
.field,
.lock small,
.brand,
.topline,
nav,
nav a,
.tools,
.tools button {
  display: flex;
  align-items: center;
}
.cover,
.loading {
  gap: 9px;
  color: var(--accent);
}
.cover h1 {
  font-weight: 600;
  font-size: 17px;
}
.lock {
  display: grid;
  gap: 20px;
  margin-top: 26px;
}
.lock-head h2 {
  font-size: 22px;
}
.lock-head p {
  font-size: 13px;
  color: var(--muted);
  margin-top: 5px;
}
.lock small {
  gap: 6px;
  font-size: 12px;
  color: var(--muted);
}
.field {
  position: relative;
  margin-top: 6px;
}
.field svg {
  position: absolute;
  left: 12px;
  color: var(--muted);
}
.lock .field input {
  width: 100%;
  padding: 10px 10px 10px 39px;
}
.lock .btn {
  min-height: 40px;
}
.mast {
  background: white;
  border-bottom: 1px solid var(--line);
}
.topline,
main {
  width: min(1260px, calc(100% - 80px));
  margin: auto;
}
.topline {
  gap: 36px;
  min-height: 59px;
}
.brand {
  font-size: 17px;
  gap: 9px;
  color: var(--ink);
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.brand svg {
  color: var(--accent);
}
nav {
  gap: 24px;
  align-self: stretch;
}
nav a {
  height: 100%;
  padding: 0 7px;
  font-size: 14px;
  color: var(--label);
  font-weight: 500;
  justify-content: center;
}
nav a[aria-current] {
  color: var(--accent);
  box-shadow: inset 0 -2px var(--accent);
  font-weight: 650;
}
.tools {
  margin-left: auto;
  gap: 12px;
}
.tools button {
  gap: 7px;
  min-height: 32px;
  justify-content: center;
  min-width: 31px;
  font-size: 13px;
  border-radius: 4px;
  color: var(--label);
}
.tools .search {
  width: 166px;
  justify-content: flex-start;
  padding: 0 9px;
  background: var(--bg);
  color: var(--muted);
  border: 1px solid var(--line);
}
kbd {
  margin-left: auto;
  line-height: 1.45;
  border: 1px solid var(--line);
  font:
    11px "Segoe UI",
    sans-serif;
  background: white;
  padding: 1px 5px;
  border-radius: 3px;
}
.tools button:hover,
nav a:hover {
  color: var(--accent);
}
main {
  padding: 28px 0 54px;
}
.warning {
  text-align: left;
  width: 100%;
  padding: 10px 14px;
  margin-bottom: 14px;
  background: #fff8e3;
  color: #83550c;
  border: 1px solid #ead9aa;
  border-radius: 4px;
}
.toast {
  position: fixed;
  bottom: 32px;
  left: 50%;
  transform: translateX(-50%);
  padding: 11px 18px;
  border-radius: 5px;
  color: white;
  max-width: 90%;
  background: #263441;
  z-index: 50;
}
@media (max-width: 1000px) {
  .topline,
  main {
    width: calc(100% - 38px);
  }
  .topline {
    gap: 25px;
  }
  .tools .search {
    width: auto;
    padding: 0 6px;
    background: transparent;
    border: none;
  }
  .search span,
  kbd {
    display: none;
  }
  nav {
    gap: 15px;
  }
}
@media (max-width: 760px) {
  .topline,
  main {
    width: calc(100% - 24px);
  }
  .topline {
    min-height: 50px;
    gap: 8px;
    padding-top: env(safe-area-inset-top);
  }
  .brand {
    font-size: 16px;
    gap: 7px;
  }
  .tools {
    gap: 6px;
  }
  .tools button {
    min-height: 38px;
  }
  main {
    padding: 18px 0 calc(74px + env(safe-area-inset-bottom));
  }
  nav {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 30;
    background: white;
    border-top: 1px solid var(--line);
    gap: 0;
    padding: 0 4px env(safe-area-inset-bottom);
  }
  nav a {
    flex: 1;
    min-height: 49px;
  }
  nav a[aria-current] {
    box-shadow: inset 0 2px var(--accent);
  }
  .toast {
    bottom: calc(64px + env(safe-area-inset-bottom));
  }
}
@media (max-width: 360px) {
  .tools .manage span {
    display: none;
  }
}
</style>
