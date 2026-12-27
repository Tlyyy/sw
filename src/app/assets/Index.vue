<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ChartNoAxesCombined, Columns2, Copy, Gem, SearchX } from "lucide-vue-next";
import { type EvidenceSource } from "../../domain/types";
import Modal from "../ui/Modal.vue";
import { useBook } from "../context";
import { accountOf } from "../model";
import ArchiveFilters from "./ArchiveFilters.vue";
import AssetDetail from "./AssetDetail.vue";
import GemBatch from "./GemBatch.vue";
import GemTrend from "../goals/GemTrend.vue";
import ReferenceTable from "./ReferenceTable.vue";
import { catalog } from "../../data/catalog";
import AssetTable from "./AssetTable.vue";
import PhotoPreview from "./PhotoPreview.vue";
import Compare from "./Compare.vue";
import CopyText from "./CopyText.vue";

import { identifier, imagesOf, shareText, skillName, type Skill } from "./archive";
import { categories, type Category, type DetailTab, useArchive } from "./useArchive";

const { book, focus } = useBook();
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
const editingGems = ref(false);
const showingTrend = ref(false);
const tab = ref<DetailTab>("详情");
const comparisonIds = ref<string[]>([]);
const skill = ref<Skill>();
const photo = ref<EvidenceSource>();
const compareShare = ref(false);
const detail = computed(() => byId.value.get(detailId.value));
const previewSet = computed(() => (detail.value ? imagesOf(detail.value) : photos.value));
const compareItems = computed(() => fromIds(comparisonIds.value));

watch(
  focus,
  (value) => {
    if (!value) return;
    account.value = accountOf(value) ?? "";
    if (value === "gems") {
      switchTo("装备");
      editingGems.value = true;
    }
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
function open(id: string, initial: DetailTab = "详情") {
  skill.value = undefined;
  photo.value = undefined;
  tab.value = initial;
  detailId.value = id;
}
function compare(ids: string[]) {
  detailId.value = "";
  compareShare.value = false;
  comparisonIds.value = [...ids];
}
</script>

<template>
  <div class="page archive">
    <header class="page-head">
      <div class="intro">
        <h1>资产档案</h1>
        <span class="muted"
          >{{ catalog.pets.length }} 只宠物 · {{ catalog.equipment.length }} 件装备 ·
          {{ catalog.evidence.length }} 张原图</span
        >
      </div>
      <div v-if="list" class="actions">
        <button v-if="category === '装备'" class="btn" @click="showingTrend = true">
          <ChartNoAxesCombined :size="16" />宝石趋势
        </button>
        <button v-if="category === '装备'" class="btn" @click="editingGems = true">
          <Gem :size="16" />批量改宝石
        </button>
        <button v-if="chosen.length" class="clear" @click="chosen = []">清空选择</button>
        <button class="btn primary" :disabled="chosen.length < 2" @click="compare(chosen)">
          <Columns2 :size="16" />开始对比{{ chosen.length ? "（" + chosen.length + "）" : "" }}
        </button>
      </div>
    </header>
    <section class="panel collection">
      <ArchiveFilters
        v-model:query="query"
        v-model:filter="filter"
        v-model:account="account"
        :category="category"
        :list="list"
        :count="count"
        :options="options"
        @select="switchTo"
        @reset="reset"
      />
      <div v-if="!count" class="empty">
        <SearchX :size="32" />
        <p>没有符合条件的{{ category }}</p>
        <button class="btn small" @click="reset">清除筛选</button>
      </div>
      <ReferenceTable
        v-else-if="!list"
        :skills="category === '技能' ? skills : undefined"
        :usage="usage"
        :photos="category === '原图' ? photos : undefined"
        :caption="caption"
        @skill="skill = $event"
        @preview="photo = $event"
      />
      <AssetTable
        v-else
        v-model="chosen"
        :items="visible"
        :filter="filter"
        :columns="statColumns"
        :equipment="category === '装备'"
        @open="open"
        @sort="(label) => (filter = filter === label ? '' : label)"
        @history="open($event, '成长历史')"
      />
    </section>
    <GemTrend v-if="showingTrend" :account="account || book.ui.recentAccount" @close="showingTrend = false" />
    <GemBatch
      v-if="editingGems"
      :account="account || book.ui.recentAccount"
      @close="editingGems = false"
      @saved="account = $event"
    />
    <AssetDetail
      v-if="detail"
      :key="detail.id"
      :asset="detail"
      :items="all"
      v-model="tab"
      @compare="compare"
      @skill="inspectSkill"
      @preview="photo = $event"
      @close="detailId = ''"
    />
    <Modal v-if="compareItems.length" title="资产对比" :width="970" @close="comparisonIds = []">
      <Compare v-if="!compareShare" :items="compareItems" />
      <CopyText v-else :text="shareText(compareItems)" />
      <template #footer>
        <button class="btn" @click="compareShare = !compareShare">
          <Copy v-if="!compareShare" :size="16" />{{ compareShare ? "返回对比" : "生成分享文案" }}
        </button>
      </template>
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
.archive {
  container: archive / inline-size;
}
.collection {
  min-width: 0;
  container: register / inline-size;
  padding-top: 3px;
}
.intro,
.linked {
  display: flex;
  align-items: center;
  gap: 15px;
  flex-wrap: wrap;
}
.clear {
  color: var(--accent);
  min-height: 38px;
}
.empty {
  display: grid;
  justify-items: center;
  gap: 14px;
  padding: 85px 15px;
  color: var(--muted);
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
  margin: 12px 0;
  gap: 10px;
}
.collection :deep(.register) {
  min-width: 0;
  overflow: auto;
  max-height: max(355px, calc(100dvh - 315px));
  border-radius: 7px;
}
.collection :deep(table) {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-variant-numeric: tabular-nums;
}
.collection :deep(:is(td, th)) {
  padding: 7px 10px;
  text-align: left;
  min-height: 44px;
}
.collection :deep(th) {
  position: sticky;
  top: 0;
  z-index: 1;
  border: none;
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  color: var(--label);
  background: var(--wash);
}
.collection :deep(td) {
  font-size: 14px;
  height: 46px;
}
.collection :deep(.number) {
  text-align: right;
}
.collection :deep(.history),
.collection :deep(.check) {
  text-align: center;
}
@media (min-width: 1081px) {
  .archive {
    grid-template-rows: max-content 1fr;
  }
  .collection {
    display: grid;
    grid-template-rows: max-content max-content minmax(240px, 1fr);
  }
  .collection :deep(.register) {
    /* Size the results from the space below the actual filters, regardless of row count. */
    contain: size;
    max-height: none;
    scroll-padding-top: 2.65rem;
  }
  .collection :deep(th) {
    font-size: calc(1rem - 1px);
    height: 2.65rem;
  }
  .collection :deep(td) {
    font-size: 1rem;
    height: 3.65rem;
  }
  .collection :deep(td button) {
    font-size: inherit;
  }
  .collection :deep(.portrait) {
    min-width: 2rem;
  }
  .collection :deep(.history) {
    width: 6rem;
  }
  .empty {
    align-content: center;
    padding: 0;
  }
}
@media (hover: hover) {
  .collection :deep(tbody tr:not(.selected):hover) {
    background: var(--bg);
  }
  .collection :deep(td button:hover),
  .clear:hover {
    text-decoration: underline;
  }
}
@container archive (max-width: 680px) {
  .intro {
    gap: 2px;
    flex-direction: column;
    align-items: flex-start;
  }
  .intro span {
    font-size: 12px;
  }
  .actions {
    gap: 7px;
  }
}
@container archive (max-width: 490px) {
  .intro span {
    display: none;
  }
  .actions .btn {
    padding-inline: 10px;
    gap: 6px;
    font-size: 13px;
  }
  .actions .clear {
    font-size: 13px;
  }
}
@container archive (max-width: 395px) {
  .actions .btn svg {
    display: none;
  }
}
@container register (max-width: 1080px) {
  .collection :deep(:is(th, td)) {
    padding-inline: 7px;
  }
}
@container register (max-width: 680px) {
  .collection :deep(:is(th, td)) {
    padding-inline: 5px;
    font-size: 13px;
  }
  .collection :deep(.register) {
    max-height: max(335px, calc(100dvh - 365px));
  }
}
@container register (max-width: 335px) {
  .collection :deep(:is(th, td)) {
    padding-inline: 3px;
    font-size: 12px;
  }
}
</style>
