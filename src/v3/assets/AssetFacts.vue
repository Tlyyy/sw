<script setup lang="ts">
import { computed } from "vue";
import { publicAsset } from "../../utils/publicAsset";
import Evidence from "./Evidence.vue";
import { facts, skillIcon, type Asset } from "./archive";

const props = defineProps<{ asset: Asset; showEvidence?: boolean }>();
const groups = computed(() => facts(props.asset).filter((section) => section.group !== "技能"));
</script>

<template>
  <div class="sheet-content" :class="{ illustrated: showEvidence }">
    <div v-if="showEvidence" class="source">
      <Evidence :asset="asset" />
      <p v-if="'gem' in asset && asset.evidenceIds && asset.evidenceIds.length > 1">
        后续截图只更新宝石进度，初始装备属性保留在成长历史中。
      </p>
      <p v-else-if="'skills' in asset">{{ asset.meta }}</p>
    </div>
    <div class="facts">
      <section v-for="section in groups" :key="section.group">
        <h3>{{ section.group }}</h3>
        <dl>
          <div
            v-for="[label, value] in section.rows"
            :key="label"
            :class="{ wide: label.length > 5 || value.length > 12 }"
          >
            <dt>{{ label }}</dt>
            <dd :class="{ progress: label === '进度' }">{{ value || "—" }}</dd>
          </div>
        </dl>
      </section>
    </div>
    <section v-if="'skills' in asset" class="skills">
      <h3>技能与觉醒</h3>
      <ul>
        <li v-for="(skill, index) in asset.skills" :key="index">
          <img v-if="skillIcon(skill)" :src="publicAsset(skillIcon(skill)!)" alt="" width="30" height="30" />
          <span v-else class="no-icon" aria-hidden="true">{{ index + 1 }}</span>
          {{ skill }}
        </li>
      </ul>
      <p>{{ asset.role.primary }} · {{ asset.role.advice }}</p>
    </section>
  </div>
</template>

<style scoped>
.sheet-content {
  display: grid;
  align-items: start;
  gap: 18px 28px;
}
.source p {
  color: var(--muted);
  margin-top: 3px;
}
.progress {
  color: var(--blue);
}
.facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 22px;
}
section {
  min-width: 0;
}
h3 {
  display: flex;
  align-items: center;
  gap: 8px;
}
h3::before {
  content: "";
  width: 3px;
  height: 16px;
  background: var(--label);
  border-radius: 2px;
}
.facts > section:first-child,
.facts > section:nth-child(2):last-child {
  grid-column: 1 / -1;
}
dl {
  margin: 10px 0 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
}
dl div {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px;
  border-bottom: 1px solid var(--line);
  padding-bottom: 7px;
}
dt {
  color: var(--muted);
  font-size: 13px;
}
dd {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
dd,
li {
  overflow-wrap: anywhere;
}
.wide {
  grid-column: 1 / -1;
}
.facts:has(section:nth-child(3)) > section:not(:first-child) dl {
  grid-template-columns: 1fr;
}
.skills {
  container: skills / inline-size;
}
ul {
  margin: 13px 0;
  list-style: none;
  padding: 0;
  display: grid;
  gap: 10px 12px;
  grid-template-columns: repeat(auto-fit, minmax(142px, 1fr));
}
li {
  display: flex;
  gap: 8px;
  font-size: 13px;
  align-items: center;
}
li img,
.no-icon {
  border-radius: 3px;
  width: 30px;
  height: 30px;
  flex: none;
}
.no-icon {
  display: grid;
  place-items: center;
  background: var(--wash);
  font-size: 12px;
  color: var(--muted);
}
p {
  font-size: 13px;
  color: var(--blue);
}
@media (min-width: 761px) {
  .illustrated {
    grid-template-columns: minmax(0, 45%) minmax(0, 1fr);
    grid-template-rows: auto 1fr;
  }
  .illustrated .facts {
    grid-row: 1 / span 2;
    grid-column: 2;
  }
  .illustrated .skills {
    grid-row: 2;
  }
}
@media (max-width: 760px) {
  .sheet-content {
    grid-template-columns: minmax(0, 1fr);
  }
  .source {
    max-width: 440px;
    width: 100%;
    justify-self: center;
  }
  .source p {
    font-size: 12px;
  }
  .facts {
    display: contents;
  }
  .facts > section:not(:first-child) {
    order: 1;
  }
  .facts:has(section:nth-child(3)) > section:not(:first-child) dl {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container skills (max-width: 322px) {
  ul {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  li {
    font-size: 12px;
    gap: 5px;
  }
  li img,
  .no-icon {
    width: 25px;
    height: 25px;
  }
}
</style>
