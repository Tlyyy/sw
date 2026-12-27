import { computed, onBeforeUnmount, onMounted, ref, shallowRef, type Ref } from "vue";
import { canonicalStringify } from "../../sync/crypto";
import { fetchCopy, identity, publishCopy, type CloudCopy } from "./cloud";
import { GemSyncConflict } from "./gemSync";
import { pendingLabel, planAutoSync } from "./autoSync";
import type { StockAttempt, StockConflict } from "./stockSync";
import type { DataAttempt, DataConflict } from "./dataSync";
import type { Revision, Vault } from "./vault";

interface Context {
  vault: Ref<Vault | undefined>;
  revision: Ref<Revision>;
  session: Ref<CryptoKey | undefined>;
  cloud: Ref<CloudCopy | undefined>;
  saving: Ref<boolean>;
  toast: (message: string) => void;
}

export function useAutoSync({ vault, revision, session, cloud, saving, toast }: Context) {
  const active = ref(false);
  const warning = ref("");
  const conflicts = shallowRef<StockConflict[]>([]);
  const dataConflicts = shallowRef<DataConflict[]>([]);
  const pending = computed(() => pendingLabel(revision.value));
  const status = computed(() => (pending.value ? pending.value + (active.value ? "同步中" : "待同步") : ""));
  let submitted: StockAttempt | undefined;
  let submittedData: DataAttempt | undefined;
  let paused = false;
  let conflict = false;
  let lastRead = 0;
  let backoff = 5000;
  let retry: number | undefined;
  let interval: number | undefined;
  let ack: Promise<Revision> | undefined;

  function reset() {
    clearTimeout(retry);
    conflicts.value = [];
    dataConflicts.value = [];
    submitted = undefined;
    submittedData = undefined;
    conflict = false;
    warning.value = "";
    backoff = 5000;
  }
  function schedule(delay = 250) {
    clearTimeout(retry);
    if (!session.value || paused || active.value) return;
    retry = window.setTimeout(() => void sync(), delay);
  }

  // Only the short IndexedDB acknowledgement needs to precede another local edit.
  // Network requests never block the editing forms.
  async function beforeEdit() {
    if (ack) await ack.catch(() => undefined);
  }

  async function sync(known?: CloudCopy) {
    const key = session.value;
    const db = vault.value;
    if (!key || !db || paused || active.value) return;
    if (saving.value) return schedule();
    clearTimeout(retry);
    let start = revision.value;
    const sameSession = () => session.value === key && vault.value === db;
    const stale = () => !sameSession() || saving.value || start !== revision.value;
    let again = false;
    active.value = true;
    lastRead = Date.now();
    try {
      if (!known) {
        // Other tabs share this vault. Adopt their newer saved state before planning.
        const latest = await db.read();
        if (stale()) return;
        if (latest.id > start.id) {
          revision.value = start = latest;
          reset();
        }
        if (!navigator.onLine) throw new Error("网络已断开");
      }
      const current = known ?? (await fetchCopy(key));
      if (stale()) return;
      cloud.value = current;
      const base = identity(current.record);
      if (
        !pendingLabel(start) &&
        (!start.remote || (base === start.remote && start.stockBase && start.dataBase === start.book))
      )
        return reset();
      const plan = planAutoSync(start, current.book);
      const beforeWrite = async () => {
        // Recheck after encryption, immediately before submitting to Instant.
        if (stale()) throw new Error("同步期间本机账本已更新");
        const latest = await db.read();
        if (stale()) throw new Error("同步期间本机账本已更新");
        if (latest.id !== start.id) throw new GemSyncConflict("其他窗口已更新账本，请刷新。");
        if (start.pendingStock?.length && plan.upload)
          submitted = { from: current.book.snapshots, to: plan.upload.snapshots };
        if (start.pendingData?.length && plan.upload) submittedData = { from: current.book, to: plan.upload };
      };
      const confirmed = plan.upload ? await publishCopy(key, base, plan.upload, beforeWrite) : current;
      if (stale()) return;
      cloud.value = confirmed;
      // Preserve the warning if unrelated parts of the two books still differ.
      const matches = canonicalStringify(plan.local) === canonicalStringify(confirmed.book);
      const remote = matches || start.remote === base ? identity(confirmed.record) : start.remote;
      // Verified baselines advance even while an unrelated record is in conflict.
      const newBase =
        canonicalStringify(start.dataBase) !== canonicalStringify(plan.state.dataBase) ||
        canonicalStringify(start.stockBase ?? []) !== canonicalStringify(plan.state.stockBase);
      if (plan.label || remote !== start.remote || newBase) {
        ack = db.save(start.id, plan.label || "核对云端版本", plan.local, remote, plan.state);
        const saved = await ack;
        if (!sameSession()) return;
        revision.value = saved;
        if (plan.label && !plan.warning) toast(plan.label);
      }
      reset();
      conflicts.value = plan.conflicts;
      dataConflicts.value = plan.dataConflicts;
      warning.value = plan.warning;
      conflict = !!plan.warning;
    } catch (err) {
      if (stale()) return;
      if (err instanceof GemSyncConflict) {
        conflict = true;
        warning.value = err.message;
      } else {
        conflict = false;
        if (pending.value) warning.value = pending.value + "已保存到本机，稍后自动重试同步。";
        again = true;
      }
    } finally {
      const acknowledged = !!ack;
      ack = undefined;
      active.value = false;
      if (
        session.value &&
        (!sameSession() || (!acknowledged && pending.value && (start !== revision.value || saving.value)))
      ) {
        schedule();
      } else if (again && sameSession()) {
        schedule(backoff);
        backoff = Math.min(120000, backoff * 2);
      }
    }
  }

  function resume() {
    if (document.visibilityState === "visible" && (pending.value || Date.now() - lastRead > 20000))
      schedule(0);
  }
  function pause(value: boolean) {
    paused = value;
    if (value) clearTimeout(retry);
    else if (pending.value && !conflict) schedule();
  }
  onMounted(() => {
    window.addEventListener("online", resume);
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    interval = window.setInterval(resume, 120000);
  });
  onBeforeUnmount(() => {
    paused = true;
    reset();
    clearInterval(interval);
    window.removeEventListener("online", resume);
    window.removeEventListener("focus", resume);
    document.removeEventListener("visibilitychange", resume);
  });
  return {
    active,
    warning,
    status,
    conflicts,
    dataConflicts,
    reset,
    schedule,
    beforeEdit,
    sync,
    pause,
    submitted: () => submitted,
    submittedData: () => submittedData,
  };
}
