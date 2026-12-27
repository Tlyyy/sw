<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import {
  ArchiveRestore,
  Cloud,
  Database,
  Download,
  FileDown,
  History,
  Import,
  LockKeyhole,
} from "lucide-vue-next";
import Modal from "../ui/Modal.vue";
import { counts } from "./backup";
import { canSwitch, local } from "../shell/useSession";
import { useBackups, type BackupContext } from "./useBackups";
import type { CloudCopy } from "./cloud";

const props = defineProps<BackupContext & { syncing: boolean; syncWarning: string }>();
const emit = defineEmits<{ close: []; cloud: [copy: CloudCopy]; lock: []; retry: []; pause: [value: boolean] }>();
const file = ref<HTMLInputElement>();
const hash = location.hash;
const {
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
} = useBackups(
  props,
  () => emit("close"),
  (copy) => emit("cloud", copy),
);
// Keep automatic updates running on the overview, but freeze the reviewed versions.
watch(() => working.value || stage.value.view !== "main", (busy) => emit("pause", busy), { flush: "sync" });
onBeforeUnmount(() => emit("pause", false));
const formatTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  dateStyle: "medium",
  timeStyle: "short",
  hour12: false,
});
</script>

<template>
  <Modal :title="title" :width="stage.view === 'decrypt' ? 460 : 624" @close="cancel">
    <fieldset class="books" :disabled="working || syncing">
      <template v-if="stage.view === 'main'">
        <section class="summary">
          <h3><Database :size="18" />本机版本 {{ revision.id }}</h3>
          <p>{{ counts(book) }}</p>
          <div class="actions">
            <button class="btn primary" @click="backup"><FileDown :size="16" />导出账本</button>
            <button class="btn" @click="file?.click()"><Import :size="16" />导入备份</button>
            <input hidden type="file" accept=".json,application/json" ref="file" @change="openFile" />
          </div>
          <small>导出文件未加密，请妥善保管。</small>
        </section>

        <section v-if="local && canSwitch">
          <h3><Cloud :size="18" />宝石自动同步</h3>
          <p>解锁云端账本后自动同步宝石。当前本机账本单独保留。</p>
          <div class="actions"><a class="btn" :href="'?cloud=1' + hash">打开云端账本</a></div>
        </section>
        <section v-if="session">
          <h3><Cloud :size="18" />云端账本</h3>
          <template v-if="remote">
            <p>版本 {{ remote.record.revision }} · {{ counts(remote.book) }}</p>
            <p v-if="syncing">正在核对云端宝石…</p>
            <p v-else-if="syncWarning" class="warning">{{ syncWarning }}</p>
            <p v-else-if="revision.pendingGems?.length">有 {{ revision.pendingGems.length }} 条宝石记录待同步</p>
            <p v-else>宝石自动同步，其他记录手动同步。</p>
            <p v-if="conflict" class="warning">版本不同，请先核对。整本同步会覆盖云端账本。</p>
          </template>
          <div class="actions">
            <button v-if="syncWarning || revision.pendingGems?.length" class="btn" @click="emit('retry')">
              重试宝石同步
            </button>
            <button v-if="remote" class="btn" @click="previewCloud(remote)">预览云端记录</button>
            <button class="btn" @click="refresh">重新读取</button>
            <button v-if="revision.id && remote" class="btn" @click="show({ view: 'sync', target: remote })">
              {{ conflict ? "保留本机并核对同步" : "整本同步到云端" }}
            </button>
          </div>
        </section>

        <section v-if="history.length" class="history">
          <h3><History :size="18" />本机版本历史</h3>
          <div v-for="row in history" :key="row.id" class="line">
            <div>
              <strong>#{{ row.id }}　{{ row.label }}</strong>
              <p>{{ formatTime.format(new Date(row.at)) }}</p>
            </div>
            <span v-if="row.id === revision.id" class="tag">当前</span>
            <button v-else class="btn small" @click="restore(row.id)">
              <ArchiveRestore :size="14" />查看
            </button>
          </div>
          <button v-if="earlier" class="btn small" @click="loadMore">更早的版本</button>
        </section>
      </template>

      <section v-else-if="stage.view === 'decrypt'">
        <h3><LockKeyhole :size="18" />{{ stage.name }}</h3>
        <label class="password">
          备份原密码
          <input
            ref="password"
            type="password"
            autocomplete="off"
            required
            @keydown.enter.prevent="!$event.isComposing && decrypt()"
          />
        </label>
      </section>

      <template v-else-if="stage.view === 'review'">
        <section class="summary">
          <h3><ArchiveRestore :size="18" />{{ stage.candidate.label }}</h3>
          <p>{{ counts(stage.candidate.book) }}</p>
          <p v-if="stage.candidate.book.snapshots.length">
            盘点范围　{{ stage.candidate.book.snapshots[0].effectiveDate }} 至
            {{ stage.candidate.book.snapshots.at(-1)?.effectiveDate }}
          </p>
        </section>
        <section>
          <h3>本机当前版本 {{ revision.id }}</h3>
          <p>{{ counts(book) }}</p>
          <p>导入将替换本机账本，保留原版本，不影响云端。</p>
          <div v-if="stage.candidate.source" class="actions">
            <button class="btn" @click="download(stage.candidate.source, '导入原文')">
              <Download :size="16" />下载导入原文
            </button>
            <small>此文件未经加密。</small>
          </div>
        </section>
      </template>

      <template v-else>
        <section class="summary">
          <h3>本机版本 {{ revision.id }}</h3>
          <p>{{ counts(book) }}</p>
        </section>
        <section>
          <h3>云端版本 {{ stage.target.record.revision }}</h3>
          <p>{{ counts(stage.target.book) }}</p>
          <p class="warning">本机账本将覆盖云端版本，无法自动合并。</p>
          <div class="actions">
            <button class="btn" @click="backupCloud(stage.target)">
              <Download :size="16" />下载云端加密备份
            </button>
          </div>
          <label><input v-model="verified" type="checkbox" /> 我已保留备份，确认同步以上版本。</label>
        </section>
      </template>
    </fieldset>
    <template #footer>
      <p v-if="error" role="alert" class="status negative">{{ error }}</p>
      <p v-else-if="message" role="status" class="status positive">{{ message }}</p>
      <button
        v-if="session && stage.view === 'main'"
        class="btn danger"
        :disabled="working"
        @click="emit('lock')"
      >
        退出登录
      </button>
      <button class="btn" :disabled="working" @click="cancel">
        {{ working ? "正在核对…" : stage.view === "main" ? "完成" : "返回" }}
      </button>
      <button v-if="stage.view === 'decrypt'" class="btn primary" :disabled="working" @click="decrypt">
        解密并预览
      </button>
      <button v-if="stage.view === 'review'" class="btn primary" :disabled="working" @click="apply">
        导入并保留原版本
      </button>
      <button
        v-if="stage.view === 'sync'"
        class="btn primary"
        :disabled="working || !verified"
        @click="publish"
      >
        确认同步
      </button>
    </template>
  </Modal>
</template>

<style scoped>
.books {
  min-width: 0;
  padding: 0;
  border: none;
  margin: 0;
}
section,
.password {
  display: grid;
  gap: 10px;
}
section + section {
  margin-top: 20px;
}
section:not(.summary) + section {
  padding-top: 18px;
  border-top: 1px solid var(--line);
}
.summary {
  padding: 18px;
  background: var(--soft);
  border-radius: var(--radius);
}
h3,
.line {
  display: flex;
  align-items: center;
  gap: 9px;
}
h3 svg {
  color: var(--accent);
}
p {
  color: var(--label);
}
small,
.line p {
  color: var(--label);
  font-size: 13px;
  text-wrap: pretty;
}
.line {
  justify-content: space-between;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}
.line:last-child {
  padding: 0;
  border: 0;
}
.line .tag {
  flex-shrink: 0;
}
.warning {
  color: var(--gold);
}
.status {
  flex: 1 1 215px;
  max-height: 96px;
  overflow: auto;
}
.status.negative {
  color: var(--red);
}
.status.positive {
  color: var(--positive);
}
@media (max-width: 500px) {
  .summary {
    padding: 14px;
  }
  .summary .btn {
    padding-inline: 10px;
  }
}
</style>
