<script setup lang="ts">
import { computed } from "vue";
import { publicAsset } from "../../utils/publicAsset";
import { facts, skillIcon, type Asset } from "./archive";

const props = defineProps<{ asset: Asset }>();
const groups = computed(() => facts(props.asset).filter((section) => section.group !== "技能"));
</script>

<template>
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
          <dd>{{ value || "—" }}</dd>
        </div>
      </dl>
    </section>
    <section v-if="'skills' in asset">
      <h3>技能与觉醒</h3>
      <ul>
        <li v-for="(skill, index) in asset.skills" :key="index">
          <img v-if="skillIcon(skill)" :src="publicAsset(skillIcon(skill)!)" alt="" width="28" height="28" />
          <span v-else class="no-icon" aria-hidden="true">{{ index + 1 }}</span>
          {{ skill }}
        </li>
      </ul>
      <p class="muted">{{ asset.role.primary }} · {{ asset.role.advice }}</p>
    </section>
  </div>
</template>

<style scoped>
.facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 22px;
}
.facts > section {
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
  background: var(--accent);
  border-radius: 2px;
}
.facts > section:first-child,
.facts > section:last-child {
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
.facts > section:not(:first-child):not(:last-child) dl {
  grid-template-columns: 1fr;
}
ul {
  margin: 12px 0;
  list-style: none;
  padding: 0;
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
li {
  display: flex;
  gap: 7px;
  font-size: 13px;
  align-items: center;
  border-radius: 9px;
  background: var(--bg);
  padding: 7px;
}
li img,
.no-icon {
  border-radius: 6px;
  width: 28px;
  height: 28px;
  flex: none;
}
.no-icon {
  display: grid;
  place-items: center;
  background: var(--bg);
  font-size: 11px;
  color: var(--muted);
}
@media (max-width: 570px) {
  .facts {
    grid-template-columns: 1fr;
  }
  ul {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .facts > section:not(:first-child):not(:last-child) dl {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
