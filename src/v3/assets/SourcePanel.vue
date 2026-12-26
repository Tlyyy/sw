<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { catalog } from "../../data/catalog";
import type { EvidenceSource } from "../../domain/types";
import { publicAsset } from "../../utils/publicAsset";
import { identifier, imagesOf, originalOf, type Asset } from "./archive";
import { petGrid, sourceFrames } from "./sourceFrames";

const props = defineProps<{ asset: Asset; shotId?: string }>();
const emit = defineEmits<{
  open: [id: string];
  gear: [id: string];
  skill: [name: string];
  upgrade: [id: string];
}>();

const images = computed(() => imagesOf(props.asset));
const switched = ref<string>();
watch([() => props.asset.id, () => props.shotId], () => {
  switched.value = undefined;
});

// Older pairs name the panel after the pet. Later pairs have explicit roles.
function isPanel(row: EvidenceSource) {
  return row.kind !== "pet" || row.id === props.asset.id || row.id.endsWith(":panel");
}
const shot = computed(
  () =>
    images.value.find((row) => row.id === (switched.value || props.shotId)) ??
    images.value.find(isPanel) ??
    images.value[0],
);
defineExpose({ shot });

const frame = computed(() => sourceFrames[shot.value?.id]);
const paired = computed(() => {
  const current = shot.value;
  if (current?.kind !== "pet") return;
  return images.value.find(
    (row) => row.capturedAt === current.capturedAt && isPanel(row) !== isPanel(current),
  );
});

function rect(left: number, top: number, w: number, h: number) {
  const [width, height] = frame.value!;
  const px = (x: number) => (Math.max(0, Math.min(x, width)) / width) * 100;
  const py = (y: number) => (Math.max(0, Math.min(y, height)) / height) * 100;
  return {
    left: px(left) + "%",
    top: py(top) + "%",
    width: px(left + w) - px(left) + "%",
    height: py(top + h) - py(top) + "%",
  };
}

const pet = computed(() => {
  if (shot.value?.kind !== "pet") return;
  const grid = petGrid(shot.value.id);
  // The photo is historical. A newer edit must not change a photographed skill.
  const original = originalOf(props.asset);
  if (!grid || !("skills" in original)) return;
  const { x, y, column, row } = grid;
  const scaleX = column / 53.33;
  const scaleY = row / 50;
  const area = (dx: number, dy: number, w: number, h: number) =>
    rect(x + scaleX * dx, y + scaleY * dy, scaleX * w, scaleY * h);
  return {
    toggle: area(-140, -181, 96, 35),
    portrait: area(-290, -178, 118, 119),
    identity: area(-166, -144, 108, 78),
    stats: area(-269, -22, 225, 153),
    aptitudes: isPanel(shot.value) ? area(-26, -180, 211, 150) : undefined,
    skills: original.skills.slice(0, 12).map((name, index) => ({
      name,
      active: name !== "空" && !name.startsWith("觉醒"),
      style: area((index % 4) * 53.33 - 22, Math.floor(index / 4) * 50 - 22, 44, 44),
    })),
  };
});

// The screenshot's slot order is the same across accounts, even for accounts
// whose catalogue records place shoes before belts.
const slotOrder = ["武器", "衣服", "项链", "头盔", "腰带", "鞋子"];
const gear = computed(() => {
  const asset = props.asset;
  if (!frame.value || !("gem" in asset)) return;
  const [, , x, y] = frame.value;
  const rows = slotOrder.flatMap((slot, index) => {
    const item = catalog.equipment.find(
      (entry) => entry.accountId === asset.accountId && entry.slot === slot,
    );
    return item ? [{ slot, id: item.id, style: rect(x - 225, y - 3 + index * 61, 176, 58) }] : [];
  });
  const choices = asset.slot === "项链" || asset.slot === "鞋子" ? 1 : asset.slot === "武器" ? 2 : 3;
  return {
    rows,
    stats: rect(x - 10, y - 9, 181, 229),
    gems: rect(x + 202, y, 156, choices * 60 - 2),
    stone: rect(x + 289, y + 235, 55, 54),
    upgrade: rect(x + 268, y + 306, 99, 37),
  };
});
</script>

<template>
  <div v-if="shot" class="source-panel">
    <img
      :src="publicAsset(shot.sourcePath)"
      :alt="identifier(asset) + ' · ' + shot.capturedAt + (isPanel(shot) ? ' 原图' : ' 养成情况')"
      :width="frame?.[0]"
      :height="frame?.[1]"
      draggable="false"
    />
    <template v-if="pet">
      <button
        v-if="paired"
        type="button"
        :style="pet.toggle"
        :aria-label="isPanel(shot) ? '查看宠物详情' : '返回宠物面板'"
        @click="switched = paired.id"
      />
      <button type="button" :style="pet.portrait" aria-label="打开宠物档案" @click="emit('open', asset.id)" />
      <button type="button" :style="pet.identity" aria-label="宠物资料" @click="emit('open', asset.id)" />
      <button type="button" :style="pet.stats" aria-label="宠物属性" @click="emit('open', asset.id)" />
      <button
        v-if="pet.aptitudes"
        type="button"
        :style="pet.aptitudes"
        aria-label="宠物资质"
        @click="emit('open', asset.id)"
      />
      <div class="pet-skills" role="group" aria-label="原图技能">
        <template v-for="(skill, index) in pet.skills" :key="index">
          <button
            v-if="skill.active"
            class="skill"
            type="button"
            :style="skill.style"
            :aria-label="skill.name"
            @click="emit('skill', skill.name)"
          />
          <span v-else class="skill" :style="skill.style" role="img" :aria-label="skill.name" />
        </template>
      </div>
    </template>
    <template v-else-if="gear">
      <button
        v-for="item in gear.rows"
        :key="item.id"
        type="button"
        :style="item.style"
        :aria-current="item.id === asset.id || undefined"
        :aria-label="'切换至' + item.slot"
        @click="emit('gear', item.id)"
      />
      <button type="button" :style="gear.stats" aria-label="装备属性" @click="emit('open', asset.id)" />
      <button type="button" :style="gear.gems" aria-label="宝石属性" @click="emit('open', asset.id)" />
      <button type="button" :style="gear.stone" aria-label="当前宝石" @click="emit('open', asset.id)" />
      <button type="button" :style="gear.upgrade" aria-label="镶嵌" @click="emit('upgrade', asset.id)" />
    </template>
  </div>
</template>

<style scoped>
.source-panel {
  position: relative;
  width: fit-content;
  max-width: 100%;
  min-width: 0;
  padding: 0;
  line-height: 0;
}
.source-panel > img {
  display: block;
  width: 100%;
  height: auto;
  max-width: 100%;
}
.source-panel button,
.source-panel .skill {
  position: absolute;
  appearance: none;
  padding: 0;
  margin: 0;
  min-width: 0;
  min-height: 0;
  border: 0;
  background: transparent;
  box-shadow: none;
  outline: none;
}
.source-panel span.skill {
  pointer-events: none;
}
.source-panel button:focus-visible {
  box-shadow: inset 0 0 0 2px var(--select-line);
  background: color-mix(in srgb, var(--soft) 16%, transparent);
}
@media (hover: hover) {
  .source-panel button:hover {
    box-shadow: inset 0 0 0 2px var(--select-line);
    background: color-mix(in srgb, var(--soft) 16%, transparent);
  }
}
</style>
