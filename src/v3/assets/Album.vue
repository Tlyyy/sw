<script setup lang="ts">
import { ChevronRight, Images } from "lucide-vue-next";
import { formatGemLevel } from "../../domain/gems";
import { publicAsset } from "../../utils/publicAsset";
import Account from "../Account.vue";
import Portrait from "./Portrait.vue";
import { gemProgress, identifier, imagesOf, nameplate, skillIcon, type Asset } from "./archive";

defineProps<{ items: Asset[]; filter: string }>();
const selected = defineModel<string[]>({ required: true });
defineEmits<{ open: [id: string]; history: [id: string] }>();

function icons(skills: string[]) {
  return skills
    .flatMap((name) => {
      const path = skillIcon(name);
      return path ? [{ name, path }] : [];
    })
    .slice(0, 5);
}
</script>

<template>
  <div class="album">
    <article v-for="item in items" :key="item.id" :class="{ picked: selected.includes(item.id) }">
      <button class="entry" :aria-label="'查看 ' + identifier(item)" @click="$emit('open', item.id)">
        <span class="profile">
          <Portrait :asset="item" />
          <span class="identity">
            <span class="heading">
              <b>{{ item.name }}</b>
              <small v-if="'level' in item && item.level">{{ item.level }} 级</small>
            </span>
            <span class="caption">
              <Account :id="item.accountId" />
              <span class="kind" :class="{ rare: 'beastType' in item && item.beastType }">
                {{ "gem" in item ? item.slot : item.role.primary }}
              </span>
              <span v-if="!('gem' in item)">{{ nameplate(item) }}</span>
            </span>
          </span>
          <ChevronRight :size="17" class="arrow" />
        </span>
        <template v-if="'gem' in item">
          <span class="gem">
            <span
              >{{ item.gem.name }} <b>{{ formatGemLevel(item.gem.level) }}</b></span
            >
            <span>{{ gemProgress(item.gem) }}</span>
          </span>
          <progress
            v-if="item.gem.progress?.required"
            :value="item.gem.progress.current || 0"
            :max="item.gem.progress.required"
          />
          <span class="effects">{{ item.type }} · {{ item.effects.join("、") || "无特效记录" }}</span>
        </template>
        <template v-else>
          <span class="stats">
            <span><small>天资</small>{{ item.talent ?? "—" }}</span>
            <span><small>攻击</small>{{ item.attack }}</span>
            <span><small>灵力</small>{{ item.spirit }}</span>
            <span v-if="filter === '防御'"><small>防御</small>{{ item.defense }}</span>
            <span v-else-if="filter === '气血'"><small>气血</small>{{ item.hp }}</span>
            <span v-else><small>速度</small>{{ item.speed }}</span>
            <span><small>技能数</small>{{ item.skillCount }}</span>
          </span>
        </template>
      </button>
      <div class="tools">
        <span v-if="'skills' in item" class="icons">
          <img
            v-for="(icon, i) in icons(item.skills)"
            :key="i"
            :src="publicAsset(icon.path)"
            :alt="icon.name"
            :title="icon.name"
            width="25"
            height="25"
            loading="lazy"
          />
        </span>
        <span v-else class="effect">{{ item.gem.effect }}</span>
        <button @click="$emit('history', item.id)" :aria-label="'查看历史原图 ' + identifier(item)">
          <Images :size="15" aria-hidden="true" />{{ imagesOf(item).length }} 张
        </button>
        <label>
          <input
            v-model="selected"
            type="checkbox"
            :value="item.id"
            :aria-label="'对比 ' + identifier(item)"
          />对比
        </label>
      </div>
    </article>
  </div>
</template>

<style scoped>
.album {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr));
  gap: 16px;
}
article {
  --portrait: 68px;
  min-width: 0;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 16px;
  box-shadow: 0 3px 10px #123f3210;
  transition:
    box-shadow 0.2s,
    border-color 0.2s;
  padding-inline: 18px;
  display: flex;
  flex-direction: column;
}
article.picked {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px #11685625;
}
@media (hover: hover) {
  article:hover {
    border-color: #8cb8a6;
    box-shadow: 0 5px 18px #124b3d17;
  }
  .tools button:hover,
  .tools label:hover,
  .entry:hover .arrow {
    color: var(--accent);
  }
}
.entry {
  flex: 1;
  display: grid;
  gap: 14px;
  width: 100%;
  text-align: left;
  padding: 17px 0 13px;
}
.profile,
.heading,
.caption,
.tools,
.tools > *,
.icons,
.gem {
  display: flex;
  align-items: center;
}
.profile {
  gap: 13px;
}
.profile :deep(.portrait) {
  box-shadow:
    0 0 0 2px var(--paper),
    0 0 0 3px #d2dfd7;
}
.identity {
  min-width: 0;
  display: grid;
  gap: 6px;
}
.heading,
.caption {
  flex-wrap: wrap;
  gap: 6px 10px;
}
.heading b {
  font-size: 19px;
  letter-spacing: 0.02em;
  line-height: 1.45;
}
.caption,
small,
.effects,
.effect {
  color: var(--muted);
  font-size: 12px;
  font-weight: 400;
}
.caption .kind {
  color: var(--accent);
  background: var(--soft);
  padding: 2px 7px;
  border-radius: 5px;
  font-weight: 600;
}
.caption .rare {
  color: var(--gold);
  background: #faf0d8;
}
.arrow {
  color: var(--muted);
  margin-left: auto;
}
.stats {
  display: flex;
  justify-content: space-between;
  font-size: 16px;
  font-weight: 650;
}
.stats > span {
  display: grid;
  gap: 1px;
}
.stats > span:first-child {
  color: var(--gold);
}
.tools {
  gap: 12px;
  border-top: 1px solid var(--line);
  min-height: 55px;
}
.tools > * {
  gap: 5px;
}
.tools button,
.tools label {
  min-height: 44px;
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
}
.tools button {
  color: var(--muted);
  margin-left: auto;
}
.tools input {
  margin: 0;
}
.tools img {
  border-radius: 6px;
  display: block;
}
.icons {
  overflow: hidden;
}
.gem {
  justify-content: space-between;
  font-size: 14px;
}
.gem b {
  color: var(--gold);
  margin-left: 4px;
}
progress {
  width: 100%;
  appearance: none;
  height: 6px;
  border: 0;
  border-radius: 4px;
  overflow: hidden;
  margin-top: -9px;
  background: var(--soft);
}
progress::-webkit-progress-bar {
  background: var(--soft);
}
progress::-webkit-progress-value {
  background: var(--accent);
}
.effects {
  margin-top: -9px;
  font-size: 13px;
}
.effect {
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
}
@media (max-width: 760px) {
  .album {
    gap: 12px;
  }
  article {
    --portrait: 60px;
    padding-inline: 15px;
  }
  .entry {
    gap: 12px;
    padding: 14px 0 10px;
  }
  .tools {
    min-height: 48px;
  }
}
@media (max-width: 350px) {
  article {
    --portrait: 50px;
    padding-inline: 12px;
  }
  .caption,
  .profile,
  .tools {
    gap: 6px;
  }
  .heading b {
    font-size: 17px;
  }
  .icons img:nth-child(n + 4) {
    display: none;
  }
}
</style>
