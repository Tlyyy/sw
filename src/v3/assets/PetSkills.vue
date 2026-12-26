<script setup lang="ts">
import { computed } from "vue";
import type { PetView } from "../../domain/types";
import { publicAsset } from "../../utils/publicAsset";
import { skillIcon, imagesOf, originalOf } from "./archive";

const props = defineProps<{
  pet: PetView;
  onSelect?: (name: string, index: number) => void;
}>();
function selectable(name: string) {
  return !!props.onSelect && name !== "空" && !name.startsWith("觉醒");
}
// Original panel width and centre of the first skill slot. Restrict each
// crop to that screenshot and its unedited skill, including talisman marks.
const skillFrames: Record<string, [number, number, number]> = {
  "FC:pet:01": [491, 294, 196],
  "FC:pet:03": [490, 296, 193],
  "FC:pet:05": [487, 293, 193],
  "FC:pet:07": [491, 295, 197],
  "FC:pet:09": [488, 296, 197],
  "FC:pet:11": [503, 301, 198],
  "FC:pet:19": [490, 295, 195],
  "FC:pet:23": [494, 298, 195],
  "LG1:pet:01": [493, 297, 196],
  "LG1:pet:03": [489, 297, 191],
  "LG1:pet:05": [491, 299, 196],
  "LG1:pet:07": [495, 294, 198],
  "LG1:pet:13": [492, 298, 194],
  "LG1:pet:15": [498, 303, 196],
  "LG1:pet:17": [486, 295, 197],
  "LG2:pet:01": [490, 295, 197],
  "LG2:pet:03": [492, 297, 191],
  "LG2:pet:09": [486, 295, 198],
  "LG2:pet:11": [491, 298, 198],
  "LG2:pet:13": [492, 299, 196],
  "LG2:pet:15": [488, 299, 198],
  "LG2:pet:17": [533, 320, 214],
  "LG2:pet:19": [489, 299, 204],
  "PT:pet:01": [492, 296, 201],
  "PT:pet:03": [485, 293, 195],
  "PT:pet:05": [475, 292, 197],
  "PT:pet:07": [490, 298, 196],
  "PT:pet:09": [496, 297, 192],
  "PT:pet:11": [492, 297, 194],
  "PT:pet:13": [492, 298, 194],
  "PT:pet:21": [534, 317, 210],
  "MYT:pet:01": [486, 295, 199],
  "MYT:pet:03": [491, 297, 205],
  "MYT:pet:05": [488, 302, 197],
  "MYT:pet:07": [491, 298, 196],
  "MYT:pet:09": [493, 297, 194],
  "MYT:pet:13": [486, 294, 196],
  "MYT:pet:17": [488, 295, 190],
  "FC:pet:13": [490, 293, 199],
  "FC:pet:17:2026-07-13:panel": [526, 317, 207],
  "FC:pet:21": [490, 299, 201],
  "LG1:pet:09:2026-07-13:panel": [520, 314, 205],
  "LG1:pet:11": [495, 300, 199],
  "LG1:pet:19": [490, 299, 201],
  "LG2:pet:05:2026-07-13:panel": [514, 314, 204],
  "LG2:pet:07": [493, 300, 196],
  "LG2:pet:21": [490, 295, 195],
  "PT:pet:15": [492, 295, 196],
  "PT:pet:17": [484, 295, 193],
  "PT:pet:19": [487, 297, 199],
  "MYT:pet:11:2026-07-13:panel": [522, 318, 208],
  "MYT:pet:15": [482, 294, 198],
  "MYT:pet:19": [497, 301, 203],
};
const skills = computed(() => {
  const pet = props.pet;
  const original = originalOf(pet);
  const shot = imagesOf(pet)[0];
  const frame = shot && skillFrames[shot.id];
  return pet.skills.map((name, index) => {
    if (frame && index < 12 && "skills" in original && original.skills[index] === name) {
      const [width, x, y] = frame;
      const large = width > 510;
      const scale = 100 / (large ? 44 : 41);
      return {
        name,
        src: publicAsset(shot.sourcePath),
        style: {
          width: width * scale + "%",
          left: 50 - (x + (index % 4) * (width >= 530 ? 58.67 : large ? 57 : 53.33)) * scale + "%",
          top: 50 - (y + Math.floor(index / 4) * (width >= 530 ? 55 : large ? 53 : 50)) * scale + "%",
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
