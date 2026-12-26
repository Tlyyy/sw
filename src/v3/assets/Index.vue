<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  ArrowLeft,
  ArrowRight,
  ArrowDown,
  ChevronDown,
  Copy,
  ExternalLink,
  Files,
  Search,
  X,
  Backpack,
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
  skillName,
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
const sortKey = computed(() => petOrder[filter.value as keyof typeof petOrder]);
const statColumns = computed(() => {
  const keys = Object.keys(petOrder) as (keyof typeof petOrder)[];
  return sortKey.value ? keys.sort((a, b) => +(b === filter.value) - +(a === filter.value)) : keys;
});
const options = computed(() => {
  if (category.value === "装备") return [...new Set(data.value.equipment.map((row) => row.slot))];
  if (category.value === "原图") return ["宠物", "装备", "宝石行情"];
  if (category.value === "技能") return [...new Set(skillList.value.rows.map((row) => row.type))];
  return Object.keys(petOrder);
});
const scopedPets = computed(() =>
  pets.value.filter((pet) => !account.value || pet.accountId === account.value),
);
const scopedGear = computed(() =>
  data.value.equipment.filter((item) => !account.value || item.accountId === account.value),
);
const visible = computed<Asset[]>(() => {
  const match = (row: Asset) => matches(query.value, index.value.get(row.id) ?? "");
  if (category.value === "装备")
    return scopedGear.value.filter((item) => (!filter.value || item.slot === filter.value) && match(item));
  const rows = scopedPets.value.filter((pet) => (category.value !== "神兽" || pet.beastType) && match(pet));
  const metric = sortKey.value;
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
        [
          row.name,
          row.type,
          row.note,
          row.certainty,
          ...(usage.value.get(row.name) ?? []).map(identifier),
        ].join(" "),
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
        matches(
          query.value,
          [caption(row), kinds[row.kind], row.capturedAt, row.file, oldGem(row)].join(" "),
        ),
    )
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)),
);
const photoIndex = computed(() => photos.value.findIndex((row) => row.id === photo.value?.id));
const dates = computed(() => {
  const groups = new Map<string, EvidenceSource[]>();
  for (const row of photos.value) {
    if (!groups.has(row.capturedAt)) groups.set(row.capturedAt, []);
    groups.get(row.capturedAt)!.push(row);
  }
  return groups;
});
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
    if (value.startsWith("skill|")) {
      switchTo("技能");
      inspectSkill(value.slice(6));
    }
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
      </div>
      <div class="actions">
        <button v-if="draftText || draft.selectedIds.length" class="btn" @click="showDraft = true">
          <Files :size="16" />旧版发布草稿
        </button>
        <div v-if="list" class="switch tabs" aria-label="显示方式">
          <button
            :class="{ active: album }"
            :aria-pressed="album"
            @click="album = true"
            aria-label="图册视图"
          >
            <Backpack :size="17" /><span>背包</span>
          </button>
          <button
            :class="{ active: !album }"
            :aria-pressed="!album"
            @click="album = false"
            aria-label="列表视图"
          >
            <Rows3 :size="17" /><span>列表</span>
          </button>
        </div>
      </div>
    </header>
    <section class="collection">
      <div class="catalogue-head">
        <div class="tabs categories" aria-label="档案分类">
          <button
            v-for="kind in categories"
            :key="kind"
            :class="{ active: kind === category }"
            :aria-label="kind"
            :aria-pressed="kind === category"
            @click="switchTo(kind)"
          >
            <component :is="symbols[kind]" :size="17" aria-hidden="true" />{{ kind }}
          </button>
        </div>
        <label class="search">
          <Search :size="17" />
          <input
            v-model="query"
            type="search"
            aria-label="搜索档案"
            :placeholder="category === '原图' ? '搜索原图' : '搜索档案'"
          />
        </label>
        <div class="filters">
          <label>
            <select v-model="account" aria-label="筛选账号">
              <option value="">全部账号</option>
              <option v-for="id in accountIds" :key="id">{{ id }}</option>
            </select>
            <ChevronDown :size="15" aria-hidden="true" />
          </label>
          <label>
            <select v-model="filter" aria-label="排序或筛选">
              <option value="">
                {{ list && category !== "装备" ? "默认顺序" : category === "装备" ? "全部部位" : "全部类型" }}
              </option>
              <option v-for="option in options" :key="option" :value="option">
                {{ option }}{{ list && category !== "装备" ? "从高到低" : "" }}
              </option>
            </select>
            <ChevronDown :size="15" aria-hidden="true" />
          </label>
          <span aria-live="polite" class="counter"
            >共 <b>{{ count }}</b>
            {{ category === "装备" ? "件" : list ? "只" : category === "原图" ? "张" : "项" }}</span
          >
        </div>
      </div>
      <div v-if="chosen.length && list" class="tray">
        <div class="picked-icons">
          <Portrait v-for="asset in fromIds(chosen.slice(0, 5))" :key="asset.id" :asset="asset" />
        </div>
        <span>已选 {{ chosen.length }} 项</span>
        <button class="btn small" @click="chosen = []"><X :size="14" />清空</button>
        <button class="btn primary small" :disabled="chosen.length < 2" @click="compare(chosen)">
          开始对比
        </button>
      </div>
      <div v-if="!count" class="empty">
        <Search :size="26" />
        <p>没有符合条件的{{ category }}</p>
        <button class="btn" @click="reset">清除筛选</button>
      </div>
      <div v-else-if="category === '技能'" class="skills">
        <button
          v-for="row in skills"
          :key="row.type + row.name"
          class="skill"
          :title="row.type + ' · ' + row.name"
          @click="skill = row"
        >
          <img v-if="row.icon" :src="publicAsset(row.icon)" width="54" height="54" alt="" loading="lazy" />
          <span>
            <b>{{ row.name }}</b>
            <small>{{ row.type }} · {{ usage.get(row.name)?.length ?? 0 }} 只</small>
          </span>
        </button>
      </div>
      <div v-else-if="category === '原图'" class="gallery">
        <section v-for="[date, shots] in dates" :key="date">
          <h2>
            {{ date }}<small>{{ shots.length }} 张</small>
          </h2>
          <div class="photos">
            <button v-for="row in shots" :key="row.id" @click="photo = row">
              <img :src="publicAsset(row.sourcePath)" loading="lazy" :alt="row.file" />
              <span>{{ caption(row) }} <Maximize2 :size="14" /></span>
            </button>
          </div>
        </section>
      </div>
      <Album
        v-else-if="album"
        v-model="chosen"
        :items="visible"
        :filter="filter"
        :metric="sortKey"
        @open="open"
        @skill="inspectSkill"
        @history="
          (id) => {
            open(id);
            panel = '成长历史';
          }
        "
      />
      <div v-else class="asset-list" :class="{ gear: category === '装备' }">
        <div class="list-head">
          <span class="choose" aria-hidden="true"><Columns2 :size="15" /></span>
          <span>档案</span>
          <template v-if="category === '装备'">
            <span>宝石</span><span>镶嵌进度</span><span>特技与特效</span>
          </template>
          <button
            v-for="label in category === '装备' ? [] : statColumns"
            :key="label"
            :aria-pressed="filter === label"
            @click="filter = filter === label ? '' : label"
          >
            {{ label }}<ArrowDown v-if="filter === label" :size="13" />
          </button>
        </div>
        <div
          v-for="item in visible"
          :key="item.id"
          class="row"
          :class="{ selected: chosen.includes(item.id) }"
        >
          <label class="choose">
            <input
              v-model="chosen"
              type="checkbox"
              :value="item.id"
              :aria-label="'对比 ' + identifier(item)"
            />
          </label>
          <button class="open" :aria-label="'查看 ' + identifier(item)" @click="open(item.id)">
            <span class="identity">
              <Portrait :asset="item" />
              <span>
                <b>{{ item.name }}</b>
                <small
                  >{{ item.accountId }} · {{ nameplate(item)
                  }}<span> · {{ "gem" in item ? item.type : item.role.primary }}</span></small
                >
              </span>
            </span>
            <template v-if="'gem' in item">
              <span
                >{{ item.gem.name }}<small>{{ formatGemLevel(item.gem.level) }}</small></span
              >
              <span>{{ gemProgress(item.gem) }}</span>
              <span>{{ item.effects.join("、") || "—" }}</span>
            </template>
            <template v-else>
              <span v-for="label in statColumns" :key="label" :class="{ ranked: label === filter }">{{
                item[petOrder[label]] ?? "—"
              }}</span>
            </template>
          </button>
        </div>
      </div>
    </section>

    <Modal v-if="detail" :title="identifier(detail)" :width="960" @close="leaveEditor()">
      <div ref="tabBar" class="tabs detail-tabs">
        <button v-for="tab in tabs" :key="tab" :class="{ active: tab === panel }" @click="leaveEditor(tab)">
          {{ tab }}
        </button>
      </div>
      <AssetFacts v-if="panel === '详情'" :asset="detail" show-evidence />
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
        <img v-if="skill.icon" :src="publicAsset(skill.icon)" alt="" width="50" height="50" />
        <span
          >{{ skill.type }} · {{ skill.certainty }}<small>{{ skill.note }}</small></span
        >
      </div>
      <p class="muted">已掌握此技能的宠物 · {{ usage.get(skill.name)?.length ?? 0 }} 只</p>
      <div class="linked">
        <button v-for="pet in usage.get(skill.name)" :key="pet.id" class="btn small" @click="open(pet.id)">
          <Portrait :asset="pet" />{{ identifier(pet) }}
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
        <button
          v-if="shotOwners.has(photo.id)"
          class="btn primary"
          @click="open(shotOwners.get(photo.id)!.id)"
        >
          查看档案
        </button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.archive {
  --archive-top: 6px;
  min-width: 0;
}
.collection {
  container: collection / inline-size;
  background: var(--paper);
  min-width: 0;
  border-radius: var(--radius);
  border: 1px solid var(--line);
  --pad: 12px;
}
.collection:has(.tray) {
  --archive-offset: 57px;
}
.switch button,
.categories,
.categories button,
.filters,
.tray,
.picked-icons,
.skill,
.linked,
.identity,
.photos span,
.photo span {
  display: flex;
  align-items: center;
  gap: 8px;
}
.catalogue-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: var(--pad);
}
.categories {
  gap: 3px;
  flex-shrink: 0;
}
.categories button {
  font-size: 16px;
  justify-content: center;
  padding-inline: 16px;
}
.search {
  position: relative;
  min-width: 0;
  flex: 1;
  max-width: 330px;
  margin-left: auto;
}
.search svg {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  left: 11px;
  color: var(--muted);
}
.search input[type="search"] {
  width: 100%;
  padding-left: 35px;
  font-size: 14px;
  background: var(--wash);
}
.filters {
  gap: 10px;
  font-size: 14px;
}
.filters label {
  position: relative;
  min-width: 0;
}
.filters label svg {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  right: 9px;
  pointer-events: none;
  color: var(--muted);
}
.filters select {
  appearance: none;
  background: var(--wash);
  padding: 8px 30px 8px 12px;
  min-width: 0;
  font-size: 14px;
}
.counter {
  color: var(--muted);
  margin-left: 4px;
  white-space: nowrap;
}
.counter b {
  color: var(--ink);
}
.tray {
  position: sticky;
  top: var(--archive-top);
  z-index: 4;
  padding: 10px var(--pad);
  border-top: 1px solid var(--line);
  background: var(--wash);
  color: var(--ink);
}
.tray > span {
  margin-right: auto;
  font-size: 14px;
  font-weight: 600;
}
.picked-icons {
  padding-left: 10px;
  --portrait: 32px;
  gap: 0;
}
.picked-icons > * {
  margin-left: -10px;
  box-shadow: 0 0 0 2px var(--paper);
}
.empty {
  display: grid;
  justify-items: center;
  gap: 15px;
  text-align: center;
  color: var(--muted);
  padding: 66px 0;
  border-top: 1px solid var(--line);
}
small {
  display: block;
  font-size: 12px;
  line-height: 1.5;
  color: var(--muted);
  font-weight: 400;
}
.skills {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  margin: 0 var(--pad) var(--pad);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--inset);
  background: var(--pet);
  padding: 12px 5px;
  gap: 5px;
  max-height: clamp(380px, 60dvh, 622px);
  overflow: auto;
  overscroll-behavior: contain;
}
.skill {
  padding: 14px;
  gap: 12px;
  text-align: left;
  font-size: 14px;
}
.skill img {
  border-radius: 3px;
  box-shadow:
    0 0 0 2px var(--track),
    0 1px 0 3px var(--wash);
}
.skills button {
  flex-direction: column;
  justify-content: center;
  text-align: center;
  padding: 8px 0;
  gap: 7px;
  font-size: 13px;
  border-radius: 8px;
}
.skills small {
  font-size: 11px;
}
.gallery {
  padding: 0 var(--pad) 28px;
}
.gallery h2 {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 20px 0 14px;
  border-top: 1px solid var(--line);
  font-size: 17px;
}
.gallery section + section {
  margin-top: 22px;
}
.gallery h2 small {
  font-size: 13px;
}
.photos {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(224px, 1fr));
  gap: 23px 18px;
}
.photos button {
  text-align: left;
  display: grid;
  min-width: 0;
  font-size: 14px;
  gap: 9px;
}
.photos span {
  justify-content: space-between;
}
.photos img {
  width: 100%;
  aspect-ratio: 1.5;
  object-fit: contain;
  border-radius: calc(var(--radius) * 0.75);
  background: var(--wash);
}
.linked {
  flex-wrap: wrap;
  margin: 12px 0;
  --portrait: 30px;
}
.photo {
  display: grid;
  gap: 14px;
  margin-bottom: 8px;
}
.photo span {
  font-size: 14px;
}
.photo time {
  color: var(--muted);
  margin-right: auto;
}
.photo img {
  max-width: 100%;
  max-height: 56dvh;
  min-width: 0;
  border-radius: var(--radius);
  justify-self: center;
}
.asset-list {
  --choice: 52px;
  --fields: minmax(200px, 1.65fr) repeat(7, minmax(0, 1fr));
  --portrait: 44px;
}
.asset-list.gear {
  --fields: minmax(200px, 1.25fr) repeat(2, minmax(0, 1fr)) minmax(0, 1.5fr);
}
.list-head,
.row,
.open {
  display: grid;
  align-items: center;
  text-align: left;
}
.list-head,
.row {
  border-top: 1px solid var(--line);
  padding-right: var(--pad);
}
.list-head {
  position: sticky;
  top: calc(var(--archive-top) + var(--archive-offset, 0px));
  z-index: 2;
  background: var(--wash);
  color: var(--muted);
  font-size: 13px;
  grid-template-columns: var(--choice) var(--fields);
}
.list-head button {
  display: flex;
  align-items: center;
  gap: 3px;
  min-height: 43px;
}
.ranked,
.list-head button[aria-pressed="true"] {
  color: var(--ink);
  font-weight: 650;
}
.row {
  grid-template-columns: var(--choice) minmax(0, 1fr);
}
.row.selected {
  background: var(--selected);
  box-shadow: inset 0 0 0 1px var(--select-line);
}
.choose {
  display: grid;
  place-items: center;
  min-height: 42px;
}
label.choose,
.choose input {
  cursor: pointer;
}
.open {
  grid-template-columns: var(--fields);
  min-width: 0;
  padding: 11px 0;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.open > span {
  padding-right: 5px;
}
.identity {
  gap: 11px;
}
.identity b {
  font-size: 16px;
  font-family: var(--font-display);
}
.detail-tabs {
  margin-bottom: 22px;
}
@media (hover: hover) {
  .row:not(.selected):hover,
  .skills button:hover {
    background: var(--wash);
  }
  .categories button:hover,
  .list-head button:hover,
  .open:hover .identity b,
  .gallery button:hover {
    color: var(--ink);
  }
}
@media (max-width: 760px) {
  .switch button {
    gap: 4px;
    font-size: 13px;
    padding-inline: 8px;
  }
  .archive .page-head {
    gap: 5px;
  }
  .archive .actions {
    gap: 5px;
  }
  .detail-tabs {
    width: 100%;
    display: grid;
    grid-template-columns: 0.72fr repeat(3, minmax(0, 1fr));
    gap: 0;
    margin-bottom: 14px;
  }
  .detail-tabs button {
    font-size: 14px;
    padding-inline: 0;
    min-width: 0;
    min-height: 40px;
  }
}
@container collection (max-width:1040px) {
  .categories button {
    font-size: 14px;
    padding-inline: 10px;
    gap: 4px;
  }
  .counter {
    display: none;
  }
}
@container collection (max-width:868px) {
  .catalogue-head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
  }
  .categories {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    grid-column: 1/-1;
    gap: 2px;
  }
  .categories button {
    font-size: 15px;
    padding: 6px 0;
    gap: 6px;
  }
  .search {
    max-width: none;
    margin: 0;
  }
  .counter {
    display: block;
  }
}
@container collection (max-width:776px) {
  .asset-list {
    --fields: minmax(170px, 2fr) repeat(5, minmax(0, 1fr));
    --choice: 42px;
  }
  .asset-list:not(.gear) .list-head > :nth-child(n + 8),
  .asset-list:not(.gear) .open > :nth-child(n + 7) {
    display: none;
  }
  .identity small span {
    display: none;
  }
}
@container collection (max-width: 590px) {
  .catalogue-head {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.45fr);
    gap: 6px;
  }
  .categories button {
    font-size: 14px;
    gap: 4px;
  }
  .filters {
    gap: 5px;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .filters label svg {
    right: 5px;
  }
  .filters select {
    width: 100%;
    padding-inline: 5px 19px;
  }
  .search input[type="search"] {
    padding-left: 26px;
    padding-right: 4px;
  }
  .search svg {
    left: 6px;
  }
  .counter {
    display: none;
  }
  .picked-icons > :nth-child(n + 3) {
    display: none;
  }
  .tray {
    gap: 6px;
    padding: 7px;
  }
  .tray .btn {
    padding-inline: 9px;
  }
  .photos {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .skill {
    padding: 12px 10px;
    gap: 8px;
    font-size: 13px;
  }
  .skills {
    grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
    gap: 3px;
  }
  .skills button {
    font-size: 12px;
  }
  .skills small {
    font-size: 10px;
  }
  .skill img {
    width: 36px;
    height: 36px;
  }
  .photos {
    gap: 14px 10px;
  }
  .photos button {
    font-size: 12px;
  }
  .asset-list {
    --portrait: 35px;
    --fields: minmax(125px, 2.2fr) repeat(3, minmax(0, 1fr));
    --choice: 34px;
  }
  .asset-list.gear {
    --fields: minmax(122px, 2fr) minmax(0, 1fr) minmax(0, 1.2fr);
  }
  .asset-list .list-head > :nth-child(n + 6),
  .asset-list .open > :nth-child(n + 5),
  .gear .list-head > :nth-child(5),
  .gear .open > :nth-child(4) {
    display: none;
  }
  .list-head,
  .row {
    padding-right: 4px;
  }
  .list-head button {
    gap: 1px;
  }
  .open,
  .list-head {
    font-size: 13px;
  }
  .identity {
    gap: 6px;
  }
  .identity b {
    font-size: 14px;
  }
}
@container collection (max-width: 410px) {
  .categories button svg {
    display: none;
  }
}
@container collection (max-width: 350px) {
  .counter,
  .picked-icons,
  .identity :deep(.portrait) {
    display: none;
  }
  .filters label svg {
    display: none;
  }
  .filters select {
    padding-inline: 4px;
    text-align: center;
  }
  .asset-list {
    --fields: minmax(88px, 1.8fr) repeat(3, minmax(0, 1fr));
  }
  .asset-list.gear {
    --fields: minmax(90px, 1.45fr) minmax(0, 1fr) minmax(0, 1.15fr);
  }
}
@media (max-width: 760px) {
  .collection {
    --pad: 7px;
  }
  .archive {
    gap: 8px;
  }
}
@media (max-width: 450px) {
  .switch button span {
    display: none;
  }
  .archive .actions .btn {
    font-size: 12px;
    padding-inline: 6px;
    min-height: 36px;
  }
}
</style>
