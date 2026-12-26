<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ChevronRight, Images } from "lucide-vue-next";
import { formatGemLevel } from "../../domain/gems";
import type { AccountId, PetView } from "../../domain/types";
import PetSkills from "./PetSkills.vue";
import Account from "../Account.vue";
import GemIcon from "../goals/GemIcon.vue";
import Portrait from "./Portrait.vue";
import { gemProgress, identifier, imagesOf, nameplate, type Asset } from "./archive";

const props = defineProps<{ items: Asset[]; filter: string; metric?: keyof PetView }>();
const selected = defineModel<string[]>({ required: true });
const emit = defineEmits<{ open: [id: string]; history: [id: string]; skill: [name: string] }>();
const previewId = ref("");
const inventory = ref<HTMLElement>();
const active = computed(() => props.items.find((row) => row.id === previewId.value) ?? props.items[0]);

// Sorting across accounts must not regroup the ranking by owner.
const groups = computed(() => {
  const result = new Map<AccountId | "", Asset[]>();
  for (const item of props.items) {
    const key = props.metric ? "" : item.accountId;
    if (!result.has(key)) result.set(key, []);
    result.get(key)!.push(item);
  }
  return result;
});
watch(
  () => props.items.map((row) => row.id).join("|"),
  () => {
    previewId.value = "";
    inventory.value?.scrollTo(0, 0);
  },
);
function open(item: Asset) {
  previewId.value = item.id;
  emit("open", item.id);
}
function fraction(raw: string) {
  const [now, total] = raw.split("/").map(Number);
  return total ? Math.min(100, (now * 100) / total) + "%" : "0%";
}
</script>

<template>
  <div class="album">
    <div class="bag">
      <div ref="inventory" class="inventory">
        <section v-for="[owner, group] in groups" :key="owner">
          <header>
            <Account v-if="owner" :id="owner" />
            <b v-else>{{ filter }}从高到低</b>
            <span>{{ group.length }} {{ "gem" in group[0] ? "件装备" : "只宠物" }}</span>
          </header>
          <div class="slots" :class="{ set: group.length === 6 || group.length === 3 }">
            <div v-for="item in group" :key="item.id" class="tile" :class="{ current: item.id === active.id }">
              <button
                class="sprite"
                :aria-label="'预览 ' + identifier(item)"
                :aria-pressed="item.id === active.id"
                :title="identifier(item)"
                @click="item.id === active.id ? open(item) : (previewId = item.id)"
              >
                <Portrait :asset="item" />
                <span v-if="metric && !('gem' in item)" class="amount"
                  >{{ item.accountId }} · {{ item[metric] ?? "—" }}</span
                >
                <span v-else-if="'gem' in item" class="amount">{{ formatGemLevel(item.gem.level) }}</span>
                <span v-else-if="item.beastType" class="amount">{{ nameplate(item) }}</span>
                <span v-else class="amount">{{ item.sourceRecordId }}</span>
                <span v-if="selected.includes(item.id)" class="picked">已选</span>
              </button>
              <button class="entry" :aria-label="'查看 ' + identifier(item)" @click="open(item)">
                {{ item.name }}
                <small v-if="'gem' in item">{{ item.gem.name }}</small>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
    <aside v-if="active" aria-label="档案预览">
      <div class="preview" :class="{ equipment: 'gem' in active }">
        <header class="title">
          <Account :id="active.accountId" />
          <span>{{ nameplate(active) }}</span>
          <button @click="$emit('history', active.id)" :aria-label="'查看历史原图 ' + identifier(active)">
            <Images :size="16" /> 原图 {{ imagesOf(active).length }} <ChevronRight :size="14" />
          </button>
        </header>
        <div class="hero">
          <button class="portrait-link" @click="open(active)" aria-label="打开当前档案">
            <Portrait :asset="active" />
          </button>
          <div class="identity">
            <h2>{{ active.name }}</h2>
            <template v-if="'gem' in active">
              <p>{{ active.type }}</p>
              <p>
                耐久 <b>{{ active.durability ?? "—" }}</b>
              </p>
            </template>
            <template v-else>
              <p>
                {{ active.level ?? "—" }} 级 <span class="job">{{ active.role.primary }}</span>
              </p>
              <p>
                天资 <b>{{ active.talent ?? "—" }}</b>
              </p>
              <p class="lineage">{{ active.bloodline }}</p>
            </template>
          </div>
        </div>
        <template v-if="'gem' in active">
          <div class="attributes">
            <h3>装备属性</h3>
            <p v-for="attr in active.attributes" :key="attr">{{ attr }}</p>
            <p v-if="!active.attributes.length">—</p>
          </div>
          <div class="effects">
            <h3>特技与特效</h3>
            <p v-for="effect in active.effects" :key="effect">{{ effect }}</p>
            <p v-if="!active.effects.length">—</p>
          </div>
          <div class="gem">
            <div class="stone">
              <GemIcon :name="active.gem.name" />
              <div>
                <h3>{{ active.gem.name }} · {{ formatGemLevel(active.gem.level) }}</h3>
                <p>{{ active.gem.effect || "—" }}</p>
              </div>
            </div>
            <p class="gem-label">
              镶嵌进度 <b>{{ gemProgress(active.gem) }}</b>
            </p>
            <div v-if="active.gem.progress?.required" class="bar">
              <i :style="{ width: fraction(gemProgress(active.gem)) }" />
            </div>
            <p v-if="active.gem.progress?.gain" class="gain">下次提升　{{ active.gem.progress.gain }}</p>
          </div>
        </template>
        <template v-else>
          <dl class="aptitudes">
            <div v-for="[key, value] in active.aptitudes" :key="key">
              <dt>{{ key }}</dt>
              <dd class="bar">
                <i :style="{ width: fraction(value) }" /><span>{{ value }}</span>
              </dd>
            </div>
          </dl>
          <div class="stats">
            <dl v-for="(pairs, index) in [active.panel, active.points]" :key="index">
              <div v-for="[key, value] in pairs" :key="key">
                <dt>{{ key }}</dt>
                <dd>{{ value }}</dd>
              </div>
            </dl>
          </div>
          <PetSkills class="skills" :pet="active" @select="(name) => $emit('skill', name)" />
        </template>
        <div class="tools">
          <label class="btn" :class="{ chosen: selected.includes(active.id) }">
            <input
              v-model="selected"
              type="checkbox"
              :value="active.id"
              :aria-label="'对比 ' + identifier(active)"
            />
            {{ selected.includes(active.id) ? "已选对比" : "加入对比" }}
          </label>
          <button class="btn" @click="$emit('history', active.id)">成长历史</button>
          <button class="btn primary" @click="open(active)">档案详情</button>
        </div>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.album {
  display: grid;
  grid-template-columns: minmax(0, 0.91fr) minmax(0, 1.09fr);
  gap: 14px;
  padding: 0 var(--pad) var(--pad);
}
.bag,
aside {
  min-width: 0;
  position: relative;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--inset);
}
.bag {
  background: var(--bg);
}
.inventory {
  position: absolute;
  inset: 6px;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0 8px 7px;
  scrollbar-width: thin;
}
header,
.stone,
.hero,
.tools,
.gem-label,
dl > div {
  display: flex;
  align-items: center;
  gap: 8px;
}
.inventory header {
  gap: 12px;
  min-height: 42px;
  font-size: 13px;
  color: var(--ink);
}
.inventory header::after {
  content: "";
  height: 1px;
  background: linear-gradient(90deg, var(--border), transparent);
  box-shadow: 0 1px var(--wash);
  flex: 1;
}
.inventory header :deep(.code) {
  font-size: 16px;
}
.slots {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 10px;
}
.tile {
  min-width: 0;
  align-self: start;
}
.sprite {
  --portrait: 100%;
  display: block;
  position: relative;
  width: 100%;
  aspect-ratio: 1;
  padding: 3px;
  border-radius: 9px;
  background: var(--frost);
  box-shadow: var(--inset);
}
.sprite :deep(.portrait) {
  border-radius: 6px;
  box-shadow: 0 0 0 1px var(--track);
}
.sprite :deep(.portrait:not(.gear) img),
.portrait-link :deep(.portrait:not(.gear) img) {
  width: 424%;
  top: -21%;
  left: -3%;
}
.current {
  background: var(--selected);
  border-radius: var(--radius);
  box-shadow: 0 0 0 2px var(--select-line);
}
.current .sprite {
  background: transparent;
  box-shadow: none;
}
.current .sprite :deep(.portrait) {
  box-shadow: 0 0 0 1px var(--select-line);
}
.amount,
.picked {
  position: absolute;
  font-size: 12px;
  line-height: 1.5;
  font-weight: 600;
  color: white;
  padding-inline: 5px;
}
.amount {
  right: 3px;
  bottom: 3px;
  border-radius: 5px 0 6px 0;
  background: var(--blue);
}
.picked {
  top: 3px;
  left: 3px;
  border-radius: 6px 0 5px 0;
  background: var(--positive);
}
.entry {
  display: block;
  width: 100%;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-height: 29px;
  font-size: 14px;
  font-weight: 600;
  text-shadow: 0 1px var(--wash);
}
.entry small {
  display: block;
  font-size: 12px;
  font-weight: 500;
  margin-bottom: 3px;
}
.current .entry {
  color: var(--ink);
  text-shadow: 0 1px var(--soft);
}
@media (hover: hover) {
  .tile:not(.current) .sprite:hover {
    background: var(--selected);
    box-shadow: 0 0 0 1px var(--select-line);
  }
  .entry:hover {
    color: var(--ink);
    text-decoration: underline;
  }
}
aside {
  container: preview / inline-size;
  background: var(--pet);
}
.preview {
  display: grid;
  align-items: center;
  grid-template-columns: 1fr 1fr;
  gap: 17px 22px;
  padding: 0 20px 18px;
  min-height: 474px;
}
.title,
.tools {
  grid-column: 1/-1;
}
.title {
  color: var(--muted);
  font-size: 14px;
  min-height: 48px;
  border-bottom: 1px solid var(--line);
  box-shadow: 0 1px var(--wash);
}
.title button {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 38px;
  color: var(--blue);
  margin-left: auto;
}
.hero {
  gap: 14px;
}
.identity .job {
  color: var(--blue);
}
.portrait-link {
  --portrait: clamp(85px, 22cqi, 142px);
  border-radius: 50%;
  flex: none;
  box-shadow:
    0 0 0 2px var(--wash),
    0 0 0 3px var(--track),
    0 3px 14px color-mix(in srgb, var(--blue) 32%, transparent);
}
.equipment .portrait-link {
  --portrait: clamp(64px, 14cqi, 86px);
  border-radius: 8px;
}
.identity {
  min-width: 0;
}
.identity h2 {
  color: var(--ink);
  font-size: clamp(18px, 3.9cqi, 25px);
  margin-bottom: 7px;
  text-shadow: 0 1px var(--wash);
}
.identity p {
  color: var(--muted);
  font-size: 14px;
  line-height: 1.9;
}
b {
  color: var(--ink);
}
dl > div {
  justify-content: space-between;
  line-height: 1.45;
}
dl {
  display: grid;
  gap: 7px;
  font-size: 14px;
}
dt {
  color: var(--label);
}
dd {
  font-weight: 600;
}
.bar {
  flex: 1;
  position: relative;
  border-radius: 6px;
  overflow: hidden;
  background: var(--track);
  text-align: center;
  color: white;
  font-size: 13px;
  line-height: 21px;
  min-height: 14px;
  box-shadow: var(--inset);
}
.bar i {
  position: absolute;
  inset: 0 auto 0 0;
  background: var(--fill);
  box-shadow: inset 0 1px 4px color-mix(in srgb, var(--positive) 40%, transparent);
}
.bar span {
  position: relative;
  text-shadow: 0 1px 2px var(--blue);
}
.stats {
  display: grid;
  grid-template-columns: 1.25fr 1fr;
  gap: 16px;
}
.stats dl {
  gap: 10px;
}
.stats dd {
  color: var(--blue);
}
.skills {
  --skill-gap: 7px;
}
.tools {
  gap: 12px;
  justify-content: center;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}
.tools .btn {
  flex: 1;
  padding-inline: 5px;
}
.tools label {
  cursor: pointer;
}
.tools input {
  margin: 0;
}
.tools .chosen {
  background: var(--selected);
  border-color: var(--select-line);
  color: var(--ink);
}
.equipment {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}
.equipment .identity h2,
.equipment .identity p:first-of-type {
  color: var(--red);
  text-shadow: none;
}
.equipment .hero {
  /* Header of the original currently equipped item panel. */
  background: linear-gradient(#ee7d8e, #df94a3 33%, #bcc0e1 71%, var(--paper));
  box-shadow: inset 0 1px #f2f8bf;
  border-radius: 6px;
  padding: 10px;
  grid-column: 1/-1;
  justify-content: center;
  gap: 24px;
}
.equipment h3 {
  font-size: 16px;
}
.equipment p {
  font-size: 15px;
}
.attributes,
.effects {
  align-self: start;
  padding: 10px;
  background: var(--frost);
  border: 1px solid var(--line);
  border-radius: 7px;
}
.attributes p,
.effects p {
  margin-top: 4px;
  color: var(--blue);
}
.effects p {
  color: var(--red);
}
.gem {
  grid-column: 1/-1;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px 22px;
  align-items: center;
}
.stone {
  --gem-size: 56px;
  grid-row: 1/4;
  gap: 14px;
}
.gem-label {
  justify-content: space-between;
}
.gain {
  color: var(--muted);
}
@container preview (max-width:540px) {
  .preview {
    gap: 14px 12px;
    padding: 0 13px 14px;
  }
  .hero {
    gap: 9px;
  }
  .identity p,
  dl,
  .equipment p {
    font-size: 13px;
  }
  .stats {
    gap: 7px;
  }
  .stats dl {
    gap: 6px;
  }
  dl > div {
    gap: 4px;
  }
  .bar {
    font-size: 12px;
    line-height: 19px;
  }
  .skills {
    --skill-gap: 4px;
  }
  .stone {
    --gem-size: 42px;
    gap: 8px;
  }
}
@container preview (max-width:456px) {
  .portrait-link {
    --portrait: 74px;
  }
  .identity h2 {
    font-size: 17px;
  }
  .preview {
    padding: 0 9px 10px;
    gap: 12px 10px;
  }
  .stats {
    display: block;
  }
  .stats dl {
    gap: 4px;
  }
  .stats dl:nth-child(2) {
    display: none;
  }
  .hero {
    flex-wrap: wrap;
    justify-content: center;
  }
  .equipment .hero {
    flex-wrap: nowrap;
  }
}
@container collection (min-width:761px) and (max-width:1079px) {
  .slots {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .slots.set {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@container collection (max-width:760px) {
  .album {
    grid-template-columns: minmax(0, 1fr);
    gap: 9px;
  }
  .bag {
    grid-row: 2;
    height: clamp(296px, 43dvh, 440px);
  }
  .inventory {
    inset: 4px;
    padding: 0 5px 6px;
  }
  .inventory header {
    min-height: 32px;
  }
  .portrait-link {
    --portrait: clamp(74px, 22cqi, 98px);
  }
  .slots {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 6px 8px;
  }
  .preview {
    min-height: auto;
    grid-template-columns: 1fr 1fr;
    gap: 9px 12px;
    padding: 0 12px 11px;
  }
  .title {
    min-height: 34px;
    font-size: 13px;
  }
  .title button {
    min-height: 34px;
  }
  .hero {
    gap: 10px;
    justify-content: flex-start;
    flex-wrap: nowrap;
  }

  .aptitudes,
  .stats dl:nth-child(2),
  .lineage {
    display: none;
  }
  .stats {
    display: block;
  }
  .stats dl {
    gap: 1px;
  }
  .stats dl > div {
    font-size: 13px;
  }
  .skills {
    grid-column: 1/-1;
    --skill-cols: 6;
    --skill-gap: 5px;
    max-width: 345px;
    width: 100%;
    justify-self: center;
  }

  .tools {
    gap: 6px;
    padding-top: 8px;
  }
  .tools .btn {
    font-size: 13px;
    gap: 4px;
  }
  .tools input {
    width: 15px;
    height: 15px;
  }
  .entry {
    font-size: 13px;
    min-height: 25px;
  }
  .equipment .hero {
    gap: 14px;
  }
  .identity .job {
    color: var(--blue);
  }
  .attributes,
  .effects {
    padding: 6px;
  }
  .attributes p,
  .effects p {
    font-size: 12px;
    margin: 0;
  }
  .equipment h3 {
    font-size: 14px;
  }
  .stone {
    --gem-size: 34px;
  }
  .stone p,
  .gem p {
    font-size: 12px;
  }
}
@container collection (max-width:500px) {
  .slots {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .slots.set {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@container collection (max-width:460px) {
  .preview {
    grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
    padding: 0 9px 10px;
    gap: 7px 10px;
  }
  .equipment {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .gem {
    gap: 4px 10px;
  }
}
@container collection (max-width:350px) {
  .preview {
    gap: 6px;
    padding-inline: 6px;
  }
  .portrait-link {
    --portrait: 62px;
  }
  .identity h2 {
    font-size: 16px;
  }
  .identity p,
  .stats dl > div {
    font-size: 12px;
  }
  .tools .btn {
    font-size: 12px;
    gap: 2px;
    padding-inline: 2px;
    white-space: nowrap;
  }
  .tools input {
    width: 13px;
    height: 13px;
  }
  .identity .job {
    display: block;
  }
  .skills {
    --skill-font: 10px;
  }
  .slots {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
  }
  .entry {
    font-size: 12px;
  }
}
</style>
