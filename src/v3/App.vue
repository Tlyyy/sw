<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from "vue";
import { Database, KeyRound, ShieldCheck, Cloud, LockKeyhole, BookOpen, Search } from "lucide-vue-next";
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
import { catalog } from "../data/catalog";
import { buildPetViews } from "../domain/pets";
import { publicAsset } from "../utils/publicAsset";
import Portrait from "./assets/Portrait.vue";
import { skillIcon } from "./assets/archive";

const coverPets = buildPetViews(catalog)
  .filter((pet) => pet.accountId === "FC" && pet.beastType)
  .reverse();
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
  home: { title: "首页", icon: "乘胜", view: Home },
  ledger: { title: "收支", icon: "高级审判", view: defineAsyncComponent(() => import("./ledger/Index.vue")) },
  goals: { title: "养成", icon: "高级幸运", view: defineAsyncComponent(() => import("./goals/Index.vue")) },
  assets: { title: "资产", icon: "体魄", view: defineAsyncComponent(() => import("./assets/Index.vue")) },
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
    <section v-if="loading && !step" role="status" class="loading"><BookOpen :size="33" />正在打开万象册…</section>
    <div v-else class="volume">
      <div class="cover">
        <h1>万象册</h1>
        <p>幻唐志 · 逍遥外传</p>
        <div class="lineup"><Portrait v-for="p in coverPets" :key="p.id" :asset="p" /></div>
      </div>
      <form class="lock" @submit.prevent="open">
        <template v-if="loading"
          ><p role="status">{{ step }}</p></template
        >
        <template v-else-if="!local">
          <div class="lock-head">
            <h2>{{ migration ? "备份与迁移" : "解锁账本" }}</h2>
            <p v-if="migration">
              旧账本和新版账本将分别加密备份到 D 盘。回读核验通过后，再导入本机空白账本。已有版本会保留。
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
              migration ? "密码仅用于浏览器内解密，迁移过程不会写入云端。" : "在浏览器内解密，解锁不会覆盖原账本。"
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
      <a class="brand" href="#/" @click.prevent="go('home')"
        ><strong>万象册</strong><small>幻唐志 · 逍遥外传</small></a
      >
      <nav aria-label="主导航">
        <a
          v-for="(p, key) in pages"
          :key="key"
          :href="key === 'home' ? '#/' : '#/' + key"
          :aria-current="page === key ? 'page' : undefined"
          @click.prevent="go(key)"
        >
          <img :src="publicAsset(skillIcon(p.icon)!)" alt="" />{{ p.title }}
        </a>
      </nav>
      <div class="tools">
        <button aria-label="快速查找" title="快速查找 (Ctrl K)" @click="searching = true">
          <Search :size="18" />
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
    </header>
    <main>
      <div class="game-window">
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
  padding: 22px;
}
.volume,
.game-window {
  padding: 16px;
  position: relative;
  border-radius: 18px;
  border: 3px solid #8cc2ed;
  background: linear-gradient(#75a3ce, var(--bg) 44px, var(--bg) calc(100% - 48px), #6a9ece);
  box-shadow:
    inset 0 0 0 1px #85b4e4,
    0 0 0 1px #6198d4,
    0 3px 10px #043162;
}
.volume {
  width: min(100%, 465px);
  padding: 22px 28px 25px;
}
.loading,
.lock small,
.field,
.mast,
.brand,
nav,
nav a,
.tools,
.tools button,
.lineup {
  display: flex;
  align-items: center;
}
.loading {
  gap: 16px;
  color: #fff4c4;
}
.volume h1,
.brand strong {
  color: white;
  font: 700 30px/1.2 var(--font-display);
  letter-spacing: 0.03em;
  text-shadow: var(--title);
}
.cover {
  text-align: center;
}
.cover h1 {
  font-size: 46px;
  padding: 15px 0 6px;
}
.cover p {
  color: white;
  text-shadow: 0 1px var(--ink);
  font-size: 15px;
  letter-spacing: 0.16em;
  margin-bottom: 16px;
}
.cover {
  margin: -22px -28px 25px;
  border-radius: 14px 14px 0 0;
  background: linear-gradient(#6198d4, #7cb6eb 25%, #94c0ef);
  box-shadow:
    inset 0 1px 6px #87e2ff,
    0 2px #4987ce,
    0 3px #edffff;
  padding: 9px 12px 0;
}
.lineup {
  justify-content: center;
  gap: 8px;
  transform: translateY(9px);
}
.lineup .portrait {
  --portrait: clamp(55px, 15vw, 77px);
  box-shadow:
    0 0 0 2px #f5faff,
    0 0 0 4px #4e8fd3,
    0 5px 9px #28487991;
}
.lineup .portrait:nth-child(2) {
  --portrait: clamp(72px, 20vw, 96px);
  z-index: 1;
  box-shadow:
    0 0 0 3px var(--select-line),
    0 0 0 4px var(--border),
    0 6px 9px #28487991;
}
.lock {
  display: grid;
  gap: 16px;
}
.lock-head {
  text-align: center;
}
.lock-head h2 {
  font-size: 22px;
  margin: 8px 0 4px;
}
.lock-head p {
  font-size: 14px;
}
.lock small {
  gap: 5px;
  justify-content: center;
  color: var(--ink);
  font-size: 13px;
}
.lock label {
  font-weight: 600;
  font-size: 14px;
}
.field {
  position: relative;
  margin-top: 6px;
}
.field svg {
  position: absolute;
  left: 13px;
  color: var(--muted);
}
.lock .field input {
  width: 100%;
  padding: 12px 12px 12px 42px;
  box-shadow: var(--inset);
}
.lock .btn {
  min-height: 48px;
  font-size: 18px;
  letter-spacing: 0.06em;
}
.mast,
main {
  width: min(1250px, calc(100% - 60px));
  margin: auto;
}
.mast {
  justify-content: space-between;
  gap: 18px;
  padding: 21px 1px 22px;
}
.brand {
  gap: 9px;
  border-radius: 12px;
  color: #deeeff;
  width: 230px;
}
.brand small {
  font-size: 12px;
  letter-spacing: 0.05em;
  padding-left: 4px;
}
nav {
  gap: 8px;
  justify-content: center;
}
nav a {
  color: #e8f6ff;
  justify-content: center;
  gap: 9px;
  padding: 5px 18px 5px 6px;
  font-weight: 700;
  font-size: 17px;
  letter-spacing: 0.08em;
  background: var(--button);
  border: 1px solid #67a3d2;
  border-radius: 7px;
  box-shadow: var(--rim);
  text-shadow: 0 1px var(--ink);
}
nav img {
  width: 38px;
  height: 38px;
  border-radius: 7px;
  box-shadow:
    0 0 0 1px #133667,
    0 0 0 2px #6199d9;
}
nav a[aria-current] {
  background: var(--selected);
  color: var(--ink);
  text-shadow: none;
  border-color: var(--select-line);
  box-shadow:
    inset 0 0 0 1px var(--select-line),
    0 2px 3px #043162;
}
nav a[aria-current] img {
  box-shadow:
    0 0 0 1px var(--border),
    0 0 0 2px var(--select-line);
}
.tools {
  gap: 10px;
  justify-content: flex-end;
  width: 230px;
}
.tools button {
  gap: 7px;
  justify-content: center;
  color: #d8edff;
  font-size: 14px;
  border-radius: 20px;
  min-height: 38px;
  min-width: 38px;
  background: #091e4280;
  border: 1px solid #4877a8;
  box-shadow:
    inset 0 2px 4px #04183c80,
    0 1px 0 #70b8ff47;
}
.tools .manage {
  padding: 0 14px;
}
main {
  padding-bottom: 50px;
}
.warning {
  display: block;
  width: 100%;
  margin-bottom: 12px;
  text-align: left;
  border: 1px solid #c4893c;
  padding: 12px;
  background: var(--select-line);
  border-radius: 6px;
  color: var(--red);
}
.toast {
  position: fixed;
  bottom: 32px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 50;
  width: max-content;
  max-width: 90%;
  padding: 12px 20px;
  color: #fff0b8;
  background: #102859f2;
  border: 1px solid #eac576;
  border-radius: 9px;
  box-shadow: 0 5px 24px #0004;
}
@media (hover: hover) {
  .tools button:hover,
  nav a:hover {
    filter: brightness(1.15);
    color: #fff6ad;
  }
  nav a[aria-current]:hover {
    color: var(--ink);
  }
}
@media (max-width: 1090px) {
  .brand,
  .tools {
    width: auto;
  }
  .brand {
    flex-direction: column;
    gap: 0;
  }
  .brand strong {
    font-size: 28px;
  }
  .brand small {
    font-size: 10px;
  }
  nav a {
    padding-right: 12px;
    font-size: 15px;
  }
  nav img {
    width: 32px;
    height: 32px;
  }
  .mast,
  main {
    width: calc(100% - 38px);
  }
  .tools {
    gap: 6px;
  }
  .tools .manage {
    padding: 0 10px;
  }
}
@media (max-width: 895px) {
  .tools .manage {
    padding: 0;
  }
  .manage span {
    display: none;
  }
  nav {
    gap: 5px;
  }
  nav a {
    gap: 6px;
    padding-right: 9px;
  }
}
@media (max-width: 760px) {
  .mast,
  main {
    width: calc(100% - 24px);
  }
  .mast {
    padding: calc(12px + env(safe-area-inset-top)) 4px 14px;
    gap: 6px;
  }
  .brand {
    align-items: flex-start;
    gap: 3px;
  }
  .brand small {
    font-size: 10px;
  }
  .tools .manage {
    padding: 0 9px;
  }
  .manage span {
    display: block;
    font-size: 12px;
  }
  main {
    padding-bottom: calc(98px + env(safe-area-inset-bottom));
  }
  .game-window {
    padding: 10px 8px;
    border-width: 2px;
    border-radius: 13px;
    box-shadow:
      inset 0 0 0 1px #69aff2,
      0 0 0 2px #2366aa,
      0 0 0 3px #70b9e7,
      0 0 0 4px #102c5f;
  }
  nav {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 30;
    background: linear-gradient(#053764, #043162);
    border-top: 2px solid #78c3f1;
    box-shadow: 0 -3px 8px #112c6047;
    padding: 4px 8px calc(5px + env(safe-area-inset-bottom));
  }
  nav a {
    flex: 1;
    flex-direction: column;
    background: none;
    padding: 3px 0;
    font-size: 12px;
    box-shadow: none;
    border: none;
    gap: 3px;
    border-radius: 8px;
  }
  nav a[aria-current] {
    background: transparent;
    box-shadow: none;
    color: var(--select-line);
    text-shadow: none;
  }
  nav img {
    width: 33px;
    height: 33px;
  }
  nav a[aria-current] img {
    box-shadow:
      0 0 0 2px var(--select-line),
      0 0 11px #47e0d3;
  }
  .toast {
    bottom: calc(85px + env(safe-area-inset-bottom));
  }
}
@media (max-width: 380px) {
  .manage span {
    display: none;
  }
  .volume {
    padding-inline: 14px;
  }
  .cover {
    margin-inline: -14px;
  }
}
</style>
