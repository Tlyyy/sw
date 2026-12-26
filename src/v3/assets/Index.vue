<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Copy,
  ExternalLink,
  Files,
  Search,
  X,
  LayoutGrid,
  Rows3,
  PawPrint,
  Crown,
  Swords,
  BookOpen,
  Images,
  Columns2,
  Maximize2,
} from "lucide-vue-next";
import { catalog } from "../../data/catalog";
import { formatGemLevel } from "../../domain/gems";
import { buildPetViews } from "../../domain/pets";
import { accountIds, type AccountId, type EvidenceSource } from "../../domain/types";
import { publicAsset } from "../../utils/publicAsset";
import Account from "../Account.vue";
import Modal from "../Modal.vue";
import { useBook } from "../context";
import { accountOf, currentCatalog } from "../model";
import AssetFacts from "./AssetFacts.vue";
import Album from "./Album.vue";
import Compare from "./Compare.vue";
import CopyText from "./CopyText.vue";
import Editor from "./Editor.vue";
import History from "./History.vue";
import Portrait from "./Portrait.vue";
import {
  gemProgress,
  identifier,
  imagesOf,
  matches,
  nameplate,
  oldGem,
  sameGroup,
  searchFields,
  shareText,
  skillLibrary,
  type Asset,
  type Skill,
} from "./archive";

const { book, focus } = useBook();
const categories = ["宠物", "神兽", "装备", "技能", "原图"] as const;
const symbols = { 宠物: PawPrint, 神兽: Crown, 装备: Swords, 技能: BookOpen, 原图: Images };
const album = ref(true);
type Category = (typeof categories)[number];
const category = ref<Category>("宠物");
const account = ref<AccountId | "">("");
const query = ref("");
const filter = ref("");
const chosen = ref<string[]>([]);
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
const data = computed(() => currentCatalog(book.value));
const pets = computed(() => buildPetViews(data.value));
const all = computed<Asset[]>(() => [...pets.value, ...data.value.equipment]);
const byId = computed(() => new Map(all.value.map((item) => [item.id, item])));
const index = computed(() => new Map(all.value.map((item) => [item.id, searchFields(item)])));
const shotOwners = computed(
  () => new Map(all.value.flatMap((item) => imagesOf(item).map((shot) => [shot.id, item] as const))),
);
const detail = computed(() => byId.value.get(detailId.value));
const peers = computed(() => {
  const row = detail.value;
  return row ? [row, ...all.value.filter((item) => item.id !== row.id && sameGroup(item, row))] : [];
});
const list = computed(() => category.value !== "技能" && category.value !== "原图");
const petOrder = {
  天资: "talent",
  灵力: "spirit",
  攻击: "attack",
  速度: "speed",
  防御: "defense",
  气血: "hp",
  技能数: "skillCount",
} as const;
const options = computed(() => {
  if (category.value === "装备") return [...new Set(data.value.equipment.map((row) => row.slot))];
  if (category.value === "原图") return ["宠物", "装备", "宝石行情"];
  if (category.value === "技能") return [...new Set(skillList.value.rows.map((row) => row.type))];
  return Object.keys(petOrder);
});
const scopedPets = computed(() => pets.value.filter((pet) => !account.value || pet.accountId === account.value));
const scopedGear = computed(() =>
  data.value.equipment.filter((item) => !account.value || item.accountId === account.value),
);
const visible = computed<Asset[]>(() => {
  const match = (row: Asset) => matches(query.value, index.value.get(row.id) ?? "");
  if (category.value === "装备")
    return scopedGear.value.filter((item) => (!filter.value || item.slot === filter.value) && match(item));
  const rows = scopedPets.value.filter((pet) => (category.value !== "神兽" || pet.beastType) && match(pet));
  const metric = petOrder[filter.value as keyof typeof petOrder];
  return metric ? rows.sort((a, b) => (b[metric] ?? 0) - (a[metric] ?? 0)) : rows;
});
const skillList = computed(() => skillLibrary(scopedPets.value));
const usage = computed(() => skillList.value.usage);
const skills = computed(() =>
  skillList.value.rows.filter(
    (row) =>
      (!filter.value || filter.value === row.type) &&
      (!account.value || usage.value.has(row.name)) &&
      matches(
        query.value,
        [row.name, row.type, row.note, row.certainty, ...(usage.value.get(row.name) ?? []).map(identifier)].join(
          " ",
        ),
      ),
  ),
);
const kinds = { pet: "宠物", equipment: "装备", market: "宝石行情" };
function caption(shot: EvidenceSource) {
  const item = shotOwners.value.get(shot.id);
  return item ? identifier(item) : kinds[shot.kind];
}
const photos = computed(() =>
  catalog.evidence
    .filter(
      (row) =>
        (!account.value || row.accountId === account.value) &&
        (!filter.value || kinds[row.kind] === filter.value) &&
        matches(query.value, [caption(row), kinds[row.kind], row.capturedAt, row.file, oldGem(row)].join(" ")),
    )
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)),
);
const photoIndex = computed(() => photos.value.findIndex((row) => row.id === photo.value?.id));
const count = computed(() =>
  category.value === "技能"
    ? skills.value.length
    : category.value === "原图"
      ? photos.value.length
      : visible.value.length,
);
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
    if (byId.value.has(value)) open(value);
    focus.value = "";
  },
  { immediate: true },
);

function fromIds(ids: string[]) {
  return ids.flatMap((id) => byId.value.get(id) ?? []);
}
function switchTo(next: Category) {
  if (category.value === next) return;
  if ((category.value === "装备") !== (next === "装备") || !list.value) chosen.value = [];
  category.value = next;
  query.value = "";
  filter.value = "";
}
function reset() {
  account.value = "";
  query.value = "";
  filter.value = "";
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
      <div>
        <h1>资产档案</h1>
        <p>
          {{ account || "全部账号" }} · {{ scopedPets.length }} 只宠物，含
          {{ scopedPets.filter((row) => row.beastType).length }} 只神兽 · {{ scopedGear.length }} 件装备
        </p>
      </div>
      <div class="actions">
        <button v-if="draftText || draft.selectedIds.length" class="btn" @click="showDraft = true">
          <Files :size="16" />旧版发布草稿
        </button>
        <div v-if="list" class="switch" aria-label="显示方式">
          <button :aria-pressed="album" @click="album = true" aria-label="图册视图">
            <LayoutGrid :size="17" /><span>图册</span>
          </button>
          <button :aria-pressed="!album" @click="album = false" aria-label="列表视图">
            <Rows3 :size="17" /><span>列表</span>
          </button>
        </div>
      </div>
    </header>
    <section class="collection">
      <div class="panel catalogue-head">
        <div class="tabs categories" aria-label="档案分类">
          <button
            v-for="kind in categories"
            :key="kind"
            :class="{ active: kind === category }"
            :aria-pressed="kind === category"
            @click="switchTo(kind)"
          >
            <component :is="symbols[kind]" :size="17" aria-hidden="true" />{{ kind }}
          </button>
        </div>
        <div class="filters">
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
          <label class="search"
            ><Search :size="17" />
            <input
              v-model="query"
              type="search"
              aria-label="搜索档案"
              :placeholder="category === '原图' ? '搜索名称、日期或文件名' : '搜索名称、属性或技能'"
            />
          </label>
        </div>
      </div>
      <div class="summary">
        <span aria-live="polite" class="counter"
          >{{ category }} <b>{{ count }}</b></span
        >
        <span v-if="list && !chosen.length" class="muted"><Columns2 :size="16" />勾选两项及以上进行对比</span>
        <span v-else-if="category === '技能' && account" class="muted">当前账号已掌握</span>
      </div>
      <div v-if="chosen.length && list" class="tray">
        <div class="picked-icons">
          <Portrait v-for="asset in fromIds(chosen.slice(0, 5))" :key="asset.id" :asset="asset" />
        </div>
        <span>已选 {{ chosen.length }} 项</span>
        <button class="btn small" @click="chosen = []"><X :size="14" />清空</button>
        <button class="btn primary small" :disabled="chosen.length < 2" @click="compare(chosen)">开始对比</button>
      </div>
      <div v-if="!count" class="empty">
        <p>没有符合条件的{{ category }}</p>
        <button class="btn" @click="reset">清除筛选</button>
      </div>
      <div v-else-if="category === '技能'" class="skills">
        <button v-for="row in skills" :key="row.type + row.name" class="skill" @click="skill = row">
          <img v-if="row.icon" :src="publicAsset(row.icon)" width="42" height="42" alt="" loading="lazy" />
          <span
            ><b>{{ row.name }}</b
            ><small>{{ row.type }} · {{ usage.get(row.name)?.length ?? 0 }} 只</small></span
          >
        </button>
      </div>
      <div v-else-if="category === '原图'" class="gallery">
        <button v-for="row in photos" :key="row.id" @click="photo = row">
          <img :src="publicAsset(row.sourcePath)" loading="lazy" :alt="row.file" />
          <span>{{ caption(row) }}</span>
          <small>{{ row.capturedAt }} <Maximize2 :size="14" /></small>
        </button>
      </div>
      <Album
        v-else-if="album"
        v-model="chosen"
        :items="visible"
        :filter="filter"
        @open="open"
        @history="
          (id) => {
            open(id);
            panel = '成长历史';
          }
        "
      />
      <div v-else class="panel asset-list">
        <div v-for="item in visible" :key="item.id" class="row" :class="{ selected: chosen.includes(item.id) }">
          <label class="choose">
            <input v-model="chosen" type="checkbox" :value="item.id" :aria-label="'对比 ' + identifier(item)" />
          </label>
          <button class="open" :aria-label="'查看 ' + identifier(item)" @click="open(item.id)">
            <Portrait :asset="item" />
            <span class="identity">
              <b>{{ item.name }}</b>
              <small>{{ nameplate(item) }} · {{ "gem" in item ? item.type : item.role.primary }}</small>
            </span>
            <Account :id="item.accountId" />
            <span v-if="'gem' in item" class="metrics gear">
              <span
                ><small>{{ item.gem.name }}</small
                >{{ formatGemLevel(item.gem.level) }}</span
              >
              <span><small>镶嵌进度</small>{{ gemProgress(item.gem) }}</span>
              <span><small>特技与特效</small>{{ item.effects.join("、") || "—" }}</span>
            </span>
            <span v-else class="metrics" :data-sort="filter">
              <span><small>天资</small>{{ item.talent ?? "—" }}</span>
              <span><small>攻击</small>{{ item.attack }}</span>
              <span><small>灵力</small>{{ item.spirit }}</span>
              <span><small>速度</small>{{ item.speed }}</span>
              <span><small>防御</small>{{ item.defense }}</span>
              <span><small>气血</small>{{ item.hp }}</span>
              <span><small>技能数</small>{{ item.skillCount }}</span>
            </span>
            <ChevronRight class="chevron" :size="18" />
          </button>
        </div>
      </div>
    </section>

    <Modal v-if="detail" :title="identifier(detail)" :width="700" @close="leaveEditor()">
      <div ref="tabBar" class="tabs detail-tabs">
        <button v-for="tab in tabs" :key="tab" :class="{ active: tab === panel }" @click="leaveEditor(tab)">
          {{ tab }}
        </button>
      </div>
      <template v-if="panel === '详情'">
        <div class="detail-cover">
          <Portrait :asset="detail" />
          <div>
            <strong>{{ detail.name }} · {{ "gem" in detail ? detail.slot : detail.role.primary }}</strong>
            <p>{{ "gem" in detail ? detail.type : detail.meta }}</p>
          </div>
          <button @click="panel = '成长历史'"><Images :size="16" />原图 {{ imagesOf(detail).length }}</button>
        </div>
        <AssetFacts :asset="detail" />
      </template>
      <History v-else-if="panel === '成长历史'" :asset="detail" />
      <Editor
        v-else-if="panel === '编辑档案'"
        ref="editor"
        :asset="detail"
        @saved="panel = '成长历史'"
        @cancel="leaveEditor('详情')"
      />
      <CopyText v-else :text="shareText([detail])" />
      <template v-if="panel === '详情'" #footer>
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
        <button v-for="item in fromIds(draft.selectedIds)" :key="item.id" class="btn small" @click="open(item.id)">
          {{ identifier(item) }}
        </button>
      </div>
      <CopyText :text="draftText" />
    </Modal>
    <Modal v-if="skill" :title="skill.name" @close="skill = undefined">
      <div class="skill">
        <img v-if="skill.icon" :src="publicAsset(skill.icon)" alt="" width="50" height="50" />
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
    <Modal v-if="photo" :title="caption(photo)" :width="800" @close="photo = undefined">
      <a class="photo" :href="publicAsset(photo.sourcePath)" target="_blank" rel="noopener">
        <img :src="publicAsset(photo.sourcePath)" :alt="photo.file" />
        <span
          ><time>{{ photo.capturedAt }}</time
          >打开原图 <ExternalLink :size="14"
        /></span>
      </a>
      <p v-if="oldGem(photo)">{{ oldGem(photo) }}</p>
      <template #footer>
        <button
          class="btn"
          :disabled="photoIndex <= 0"
          aria-label="上一张"
          @click="photo = photos[photoIndex - 1]"
        >
          <ArrowLeft :size="16" />
        </button>
        <span>{{ photoIndex + 1 }}/{{ photos.length }}</span>
        <button
          class="btn"
          :disabled="photoIndex >= photos.length - 1"
          aria-label="下一张"
          @click="photo = photos[photoIndex + 1]"
        >
          <ArrowRight :size="16" />
        </button>
        <button v-if="shotOwners.has(photo.id)" class="btn primary" @click="open(shotOwners.get(photo.id)!.id)">
          查看档案
        </button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.archive,
.collection,
.catalogue-head,
.filters,
.asset-list {
  min-width: 0;
}
.catalogue-head.panel {
  padding: 14px;
}
.switch {
  display: flex;
  gap: 3px;
  padding: 4px;
  border-radius: 12px;
  background: var(--paper);
  border: 1px solid var(--line);
}
.switch button,
.categories button,
.summary > span,
.detail-cover button,
.photo span {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
}
.switch button {
  font-size: 14px;
  color: var(--muted);
  padding: 8px 14px;
  border-radius: 8px;
}
.switch [aria-pressed="true"] {
  color: var(--accent);
  background: var(--soft);
  font-weight: 600;
}
.categories.tabs {
  background: none;
  padding: 0;
}
.categories.tabs button {
  padding: 11px 15px;
  font-weight: 600;
}
.categories.tabs button.active {
  background: #124f44;
  color: #fff;
}
.summary .counter {
  gap: 9px;
  font-size: 17px;
}
.counter b {
  font-size: 13px;
  padding: 1px 8px;
  border-radius: 6px;
  color: var(--accent);
  background: #dceee5;
}
.picked-icons {
  display: flex;
  padding-left: 10px;
  --portrait: 32px;
}
.picked-icons > * {
  margin-left: -10px;
  box-shadow: 0 0 0 2px var(--paper);
}
.detail-cover {
  --portrait: 66px;
  display: flex;
  gap: 16px;
  align-items: center;
  padding: 18px;
  margin-bottom: 22px;
  border-radius: 14px;
  background: #133f37;
  color: #fff;
}
.detail-cover strong {
  font-size: 18px;
}
.detail-cover p {
  margin-top: 4px;
  font-size: 13px;
  color: #d1e5da;
}
.detail-cover button {
  flex: none;
  margin-left: auto;
  color: #f2d9a1;
  padding: 8px;
}
.catalogue-head,
.filters,
.summary,
.tray,
.skill,
.row,
.linked {
  display: flex;
  align-items: center;
  gap: 10px;
}
.catalogue-head,
.summary {
  justify-content: space-between;
}
.categories,
.detail-tabs {
  flex: none;
}
.categories button,
.detail-tabs button {
  white-space: nowrap;
}
.detail-tabs {
  margin-bottom: 20px;
}
.search {
  position: relative;
  min-width: 0;
}
.search svg {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  left: 12px;
  color: var(--muted);
}
.search input {
  width: 100%;
  padding-left: 37px;
}
.filters select {
  width: auto;
}
.summary {
  margin: 19px 0 13px;
  font-size: 13px;
}
.summary > span:first-child {
  font-weight: 600;
}
.tray {
  position: sticky;
  top: 86px;
  z-index: 2;
  padding: 9px 12px;
  border-radius: 10px;
  background: var(--soft);
  color: var(--accent);
  margin-bottom: 12px;
  border: 1px solid #bfdbce;
  box-shadow: 0 6px 15px #163e3312;
}
.tray span {
  margin-right: auto;
  font-size: 14px;
  font-weight: 600;
}
.row {
  gap: 4px;
  border-bottom: 1px solid var(--line);
}
.row:last-child {
  border: none;
}
.row.selected {
  background: var(--soft);
}
.choose {
  display: grid;
  place-items: center;
  min-height: 44px;
  width: 36px;
  flex: none;
  cursor: pointer;
}
.choose input {
  width: 17px;
  height: 17px;
  margin: 0;
  cursor: pointer;
  accent-color: var(--accent);
}
.open,
.skills button,
.gallery button {
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  min-width: 0;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.open {
  width: 100%;
  display: grid;
  grid-template-columns: 50px 160px 82px minmax(0, 1fr) 18px;
  gap: 18px;
  align-items: center;
  padding: 15px 6px;
}
.identity {
  display: grid;
  gap: 3px;
}
.identity b {
  font-size: 16px;
}
small {
  font-size: 12px;
  color: var(--muted);
  font-weight: 400;
  line-height: 1.55;
  display: block;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 8px;
  font-weight: 600;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}
.metrics.gear {
  grid-template-columns: 1fr 1fr 1.3fr;
}
.metrics small {
  margin-bottom: 3px;
}
.chevron {
  color: var(--muted);
}
.empty {
  text-align: center;
  color: var(--muted);
  padding: 64px 0;
}
.empty p {
  margin-bottom: 12px;
}
.skills {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
  gap: 10px;
}
.skills button,
.gallery button {
  background: var(--paper);
  border: 1px solid var(--line);
}
.skill {
  padding: 14px 12px;
  border-radius: 10px;
  font-size: 14px;
}
.skill img {
  border-radius: 9px;
}
.gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(212px, 1fr));
  gap: 22px 16px;
  margin-top: 16px;
}
.gallery button {
  font-size: 14px;
  font-weight: 600;
  padding: 0 0 12px;
  border-radius: 14px;
  overflow: hidden;
}
.gallery button span,
.gallery button small {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 4px 12px 0;
}
.gallery button small svg {
  color: var(--accent);
}
.gallery img {
  aspect-ratio: 1.5;
  width: 100%;
  object-fit: contain;
  background: var(--bg);
  border-radius: 0;
  margin-bottom: 5px;
}
.linked {
  flex-wrap: wrap;
  margin: 12px 0;
}
.photo {
  display: grid;
  gap: 12px;
  text-decoration: none;
  color: #f1d599;
  padding: 14px;
  border-radius: 14px;
  background: #122e2a;
  margin-bottom: 8px;
}
.photo span {
  padding: 4px;
  font-size: 14px;
}
.photo time {
  margin-right: auto;
  color: #d1e5da;
}
.photo img {
  max-width: 100%;
  max-height: 56dvh;
  min-width: 0;
  border-radius: 7px;
  justify-self: center;
}
@media (hover: hover) {
  .row:not(.selected):hover,
  .skills button:hover {
    background: var(--bg);
  }
  .open:hover .identity b,
  .gallery button:hover {
    color: var(--accent);
  }
}
@media (max-width: 1120px) {
  .catalogue-head {
    flex-direction: column;
    align-items: stretch;
    gap: 14px;
  }
  .categories {
    align-self: flex-start;
  }
  .search {
    flex: 1;
  }
  .open {
    grid-template-columns: 50px 140px 72px minmax(0, 1fr) 18px;
    gap: 12px;
  }
  .metrics > span:nth-child(n + 6) {
    display: none;
  }
  .metrics {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}
@media (max-width: 900px) {
  .open {
    --portrait: 42px;
    grid-template-columns: 42px minmax(0, 1fr) max-content 18px;
    gap: 10px;
  }
  .metrics {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .open .metrics > span:nth-child(n + 6) {
    display: block;
  }
  .metrics {
    grid-template-columns: repeat(7, minmax(0, 1fr));
    font-size: 14px;
  }
  .choose {
    align-self: start;
    margin-top: 15px;
  }
}
@media (max-width: 650px) {
  .archive .page-head {
    position: relative;
  }
  .switch {
    position: absolute;
    top: -4px;
    right: 0;
    padding: 2px;
  }
  .switch button {
    width: 38px;
    height: 36px;
    padding: 0;
  }
  .switch button span {
    display: none;
  }
  .archive .page-head p {
    margin-top: 10px;
  }
  .catalogue-head.panel {
    padding: 10px;
    gap: 10px;
  }
  .categories.tabs button {
    flex-direction: column;
    padding: 7px 0;
    gap: 3px;
    min-height: 50px;
    font-size: 13px;
  }
  .detail-cover {
    --portrait: 50px;
    padding: 12px;
    gap: 10px;
  }
  .detail-cover strong {
    font-size: 15px;
  }
  .detail-cover button {
    flex-direction: column;
    padding: 3px;
    font-size: 12px;
  }
  .detail-cover p {
    font-size: 12px;
  }
  .photo {
    padding: 7px;
  }
  .picked-icons > :nth-child(n + 3) {
    display: none;
  }
  .filters {
    display: grid;
    grid-template-columns: 1fr 1.18fr;
  }
  .filters select,
  .search input {
    font-size: 16px;
    width: 100%;
    min-width: 0;
  }
  .search {
    grid-column: 1 / -1;
    grid-row: 1;
  }
  .categories,
  .detail-tabs {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 2px;
  }
  .detail-tabs {
    grid-template-columns: 0.72fr repeat(3, minmax(0, 1fr));
  }
  .categories button,
  .detail-tabs button {
    font-size: 14px;
    padding-inline: 0;
    justify-content: center;
    min-width: 0;
    min-height: 40px;
  }
  .summary {
    margin-top: 16px;
  }
  .tray {
    top: 70px;
    gap: 6px;
    padding: 6px;
    font-size: 13px;
  }
  .tray .btn {
    padding-inline: 9px;
  }
  .skills,
  .gallery {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .skill {
    padding: 11px 7px;
    gap: 7px;
    font-size: 13px;
  }
  .skill img {
    width: 36px;
    height: 36px;
  }
  .gallery {
    gap: 14px 10px;
  }
  .gallery button {
    font-size: 13px;
  }
  .choose {
    width: 30px;
    margin-left: -6px;
  }
  .open {
    padding-inline: 0;
    gap: 8px;
    font-size: 13px;
  }
  .metrics {
    margin-top: 4px;
    margin-left: -26px;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .open .metrics > span:nth-child(n + 5) {
    display: none;
  }
  .open .metrics:is([data-sort="防御"], [data-sort="气血"], [data-sort="技能数"]) > span:nth-child(4) {
    display: none;
  }
  .open .metrics[data-sort="防御"] > span:nth-child(5),
  .open .metrics[data-sort="气血"] > span:nth-child(6),
  .open .metrics[data-sort="技能数"] > span:nth-child(7) {
    display: block;
  }
  .metrics.gear {
    grid-template-columns: 1fr 1.15fr 1.1fr;
    font-size: 13px;
  }
}
@media (max-width: 380px) {
  .picked-icons {
    display: none;
  }
}
</style>
