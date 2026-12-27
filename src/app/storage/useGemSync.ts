import { computed, onBeforeUnmount, onMounted, ref, type Ref } from "vue";
import { canonicalStringify } from "../../sync/crypto";
import { fetchCopy, identity, publishCopy, type CloudCopy } from "./cloud";
import { GemSyncConflict, planGemSync } from "./gemSync";
import type { Revision, Vault } from "./vault";

interface Context {
  vault: Ref<Vault | undefined>;
  revision: Ref<Revision>;
  session: Ref<CryptoKey | undefined>;
  cloud: Ref<CloudCopy | undefined>;
  saving: Ref<boolean>;
  toast: (message: string) => void;
}

export function useGemSync({ vault, revision, session, cloud, saving, toast }: Context) {
  const active = ref(false);
  const warning = ref("");
  const pending = computed(() => !!revision.value.pendingGems?.length);
  const status = computed(() => pending.value ? (active.value ? "宝石同步中" : "宝石待同步") : "");
  let paused = false;
  let conflict = false;
  let lastRead = 0;
  let backoff = 5000;
  let retry: number | undefined;
  let interval: number | undefined;
  let ack: Promise<Revision> | undefined;

  function reset() {
    clearTimeout(retry);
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
      const ids = start.pendingGems ?? [];
      const current = known ?? await fetchCopy(key);
      if (stale()) return;
      cloud.value = current;
      const base = identity(current.record);
      if (!ids.length && (base === start.remote || !start.remote)) return reset();
      const plan = planGemSync(start.book, current.book, ids);
      const beforeWrite = async () => {
        // Recheck after encryption, immediately before submitting to Instant.
        if (stale()) throw new Error("同步期间本机账本已更新");
        const latest = await db.read();
        if (stale()) throw new Error("同步期间本机账本已更新");
        if (latest.id !== start.id) throw new GemSyncConflict("其他窗口已更新账本，请刷新。");
      };
      const confirmed = plan.upload ? await publishCopy(key, base, plan.upload, beforeWrite) : current;
      if (stale()) return;
      cloud.value = confirmed;
      // Never silence an unrelated whole-book conflict just because gems matched.
      const matches = canonicalStringify(plan.local) === canonicalStringify(confirmed.book);
      const remote = matches || start.remote === base ? identity(confirmed.record) : start.remote;
      if (ids.length || plan.local !== start.book || remote !== start.remote) {
        const label = ids.length ? "宝石已同步" : "已从云端更新宝石";
        ack = db.save(start.id, label, plan.local, remote);
        const saved = await ack;
        if (!sameSession()) return;
        revision.value = saved;
        if (ids.length || plan.local !== start.book) toast(label);
      }
      reset();
    } catch (err) {
      if (stale()) return;
      if (err instanceof GemSyncConflict) {
        conflict = true;
        warning.value = err.message;
      } else {
        conflict = false;
        if (pending.value) warning.value = "宝石已保存到本机，稍后自动重试同步。";
        again = true;
      }
    } finally {
      ack = undefined;
      active.value = false;
      if (session.value && (!sameSession() || (pending.value && (start !== revision.value || saving.value)))) {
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
  return { active, warning, status, reset, schedule, beforeEdit, sync, pause };
}
