<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ChevronRight, Images } from "lucide-vue-next";
import { formatGemLevel } from "../../domain/gems";
import type { AccountId, PetView } from "../../domain/types";
import SourceWindow from "./SourceWindow.vue";
import { useBook } from "../context";
import Account from "../Account.vue";
import Portrait from "./Portrait.vue";
import { gemProgress, identifier, imagesOf, nameplate, type Asset } from "./archive";

const { go } = useBook();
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
function previewGear(id: string) {
  if (props.items.some((item) => item.id === id)) previewId.value = id;
  else emit("open", id);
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
            <div
              v-for="item in group"
              :key="item.id"
              class="tile"
              :class="{ current: item.id === active.id }"
            >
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
      <div class="preview">
        <header class="title">
          <Account :id="active.accountId" />
          <span>{{ nameplate(active) }}</span>
          <button @click="$emit('history', active.id)" :aria-label="'查看历史原图 ' + identifier(active)">
            <Images :size="16" /> 原图 {{ imagesOf(active).length }} <ChevronRight :size="14" />
          </button>
        </header>
        <SourceWindow
          :asset="active"
          @open="emit('open', $event)"
          @skill="emit('skill', $event)"
          @gear="previewGear"
          @upgrade="go('goals', 'upgrade|' + $event)"
        />
        <div class="now">
          <button @click="open(active)" aria-label="打开当前档案">
            <b>{{ active.name }}</b>
          </button>
          <template v-if="'gem' in active">
            <span>当前{{ active.gem.name }} {{ formatGemLevel(active.gem.level) }}</span>
            <span>进度 {{ gemProgress(active.gem) }}</span>
          </template>
          <template v-else>
            <span>当前等级 {{ active.level ?? "—" }}</span>
            <span>天资 {{ active.talent ?? "—" }}</span>
            <span>{{ active.bloodline }}</span>
          </template>
        </div>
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
  grid-template-columns: minmax(0, 0.88fr) minmax(0, 1.12fr);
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
.tools {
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
.sprite :deep(.portrait:not(.gear) img) {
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
  grid-template-columns: minmax(0, 1fr);
  padding: 0 10px 12px;
  align-items: center;
  gap: 9px;
}
.now {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 4px 14px;
  flex-wrap: wrap;
  font-size: 14px;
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

  .slots {
    gap: 6px;
  }
  .entry {
    font-size: 13px;
    min-height: 25px;
  }
}
@container preview (max-width:475px) {
  .preview {
    padding: 0 5px 9px;
    gap: 6px;
  }
  .tools {
    gap: 5px;
    padding-top: 9px;
  }
  .tools .btn {
    padding-inline: 1px;
    gap: 3px;
    font-size: 13px;
  }
  .tools input {
    width: 14px;
    height: 14px;
  }
  .now {
    font-size: 13px;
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
@container collection (max-width:350px) {
  .tools .btn,
  .entry {
    font-size: 12px;
  }
  .slots {
    gap: 4px;
  }
}
</style>
