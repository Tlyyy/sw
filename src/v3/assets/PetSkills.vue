<script setup lang="ts">
import { computed } from "vue";
import type { PetView } from "../../domain/types";
import { publicAsset } from "../../utils/publicAsset";
import { skillIcon, imagesOf, originalOf } from "./archive";
import { petGrid } from "./sourceFrames";

const props = defineProps<{
  pet: PetView;
  onSelect?: (name: string, index: number) => void;
}>();
function selectable(name: string) {
  return !!props.onSelect && name !== "空" && !name.startsWith("觉醒");
}
const skills = computed(() => {
  const pet = props.pet;
  const original = originalOf(pet);
  const shot = imagesOf(pet)[0];
  const frame = shot && petGrid(shot.id);
  return pet.skills.map((name, index) => {
    if (frame && index < 12 && "skills" in original && original.skills[index] === name) {
      const { width, x, y, row, column, size } = frame;
      const scale = 100 / size;
      return {
        name,
        src: publicAsset(shot.sourcePath),
        style: {
          width: width * scale + "%",
          left: 50 - (x + (index % 4) * column) * scale + "%",
          top: 50 - (y + Math.floor(index / 4) * row) * scale + "%",
        },
      };
    }
    const icon = skillIcon(name);
    return { name, src: icon ? publicAsset(icon) : "" };
  });
});
</script>
<template>
  <span class="pet-skills" aria-label="宠物技能">
    <component
      :is="selectable(skill.name) ? 'button' : 'span'"
      v-for="(skill, i) in skills"
      :key="i"
      :type="selectable(skill.name) ? 'button' : undefined"
      class="skill"
      :title="skill.name"
      @click="selectable(skill.name) && onSelect?.(skill.name, i)"
    >
      <img v-if="skill.src" :src="skill.src" :alt="skill.name" :style="skill.style" />
      <small v-else-if="skill.name !== '空'">{{ skill.name }}</small>
    </component>
  </span>
</template>
<style scoped>
.pet-skills {
  display: grid;
  grid-template-columns: repeat(var(--skill-cols, 4), minmax(0, 1fr));
  align-self: center;
  gap: var(--skill-gap, 5px);
}
.pet-skills .skill {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  min-width: 0;
  overflow: hidden;
  border-radius: 3px;
  border: var(--skill-border, 2px) solid var(--track);
  background: var(--track);
  box-shadow: var(--inset);
}
.pet-skills img {
  position: absolute;
  max-width: none;
  width: 100%;
  height: auto;
}
.pet-skills small {
  font-size: var(--skill-font, 12px);
  color: white;
  text-align: center;
  line-height: 1.1;
  text-shadow: 0 1px 2px var(--blue);
}
button.skill:hover {
  border-color: var(--select-line);
}
</style>
