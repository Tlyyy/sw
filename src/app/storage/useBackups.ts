import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { deriveRootKey } from "../../sync/crypto";
import { pack, seal, sealedRecord, unseal, unpack, type SealedRecord } from "./backup";
import { fetchCopy, identity, publishCopy, type CloudCopy } from "./cloud";
import type { Book } from "../model";
import type { Revision, Vault } from "./vault";

export interface BackupContext {
  vault: Vault;
  revision: Revision;
  remote?: CloudCopy;
  session?: CryptoKey;
  replace: (label: string, book: Book, remote?: string) => Promise<boolean>;
}

type Review = { book: Book; label: string; remote?: string; source?: string };
type Stage =
  | { view: "main" }
  | { view: "decrypt"; file: SealedRecord; name: string }
  | { view: "review"; candidate: Review }
  | { view: "sync"; target: CloudCopy };

const titles = { main: "数据与备份", decrypt: "解密备份", review: "核对导入内容", sync: "同步前核对" };

function download(raw: string, label: string) {
  const url = URL.createObjectURL(new Blob([raw], { type: "application/json;charset=utf-8" }));
  const link = document.createElement("a");
  link.download = "日常台账-" + label + "-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function useBackups(props: BackupContext, close: () => void, onCloud: (copy: CloudCopy) => void) {
  const stage = shallowRef<Stage>({ view: "main" });
  const title = computed(() => titles[stage.value.view]);
  const book = computed(() => props.revision.book);
  const conflict = computed(() => !!props.remote && identity(props.remote.record) !== props.revision.remote);
  const history = shallowRef<Awaited<ReturnType<Vault["list"]>>>([]);
  const earlier = computed(() => (history.value.at(-1)?.id ?? 1) - 1);
  const working = ref(false);
  const verified = ref(false);
  const error = ref("");
  const message = ref("");
  const password = ref<HTMLInputElement>();

  function clearPassword() {
    if (password.value) password.value.value = "";
  }

  function show(next: Stage) {
    clearPassword();
    error.value = "";
    message.value = "";
    verified.value = false;
    stage.value = next;
  }

  function cancel() {
    if (working.value) return;
    if (stage.value.view === "main") close();
    else show({ view: "main" });
  }

  async function run(action: () => Promise<void>) {
    if (working.value) return;
    working.value = true;
    message.value = "";
    error.value = "";
    try {
      await action();
    } catch (e) {
      error.value =
        e instanceof SyntaxError
          ? "文件格式有误，请选择 JSON 备份"
          : e instanceof Error && e.name !== "ZodError"
            ? e.message.slice(0, 220)
            : "账本中存在无效记录，请检查备份";
    } finally {
      working.value = false;
      if (stage.value.view === "decrypt") await nextTick(() => password.value?.focus());
    }
  }

  async function list() {
    history.value = await props.vault.list(props.revision.id);
  }
  function loadMore() {
    return run(async () => {
      history.value = [...history.value, ...(await props.vault.list(earlier.value, 10))];
    });
  }
  onMounted(() => run(list));
  watch(() => props.revision.id, () => {
    if (!working.value) void run(list);
  });
  onBeforeUnmount(clearPassword);

  function backup() {
    return run(async () => {
      const raw = JSON.stringify(await pack(book.value));
      await unpack(JSON.parse(raw));
      download(raw, "账本");
      message.value = "账本已校验并发起下载。";
    });
  }

  async function previewFile(data: unknown, name: string, source = JSON.stringify(data)) {
    const book = await unpack(data);
    show({ view: "review", candidate: { label: name, book, source } });
  }

  function openFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    return run(async () => {
      const raw = await file.text();
      const data: unknown = JSON.parse(raw);
      const record = sealedRecord(data);
      if (!record) return previewFile(data, file.name, raw);
      if (props.session) {
        const plain = await unseal(record, props.session).catch(() => undefined);
        if (plain !== undefined) return previewFile(plain, file.name);
      }
      show({ view: "decrypt", file: record, name: file.name });
    });
  }

  function decrypt() {
    return run(async () => {
      const state = stage.value;
      if (state.view !== "decrypt" || !password.value?.reportValidity()) return;
      const key = deriveRootKey(password.value.value);
      clearPassword();
      await previewFile(await unseal(state.file, await key), state.name);
    });
  }

  function restore(id: number) {
    return run(async () => {
      const row = await props.vault.read(id);
      show({ view: "review", candidate: { book: row.book, label: "本机版本 " + id } });
    });
  }

  function previewCloud(copy: CloudCopy) {
    show({
      view: "review",
      candidate: {
        label: "云端版本 " + copy.record.revision,
        book: copy.book,
        remote: identity(copy.record),
      },
    });
  }

  function refresh() {
    return run(async () => {
      if (!props.session) return;
      const copy = await fetchCopy(props.session);
      onCloud(copy);
      previewCloud(copy);
    });
  }

  function apply() {
    return run(async () => {
      if (stage.value.view !== "review") return;
      const draft = stage.value.candidate;
      if (!(await props.replace("导入 · " + draft.label, draft.book, draft.remote)))
        throw new Error("未能保存，请检查存储空间，刷新后核对版本");
      close();
    });
  }

  function publish() {
    return run(async () => {
      const state = stage.value;
      if (!props.session || state.view !== "sync" || !verified.value) return;
      const latest = await props.vault.read();
      if (latest.id !== props.revision.id) throw new Error("另一个窗口更新了账本，请刷新");
      // Bind consent to the exact remote version displayed by the confirmation screen.
      const copy = await publishCopy(props.session, identity(state.target.record), latest.book);
      onCloud(copy);
      show({ view: "main" });
      if (!(await props.replace("已同步到云端", copy.book, identity(copy.record))))
        throw new Error("云端已确认，本机版本未保存，请重新读取");
      message.value = "云端已回读校验。";
      await nextTick();
      await list();
    });
  }

  function backupCloud(copy: CloudCopy) {
    download(seal(copy.record), "云端加密备份");
  }

  return {
    stage,
    title,
    book,
    conflict,
    history,
    earlier,
    loadMore,
    working,
    verified,
    error,
    message,
    password,
    show,
    cancel,
    backup,
    download,
    openFile,
    decrypt,
    restore,
    previewCloud,
    refresh,
    apply,
    publish,
    backupCloud,
  };
}
