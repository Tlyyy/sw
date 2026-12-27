import { computed, onMounted, onBeforeUnmount, ref, shallowRef } from "vue";
import { blankBook, shanghai, voidMovement, type Book } from "../model";
import { openVault, openVerifiedBook, type Revision, type SyncState, type Vault } from "../storage/vault";
import { fetchCopy, identity, unlock, type CloudCopy } from "../storage/cloud";
import { pendingData, resolveDataConflict, type DataConflict } from "../storage/dataSync";
import { pendingStock, reading, resolveReading, sameReading, type StockConflict } from "../storage/stockSync";
import { pendingLabel } from "../storage/autoSync";
import { useAutoSync } from "../storage/useAutoSync";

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
  const resolving = ref(false);
  const loading = ref(local);
  const error = ref("");
  const notice = ref("");
  const day = ref(gameDate());
  const today = computed(() => day.value);
  const auto = useAutoSync({ vault, revision, cloud, session, saving, toast });
  const warning = computed(
    () =>
      error.value ||
      auto.warning.value ||
      (!auto.active.value && cloud.value && identity(cloud.value.record) !== revision.value.remote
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
      if (auth) void auto.sync(auth.copy);
    } catch (e) {
      db?.close();
      error.value = readable(e);
    } finally {
      loading.value = false;
    }
  }
  function lock() {
    auto.reset();
    clearTimeout(timer);
    session.value = undefined;
    cloud.value = undefined;
    vault.value?.close();
    vault.value = undefined;
    revision.value = emptyRevision();
    error.value = notice.value = "";
  }
  async function replace(label: string, value: Book, remote?: string, queued?: SyncState) {
    if (!vault.value || saving.value) return false;
    saving.value = true;
    error.value = "";
    try {
      revision.value = await vault.value.save(revision.value.id, label, value, remote, queued);
      const pending = pendingLabel(queued);
      if (!queued) auto.reset();
      if (pending) auto.schedule();
      toast(pending ? "已保存到本机，" + pending + "待同步" : label + "，已保存");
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
    await auto.beforeEdit();
    if (saving.value) return false;
    const copy = structuredClone(book.value);
    try {
      mutate(copy);
    } catch (e) {
      window.alert(readable(e));
      return false;
    }
    const current = revision.value;
    if (!session.value) return replace(label, copy);
    const verified = cloud.value && current.remote === identity(cloud.value.record);
    return replace(label, copy, current.remote, {
      pendingGems: current.pendingGems,
      pendingData: pendingData(current.book, copy, current.pendingData, auto.submittedData()),
      dataBase: current.dataBase ?? (verified ? cloud.value?.book : undefined),
      pendingStock: pendingStock(
        current.book.snapshots,
        copy.snapshots,
        current.pendingStock,
        auto.submitted(),
      ),
      stockBase: current.stockBase ?? (verified ? cloud.value?.book.snapshots : undefined),
    });
  }
  async function resolveRow(row: StockConflict | DataConflict, side: "local" | "remote") {
    const key = session.value;
    const current = revision.value;
    if (!key || resolving.value || saving.value || auto.active.value) return;
    resolving.value = true;
    try {
      const fresh = await fetchCopy(key);
      if (session.value !== key || revision.value !== current || saving.value || auto.active.value) return;
      const queued: SyncState = {
        pendingGems: current.pendingGems,
        pendingStock: current.pendingStock,
        stockBase: current.stockBase,
        pendingData: current.pendingData,
        dataBase: current.dataBase,
      };
      let value: Book;
      let subject: string;
      if ("key" in row) {
        const resolved = resolveDataConflict(current.book, fresh.book, current.pendingData ?? [], row, side);
        value = resolved.book;
        queued.pendingData = resolved.pending;
        // The selected asset now supersedes any gem-only queue from an older release.
        const changes = new Set(
          current.book.changes.filter((c) => "asset/" + c.assetId === row.key).map((c) => c.id),
        );
        queued.pendingGems = current.pendingGems?.filter((id) => !changes.has(id));
        subject = row.label;
      } else {
        if (!sameReading(reading(fresh.book.snapshots, row.date, row.id), row.remote))
          throw new Error("云端盘点已变，请核对最新记录。");
        const resolved = resolveReading(current.book.snapshots, current.pendingStock ?? [], row, side);
        value = { ...current.book, snapshots: resolved.days };
        queued.pendingStock = resolved.pending;
        subject = row.id + " · " + row.date + " 库存";
      }
      const label = subject + (side === "local" ? " · 保留本机" : " · 采用云端");
      if (await replace(label, value, current.remote, queued)) {
        auto.reset();
        auto.schedule(0);
      }
    } catch (e) {
      if (session.value === key) {
        auto.schedule(0);
        window.alert(readable(e));
      }
    } finally {
      resolving.value = false;
    }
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
    syncStatus: auto.status,
    syncing: computed(() => auto.active.value || resolving.value),
    syncWarning: auto.warning,
    stockConflicts: auto.conflicts,
    dataConflicts: auto.dataConflicts,
    resolveStock: resolveRow,
    resolveData: resolveRow,
    pauseSync: auto.pause,
    retrySync() {
      auto.reset();
      auto.schedule(0);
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
