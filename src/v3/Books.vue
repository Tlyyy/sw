<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import { FileDown, Import, Download, Cloud, ArchiveRestore, History } from "lucide-vue-next";
import { useBook } from "./context";
import { accountIds, type AccountId } from "../domain/types";
import { counts, pack, unpack } from "./migrate";
import { instantWorkspaceId } from "../../instant.config";
import { deriveRootKey } from "../sync/crypto";
import { unseal } from "./transfer";
import { fetchCopy, identity, publishCopy, type CloudCopy } from "./cloud";
import type { Book } from "./model";
import type { Revision, Vault } from "./vault";
import Modal from "./Modal.vue";

const props = defineProps<{
  vault: Vault;
  revision: Revision;
  legacy: string | null;
  remote?: CloudCopy;
  session?: CryptoKey;
  replace: (label: string, b: Book, remote?: string) => Promise<boolean>;
}>();
const emit = defineEmits<{ close: []; cloud: [copy: CloudCopy]; lock: [] }>();
const { book, commit } = useBook();
const file = ref<HTMLInputElement>();
const working = ref(false),
  error = ref(""),
  message = ref("");
const preview = shallowRef<{ book: Book; label: string; remote?: string; raw?: string; decrypted?: boolean }>();
const encrypted = shallowRef<{ raw: string; name: string }>();
const secret = ref<HTMLInputElement>();
const history = ref<Omit<Revision, "book" | "remote">[]>([]);
const limit = ref(5);
const assigned = ref<Record<string, AccountId>>({});
const verified = ref(false);
const ask = ref(false);
async function guard(callback: () => Promise<void>) {
  if (working.value) return;
  error.value = "";
  message.value = "";
  working.value = true;
  try {
    await callback();
  } catch (e) {
    error.value =
      e instanceof SyntaxError
        ? "文件格式有误，原记录未改动"
        : e instanceof Error
          ? e.message.slice(0, 250)
          : "打开失败，请检查文件";
  } finally {
    working.value = false;
  }
}
function saveFile(raw: string, name: string) {
  const url = URL.createObjectURL(new Blob([raw], { type: "application/json;charset=utf-8" }));
  const link = document.createElement("a");
  link.download = "日常台账-" + name + "-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function backup() {
  void guard(async () => {
    const raw = JSON.stringify(await pack(book.value));
    await unpack(raw, "导出校验");
    saveFile(raw, "账本-v3");
    message.value = "备份已校验并发起下载，请妥善保管文件。";
  });
}
async function list() {
  history.value = await props.vault.list();
}
onMounted(() => guard(list));
function clearEncrypted() {
  if (secret.value) secret.value.value = "";
  encrypted.value = undefined;
}
onBeforeUnmount(clearEncrypted);

async function previewFile(raw: string, name: string, decrypted = false) {
  const onlyStock = Array.isArray(JSON.parse(raw)?.snapshots);
  preview.value = {
    label: onlyStock ? "合入库存（相同日期以文件为准）" : "文件 · " + name,
    book: await unpack(raw, name, book.value),
    raw,
    decrypted,
    remote: onlyStock ? props.revision.remote : undefined,
  };
}

function unlockFile() {
  void guard(async () => {
    const input = secret.value;
    const pending = encrypted.value;
    if (!input || !pending || !input.reportValidity()) return;
    // Keep the password out of reactive state and clear the field before waiting.
    const key = deriveRootKey(input.value);
    input.value = "";
    const raw = await unseal(pending.raw, await key);
    clearEncrypted();
    await previewFile(raw, pending.name, true);
  }).then(() => secret.value?.focus());
}

function openFile() {
  const chosen = file.value?.files?.[0];
  if (!chosen) return;
  file.value!.value = "";
  void guard(async () => {
    const raw = await chosen.text();
    const data = JSON.parse(raw);
    if (data?.format !== "wanxiang-encrypted") return previewFile(raw, chosen.name);
    if (data.version !== 1 || data.record?.id !== instantWorkspaceId) throw new Error("加密备份版本或工作区不符");
    if (!data.record.iv || !data.record.ciphertext) throw new Error("加密备份不完整，请检查文件");
    if (props.session) {
      const plain = await unseal(raw, props.session).catch(() => undefined);
      if (plain !== undefined) return previewFile(plain, chosen.name, true);
    }
    encrypted.value = { raw, name: chosen.name };
  }).then(() => nextTick(() => secret.value?.focus()));
}
function openLegacy() {
  void guard(async () => {
    const raw = props.legacy!;
    preview.value = { label: "旧版本机账本", book: await unpack(raw, "旧版本机", book.value), raw };
  });
}
function restore(id: number) {
  void guard(async () => {
    const row = await props.vault.read(id);
    preview.value = { book: row.book, label: "恢复本机版本 " + id };
  });
}
function useCloud(copy: CloudCopy) {
  preview.value = {
    book: copy.book,
    label: "云端版本 " + copy.record.revision,
    raw: copy.raw,
    remote: identity(copy.record),
  };
}
function keepLocal() {
  void guard(async () => {
    const other = props.remote!;
    if (!confirm("保留当前本机账本，并把核对过的云端版本单独存档？此操作不会写入云端。")) return;
    const copy = structuredClone(book.value);
    if (!copy.sources.some((s) => s.raw === other.raw)) {
      copy.sources.push({
        at: new Date().toISOString(),
        origin: "云端版本 " + other.record.revision,
        raw: other.raw,
      });
    }
    if (await props.replace("保留本机并存档云端", copy, identity(other.record))) {
      message.value = "已保存两份记录。尚未向云端写入。";
      await list();
    }
  });
}
function refresh() {
  void guard(async () => {
    const copy = await fetchCopy(props.session!);
    emit("cloud", copy);
    useCloud(copy);
  });
}
function apply() {
  void guard(async () => {
    const candidate = preview.value!;
    if (!(await props.replace("导入 · " + candidate.label, candidate.book, candidate.remote)))
      throw new Error("未能保存，请检查存储空间，刷新后核对版本");
    preview.value = undefined;
    emit("close");
  });
}
function publish() {
  void guard(async () => {
    if (!props.revision.remote || !verified.value) return;
    const now = await props.vault.read();
    if (now.id !== props.revision.id) throw new Error("另一个窗口更新了账本，请刷新");
    const copy = await publishCopy(props.session!, props.revision.remote, book.value);
    emit("cloud", copy);
    if (!(await props.replace("已同步到云端", copy.book, identity(copy.record))))
      throw new Error("远端已确认，未能保存本机版本，请重新读取");
    ask.value = false;
    verified.value = false;
    message.value = "云端已回读校验。";
    await list();
  });
}
function assign(id: string) {
  void guard(async () => {
    const accountId = assigned.value[id];
    if (!accountId) return;
    if (
      await commit("补记支出归属", (draft) => {
        const item = draft.unassigned.find((e) => e.id === id);
        if (!item) throw new Error("找不到原始支出");
        draft.entries.push({
          id: "legacy-silver-expense:" + id,
          source: "legacy-silver-expense",
          accountId,
          effectiveDate: item.effectiveDate,
          occurredAt: item.recordedAt,
          recordedAt: item.recordedAt,
          note: item.note,
          status: "confirmed",
          legs: [
            {
              kind: "expense",
              resources: { silverWan: item.amountWan, dedicatedEggs: 0, regularEggs: 0, innerShards: 0 },
            },
          ],
        });
        draft.unassigned = draft.unassigned.filter((e) => e.id !== id);
      })
    )
      await list();
  });
}
function cancel() {
  if (working.value) return;
  if (preview.value || ask.value || encrypted.value) {
    clearEncrypted();
    preview.value = undefined;
    ask.value = false;
    error.value = "";
    verified.value = false;
  } else emit("close");
}
</script>
<template>
  <Modal
    :title="encrypted ? '解密备份' : preview ? '核对导入内容' : ask ? '同步前核对' : '数据与备份'"
    :width="encrypted ? 480 : 670"
    @close="cancel"
  >
    <div class="books">
      <section v-if="encrypted">
        <h3>{{ encrypted.name }}</h3>
        <p v-if="session">当前登录密钥无法打开此文件。请使用创建备份时的工作区密码。</p>
        <p v-else>请输入创建备份时的工作区密码。解密后可先预览，再决定是否导入。</p>
        <label class="password">
          备份原密码
          <input
            ref="secret"
            type="password"
            autocomplete="off"
            required
            :disabled="working"
            @keydown.enter.prevent="!$event.isComposing && unlockFile()"
          />
        </label>
        <p class="tip">仅在本机解密。密码不会上传或保存，当前登录状态保持不变。</p>
      </section>
      <section v-else-if="preview">
        <h3>{{ preview.label }}</h3>
        <p>{{ counts(preview.book) }}</p>
        <p v-if="preview.book.snapshots.length">
          盘点范围　{{ preview.book.snapshots[0].effectiveDate }} 至
          {{ preview.book.snapshots.at(-1)?.effectiveDate }}
        </p>
        <h3>本机当前版本 {{ revision.id }}</h3>
        <p>{{ counts(book) }}</p>
        <p class="tip">导入后将使用预览中的整份账本。原版本保留在本机版本历史，旧版数据和云端不会改变。</p>
        <p v-if="preview.decrypted">本机导入和下载的原文均为解密后的数据，请妥善保管。</p>
        <button v-if="preview.raw" class="btn" @click="saveFile(preview.raw, '原始数据')">
          <Download :size="16" />下载导入原文
        </button>
      </section>
      <section v-else-if="ask">
        <h3>将本机版本 {{ revision.id }} 同步至云端</h3>
        <p>{{ counts(book) }}</p>
        <p v-if="remote?.legacy" class="negative">
          将升级旧云端账本。升级后旧客户端无法继续使用此工作区，请先在其他设备备份未同步的记录。旧账本原文会随新版一起保留。
        </p>
        <p v-else>同步会以此版本替换云端当前版本。其他设备需先读取并核对新版本。</p>
        <button class="btn" @click="saveFile(remote!.raw, '云端原始数据')">下载当前云端备份</button>
        <label><input v-model="verified" type="checkbox" /> 我已保留备份，确认同步以上版本。</label>
      </section>
      <template v-else>
        <section>
          <h3>本机版本 {{ revision.id }}</h3>
          <p>{{ counts(book) }}</p>
          <p>保存在当前浏览器。导出的 JSON 包含个人记录与导入原文，请妥善保管。内置档案和原图随项目保存。</p>
          <div class="actions">
            <button class="btn primary" @click="backup"><FileDown :size="17" />导出账本</button>
            <button class="btn" @click="file?.click()"><Import :size="17" />导入备份</button>
            <input hidden type="file" accept=".json,application/json" ref="file" @change="openFile" />
          </div>
        </section>
        <section v-if="legacy">
          <h3>检测到旧版本机记录</h3>
          <p>原始分区只读，导入前可先下载留档。</p>
          <div class="actions">
            <button class="btn" @click="openLegacy">预览旧版记录</button>
            <button class="btn" @click="saveFile(legacy, '旧版本机分区')">下载全部旧分区</button>
          </div>
        </section>
        <section v-if="session">
          <h3><Cloud :size="18" />云端账本</h3>
          <template v-if="remote">
            <p>版本 {{ remote.record.revision }} · {{ counts(remote.book) }}</p>
            <p v-if="identity(remote.record) !== revision.remote">
              本机和云端尚未关联。请核对两份记录，选择导入云端，或保留本机并将云端原文存档。两份账本不会直接相加。
            </p>
            <p v-else>本机修改仅在手动同步并回读校验后更新到云端。</p>
          </template>
          <div class="actions">
            <button v-if="remote" class="btn" @click="useCloud(remote)">预览云端记录</button>
            <button
              v-if="remote && revision.id && revision.remote !== identity(remote.record)"
              class="btn"
              @click="keepLocal"
            >
              保留本机并存档云端
            </button>
            <button class="btn" @click="refresh">重新读取</button>
            <button v-if="remote && revision.remote === identity(remote.record)" class="btn" @click="ask = true">
              同步到云端
            </button>
          </div>
        </section>
        <section v-if="book.unassigned.length">
          <h3>待分配的旧支出</h3>
          <div v-for="e in book.unassigned" :key="e.id" class="line">
            <span>{{ e.effectiveDate }} · {{ e.note }} · {{ e.amountWan }} 万</span>
            <select v-model="assigned[e.id]" aria-label="分配账号">
              <option v-for="id in accountIds" :key="id">{{ id }}</option>
            </select>
            <button class="btn small" :disabled="!assigned[e.id]" @click="assign(e.id)">确认</button>
          </div>
        </section>
        <section v-if="book.sources.length">
          <h3>导入原文</h3>
          <div v-for="(s, i) in book.sources" :key="i" class="line">
            <span>{{ s.origin }} · {{ new Date(s.at).toLocaleDateString() }}</span>
            <button class="btn small" @click="saveFile(s.raw, '原始记录')">下载原文</button>
          </div>
        </section>
        <section v-if="history.length">
          <h3><History :size="18" />本机版本历史</h3>
          <div v-for="row in history.slice(0, limit)" :key="row.id" class="line">
            <div>
              <b>#{{ row.id }}　{{ row.label }}</b>
              <p>{{ new Date(row.at).toLocaleString("zh-CN", { hour12: false }) }}</p>
            </div>
            <button v-if="row.id !== revision.id" class="btn small" @click="restore(row.id)">
              <ArchiveRestore :size="14" />查看</button
            ><span v-else class="tag">当前</span>
          </div>
          <button v-if="limit < history.length" class="btn small" @click="limit += 10">更早的版本</button>
        </section>
      </template>
    </div>
    <template #footer>
      <div v-if="error" class="negative status" role="alert">{{ error }}</div>
      <div v-if="message && !error" class="status positive">{{ message }}</div>
      <button
        v-if="session && !preview && !ask && !encrypted"
        class="btn danger"
        :disabled="working"
        @click="emit('lock')"
      >
        退出登录
      </button>
      <button class="btn" :disabled="working" @click="cancel">
        {{ working ? "正在核对…" : preview || ask || encrypted ? "返回" : "完成" }}
      </button>
      <button v-if="encrypted" class="btn primary" :disabled="working" @click="unlockFile">解密并预览</button>
      <button v-if="preview" class="btn primary" :disabled="working" @click="apply">导入并保留原版本</button>
      <button v-if="ask" class="btn primary" :disabled="working || !verified" @click="publish">确认同步</button>
    </template>
  </Modal>
</template>
<style scoped>
.books,
.books section {
  display: grid;
  gap: 13px;
}
.books section + section {
  padding-top: 18px;
  border-top: 1px solid var(--line);
}
.password {
  display: grid;
  gap: 7px;
  font-size: 14px;
  font-weight: 600;
}
.line,
h3 {
  display: flex;
  gap: 10px;
  align-items: center;
}
.line {
  justify-content: space-between;
  font-size: 14px;
}
p,
.status {
  color: var(--muted);
  font-size: 14px;
}
.tip {
  background: var(--soft);
  padding: 12px;
  border-radius: 10px;
}
.status {
  flex: 1 1 230px;
  max-height: 110px;
  overflow: auto;
}
.negative {
  color: var(--red);
}
.positive {
  color: var(--accent);
}
</style>
