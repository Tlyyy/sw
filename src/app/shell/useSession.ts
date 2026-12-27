import { computed, onMounted, onBeforeUnmount, ref, shallowRef } from "vue";
import { blankBook, shanghai, voidMovement, type Book } from "../model";
import { openVault, openVerifiedBook, type Revision, type Vault } from "../storage/vault";
import { identity, unlock, type CloudCopy } from "../storage/cloud";
import { pendingGems } from "../storage/gemSync";
import { useGemSync } from "../storage/useGemSync";

// The sandbox stays separate. A deliberate switch opens the locked cloud
// workspace in its own vault. Tests never opt in through a URL.
const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
export const canSwitch = loopback && import.meta.env.DEV && import.meta.env.MODE === "development";
const linked = canSwitch && new URLSearchParams(location.search).get("cloud") === "1";
export const local = loopback && (import.meta.env.DEV || import.meta.env.MODE === "test") && !linked;

const emptyRevision = (): Revision => ({ id: 0, label: "", at: "", book: blankBook() });
const gameDate = () => shanghai().slice(0, 10);
function readable(err: unknown) {
  return err instanceof Error ? err.message.slice(0, 220) : "无法保存，请检查本机存储空间";
}

export function useSession() {
  const vault = shallowRef<Vault>();
  const revision = shallowRef(emptyRevision());
  const book = computed(() => revision.value.book);
  const cloud = shallowRef<CloudCopy>();
  const session = shallowRef<CryptoKey>();
  const saving = ref(false);
  const loading = ref(local);
  const error = ref("");
  const notice = ref("");
  const day = ref(gameDate());
  const today = computed(() => day.value);
  const gems = useGemSync({ vault, revision, cloud, session, saving, toast });
  const warning = computed(
    () =>
      error.value ||
      gems.warning.value ||
      (!gems.active.value && cloud.value && identity(cloud.value.record) !== revision.value.remote
        ? "本机和云端版本不同，点击核对账本。"
        : ""),
  );
  let timer: number | undefined;
  let clock: number | undefined;
  function updateDay() {
    day.value = gameDate();
  }
  function toast(text: string) {
    notice.value = text;
    clearTimeout(timer);
    timer = window.setTimeout(() => (notice.value = ""), 3200);
  }
  async function open(password = "") {
    if (!local && !password) return;
    loading.value = true;
    error.value = "";
    let db: Vault | undefined;
    try {
      const auth = local ? undefined : await unlock(password);
      db = await openVault(local ? "wanxiang-dev-v3" : "wanxiang-books-v3");
      revision.value = await openVerifiedBook(
        db,
        auth && {
          book: auth.copy.book,
          remote: identity(auth.copy.record),
        },
      );
      cloud.value = auth?.copy;
      session.value = auth?.key;
      vault.value = db;
      if (auth) void gems.sync(auth.copy);
    } catch (e) {
      db?.close();
      error.value = readable(e);
    } finally {
      loading.value = false;
    }
  }
  function lock() {
    gems.reset();
    clearTimeout(timer);
    session.value = undefined;
    cloud.value = undefined;
    vault.value?.close();
    vault.value = undefined;
    revision.value = emptyRevision();
    error.value = notice.value = "";
  }
  async function replace(label: string, value: Book, remote?: string, queued?: string[]) {
    if (!vault.value || saving.value) return false;
    saving.value = true;
    error.value = "";
    try {
      revision.value = await vault.value.save(revision.value.id, label, value, remote, queued);
      if (!queued) gems.reset();
      if (queued?.length) gems.schedule();
      toast(queued?.length ? "已保存到本机，宝石待同步" : label + "，已保存");
      return true;
    } catch (e) {
      error.value = readable(e);
      if (document.querySelector("dialog[open]")) window.alert("未保存。" + error.value);
      return false;
    } finally {
      saving.value = false;
    }
  }
  async function commit(label: string, mutate: (draft: Book) => void) {
    await gems.beforeEdit();
    if (saving.value) return false;
    const copy = structuredClone(book.value);
    try {
      mutate(copy);
    } catch (e) {
      window.alert(readable(e));
      return false;
    }
    const queued = session.value
      ? pendingGems(book.value, copy, revision.value.pendingGems)
      : undefined;
    return replace(label, copy, revision.value.remote, queued);
  }
  async function voidEntry(id: string) {
    const e = book.value.entries.find((row) => row.id === id);
    if (
      e &&
      confirm(
        "撤销 " + e.accountId + " 的“" + (e.note || "流水") + "”？关联转账和成长将一起撤销，原版本仍保留。",
      )
    )
      await commit("撤销流水", (draft) => voidMovement(draft, id));
  }
  onMounted(() => {
    window.addEventListener("focus", updateDay);
    clock = window.setInterval(updateDay, 30000);
    if (local) void open();
  });
  onBeforeUnmount(() => {
    window.removeEventListener("focus", updateDay);
    clearTimeout(timer);
    clearInterval(clock);
    session.value = undefined;
    vault.value?.close();
  });
  return {
    vault,
    revision,
    cloud,
    session,
    error,
    warning,
    saving,
    gemStatus: gems.status,
    syncing: gems.active,
    syncWarning: gems.warning,
    pauseSync: gems.pause,
    retrySync() {
      gems.reset();
      gems.schedule(0);
    },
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
  };
}
