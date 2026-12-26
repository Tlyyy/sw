<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Copy, Search } from "lucide-vue-next";
import { accountIds, type EvidenceSource } from "../../domain/types";
import Modal from "../Modal.vue";
import { useBook } from "../context";
import { accountOf } from "../model";
import AssetFacts from "./AssetFacts.vue";
import AssetTable from "./AssetTable.vue";
import PhotoPreview from "./PhotoPreview.vue";
import Compare from "./Compare.vue";
import CopyText from "./CopyText.vue";
import Editor from "./Editor.vue";
import History from "./History.vue";

import { identifier, imagesOf, sameGroup, shareText, skillName, type Skill } from "./archive";
import { categories, type Category, useArchive } from "./useArchive";

const { book, focus, go } = useBook();
const {
  category,
  account,
  query,
  filter,
  chosen,
  byId,
  all,
  shotOwners,
  list,
  statColumns,
  options,
  visible,
  skillList,
  usage,
  skills,
  caption,
  photos,
  count,
  fromIds,
  switchTo,
  reset,
} = useArchive(book);
const detailId = ref("");
const tabs = ["详情", "成长历史", "编辑档案", "分享文案"] as const;
const panel = ref<(typeof tabs)[number]>("详情");
const tabBar = ref<HTMLElement>();
const editor = ref<InstanceType<typeof Editor>>();
const comparisonIds = ref<string[]>([]);
const showDraft = ref(false);
const skill = ref<Skill>();
const photo = ref<EvidenceSource>();
const compareShare = ref(false);
const detail = computed(() => byId.value.get(detailId.value));
const peers = computed(() => {
  const row = detail.value;
  return row ? [row, ...all.value.filter((item) => item.id !== row.id && sameGroup(item, row))] : [];
});
const previewSet = computed(() => (detail.value ? imagesOf(detail.value) : photos.value));
const draft = computed(() => book.value.publish);
const draftText = computed(
  () => draft.value.draft || draft.value.generatedSource || shareText(fromIds(draft.value.selectedIds)),
);
const compareItems = computed(() => fromIds(comparisonIds.value));

watch(
  focus,
  (value) => {
    if (!value) return;
    account.value = accountOf(value) ?? "";
    if (categories.includes(value as Category)) switchTo(value as Category);
    const item = byId.value.get(value);
    if (item) {
      switchTo("gem" in item ? "装备" : "宠物");
      open(value);
    }
    focus.value = "";
  },
  { immediate: true },
);

function inspectSkill(label: string) {
  const name = skillName(label);
  skill.value = skillList.value.rows.find((row) => row.name === name) ?? {
    name,
    type: "档案补充",
    certainty: "见原图",
    icon: "",
    note: "此技能见于历史截图，当前技能库未收录。",
  };
}
function open(id: string) {
  skill.value = undefined;
  photo.value = undefined;
  showDraft.value = false;
  detailId.value = id;
  panel.value = "详情";
}
function leaveEditor(next?: (typeof tabs)[number]) {
  if (next === panel.value || (editor.value && !editor.value.canLeave())) return;
  if (next) panel.value = next;
  else detailId.value = "";
}
watch(panel, () => tabBar.value?.parentElement?.scrollTo(0, 0), { flush: "post" });
function compare(ids: string[]) {
  detailId.value = "";
  compareShare.value = false;
  comparisonIds.value = [...ids];
}
</script>

<template>
  <div class="page archive">
    <header class="page-head">
      <div><h1>资产档案</h1></div>
      <div class="actions">
        <button v-if="draftText || draft.selectedIds.length" class="btn small" @click="showDraft = true">
          旧版发布草稿
        </button>
        <button v-if="list" class="btn small" :disabled="chosen.length < 2" @click="compare(chosen)">
          开始对比{{ chosen.length ? "（" + chosen.length + "）" : "" }}
        </button>
      </div>
    </header>
    <section class="collection">
      <div class="categories" aria-label="档案分类">
        <button
          v-for="kind in categories"
          :key="kind"
          :aria-pressed="kind === category"
          @click="switchTo(kind)"
        >
          {{ kind }}
        </button>
      </div>
      <div class="filters">
        <label class="search">
          <Search :size="15" />
          <input
            v-model="query"
            type="search"
            aria-label="搜索档案"
            :placeholder="category === '原图' ? '搜索名称、日期、文件名' : '搜索名称、编号或技能'"
          />
        </label>
        <select v-model="account" aria-label="筛选账号">
          <option value="">全部账号</option>
          <option v-for="id in accountIds" :key="id">{{ id }}</option>
        </select>
        <select v-model="filter" aria-label="排序或筛选">
          <option value="">
            {{ list && category !== "装备" ? "默认顺序" : category === "装备" ? "全部部位" : "全部类型" }}
          </option>
          <option v-for="option in options" :key="option" :value="option">
            {{ option }}{{ list && category !== "装备" ? "从高到低" : "" }}
          </option>
        </select>
        <button v-if="account || filter || query" @click="reset">重置</button>
        <span class="count" aria-live="polite">共 {{ count }} 条</span>
      </div>
      <div v-if="chosen.length && list" class="selected">
        <span>已选 {{ chosen.length }} 项</span>
        <button @click="chosen = []">清空</button>
      </div>
      <div v-if="!count" class="empty">
        <p>没有符合条件的{{ category }}</p>
        <button class="btn small" @click="reset">清除筛选</button>
      </div>
      <div v-else-if="category === '技能'" class="table-scroll">
        <table aria-label="技能清单">
          <thead>
            <tr>
              <th>技能名称</th>
              <th>类型</th>
              <th class="number">掌握数量</th>
              <th class="wide">核对状态</th>
              <th class="wide">说明</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in skills" :key="row.type + row.name">
              <td>
                <button @click="skill = row">{{ row.name }}</button>
              </td>
              <td>{{ row.type }}</td>
              <td class="number">{{ usage.get(row.name)?.length ?? 0 }}</td>
              <td class="wide">{{ row.certainty }}</td>
              <td class="wide">{{ row.note || "—" }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else-if="category === '原图'" class="table-scroll">
        <table aria-label="原图清单">
          <thead>
            <tr>
              <th>采集日期</th>
              <th>关联档案</th>
              <th class="wide">文件名</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in photos" :key="row.id">
              <td class="date">{{ row.capturedAt }}</td>
              <td>{{ caption(row) }}</td>
              <td class="wide">{{ row.file }}</td>
              <td>
                <button :aria-label="'预览 ' + caption(row) + ' ' + row.file" @click="photo = row">
                  预览
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <AssetTable
        v-else
        v-model="chosen"
        :items="visible"
        :filter="filter"
        :columns="statColumns"
        :equipment="category === '装备'"
        @open="open"
        @sort="(label) => (filter = filter === label ? '' : label)"
        @history="
          (id) => {
            open(id);
            panel = '成长历史';
          }
        "
      />
    </section>

    <Modal v-if="detail" :title="identifier(detail)" :width="810" @close="leaveEditor()">
      <div ref="tabBar" class="tabs detail-tabs">
        <button v-for="tab in tabs" :key="tab" :class="{ active: tab === panel }" @click="leaveEditor(tab)">
          {{ tab }}
        </button>
      </div>
      <AssetFacts v-if="panel === '详情'" :asset="detail" @skill="inspectSkill" />
      <History v-else-if="panel === '成长历史'" :asset="detail" @preview="photo = $event" />
      <Editor
        v-else-if="panel === '编辑档案'"
        ref="editor"
        :asset="detail"
        @saved="panel = '成长历史'"
        @cancel="leaveEditor('详情')"
      />
      <CopyText v-else :text="shareText([detail])" />
      <template v-if="panel === '详情'" #footer>
        <button v-if="'gem' in detail" class="btn" @click="go('goals', 'upgrade|' + detail.id)">
          记录镶嵌
        </button>
        <button v-if="peers.length > 1" class="btn" @click="compare(peers.map((item) => item.id))">
          {{ "gem" in detail ? "同部位对比" : "同名对比" }}（{{ peers.length }}）
        </button>
        <button class="btn primary" @click="panel = '成长历史'">查看历史原图</button>
      </template>
    </Modal>
    <Modal v-if="compareItems.length" title="资产对比" :width="970" @close="comparisonIds = []">
      <Compare v-if="!compareShare" :items="compareItems" />
      <CopyText v-else :text="shareText(compareItems)" />
      <template #footer>
        <button class="btn" @click="compareShare = !compareShare">
          <Copy v-if="!compareShare" :size="16" />{{ compareShare ? "返回对比" : "生成分享文案" }}
        </button>
      </template>
    </Modal>
    <Modal v-if="showDraft" title="旧版发布草稿" :width="680" @close="showDraft = false">
      <p class="muted">{{ draft.options.title }} · 已选 {{ draft.selectedIds.length }} 项</p>
      <div class="linked">
        <button
          v-for="item in fromIds(draft.selectedIds)"
          :key="item.id"
          class="btn small"
          @click="open(item.id)"
        >
          {{ identifier(item) }}
        </button>
      </div>
      <CopyText :text="draftText" />
    </Modal>
    <Modal v-if="skill" :title="skill.name" @close="skill = undefined">
      <div class="skill">
        <span
          >{{ skill.type }} · {{ skill.certainty }}<small>{{ skill.note }}</small></span
        >
      </div>
      <p class="muted">已掌握此技能的宠物 · {{ usage.get(skill.name)?.length ?? 0 }} 只</p>
      <div class="linked">
        <button v-for="pet in usage.get(skill.name)" :key="pet.id" class="btn small" @click="open(pet.id)">
          {{ identifier(pet) }}
        </button>
      </div>
    </Modal>
    <PhotoPreview
      v-if="photo"
      :photo="photo"
      :photos="previewSet"
      :title="caption(photo)"
      :asset-id="shotOwners.get(photo.id)?.id"
      @change="photo = $event"
      @open="open"
      @close="photo = undefined"
    />
  </div>
</template>

<style scoped>
.archive,
.collection {
  min-width: 0;
}
.collection {
  container: register / inline-size;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 4px;
  font-size: 14px;
}
.categories,
.filters,
.selected,
.linked {
  display: flex;
  align-items: center;
  gap: 10px;
}
.categories,
.filters,
.selected {
  border-bottom: 1px solid var(--line);
  padding: 0 16px;
}
.categories {
  gap: 22px;
}
.categories button {
  min-height: 44px;
  color: var(--muted);
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  padding-inline: 4px;
}
.categories [aria-pressed="true"] {
  border-color: var(--accent);
  color: var(--accent);
  font-weight: 600;
}
.filters,
.selected {
  padding-block: 12px;
  flex-wrap: wrap;
}
.filters select,
.search input[type="search"] {
  background: var(--paper);
  font-size: 14px;
  padding: 6px 9px;
  min-height: 35px;
  border-radius: 4px;
  border: 1px solid var(--border);
}
.search {
  display: flex;
  align-items: center;
  position: relative;
  width: min(100%, 280px);
}
.search svg {
  position: absolute;
  left: 11px;
  color: var(--muted);
}
.search input[type="search"] {
  width: 100%;
  padding-left: 33px;
}
.filters button,
.selected button,
td button {
  font-weight: 500;
  color: var(--accent);
  white-space: nowrap;
}
.count {
  color: var(--muted);
  font-size: 13px;
  margin-left: auto;
}
.selected {
  font-size: 13px;
  padding-block: 6px;
  background: var(--soft);
}
.empty {
  display: grid;
  justify-items: center;
  padding: 56px 12px;
  color: var(--muted);
  gap: 12px;
}
.table-scroll {
  overflow: auto;
  max-height: max(365px, calc(100dvh - 258px));
}
table {
  border-collapse: separate;
  border-spacing: 0;
}
th,
td {
  font-size: 14px;
  padding: 7px 14px;
  text-align: left;
  border-bottom: 1px solid var(--line);
}
th {
  position: sticky;
  top: 0;
  background: var(--wash);
  font-size: 13px;
  color: var(--muted);
  font-weight: 500;
}
td {
  height: 42px;
}
td button {
  text-align: left;
  min-height: 28px;
}
.number {
  text-align: right;
}
.date {
  white-space: nowrap;
}
.detail-tabs {
  margin-bottom: 20px;
}
.skill {
  font-size: 14px;
  margin-bottom: 18px;
}
.skill small {
  display: block;
  color: var(--muted);
  margin-top: 5px;
}
.linked {
  flex-wrap: wrap;
  margin: 12px 0;
}
@media (hover: hover) {
  td button:hover,
  .selected button:hover,
  .filters button:hover {
    text-decoration: underline;
  }
  tbody tr:hover {
    background: var(--bg);
  }
}
@container register (max-width:680px) {
  .wide {
    display: none;
  }
  th,
  td {
    padding-inline: 8px;
    font-size: 13px;
  }
  .filters {
    gap: 8px;
    padding: 10px;
  }
  .categories {
    justify-content: space-between;
    gap: 3px;
    padding-inline: 10px;
  }
  .search {
    width: 100%;
  }
  .filters select {
    min-width: 0;
    flex: 1;
    padding-inline: 4px;
  }
  .count {
    width: auto;
    white-space: nowrap;
  }
  .selected {
    padding-inline: 10px;
  }
}
@container register (max-width:385px) {
  .filters select {
    flex: none;
    max-width: 48%;
  }
  .filters button {
    font-size: 13px;
  }
  .count {
    font-size: 12px;
  }
}
@media (max-width: 760px) {
  .detail-tabs {
    display: grid;
    width: 100%;
    grid-template-columns: 0.72fr repeat(3, minmax(0, 1fr));
    gap: 0;
  }
  .detail-tabs button {
    padding-inline: 0;
    font-size: 14px;
    min-height: 40px;
  }
  .archive .actions {
    gap: 6px;
  }
}
</style>
