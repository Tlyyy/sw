<script setup lang="ts">
import { computed } from "vue";
import { facts, type Asset } from "./archive";

const props = defineProps<{ asset: Asset; onSkill?: (name: string) => void }>();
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
    <section v-if="'skills' in asset" class="skills">
      <h3>技能与觉醒</h3>
      <ul>
        <li v-for="(skill, index) in asset.skills" :key="index">
          <button v-if="onSkill && skill !== '空' && !skill.startsWith('觉醒')" @click="onSkill(skill)">
            {{ skill }}
          </button>
          <span v-else>{{ skill }}</span>
        </li>
      </ul>
      <p>{{ asset.role.primary }} · {{ asset.role.advice }}</p>
    </section>
  </div>
</template>

<style scoped>
.facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 18px 24px;
  font-size: 14px;
}
h3 {
  font-size: 14px;
  margin-bottom: 6px;
}
.facts section {
  min-width: 0;
}
.facts section:first-child,
.skills,
.wide,
.facts section:nth-child(2):last-child {
  grid-column: 1/-1;
}
dl,
ul {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 14px;
}
dl div {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px;
  border-bottom: 1px solid var(--line);
  padding: 6px 0;
  font-variant-numeric: tabular-nums;
}
dt,
p {
  color: var(--muted);
  font-size: 13px;
}
dd {
  margin: 0;
  font-weight: 500;
}
ul {
  list-style: none;
  margin: 0 0 8px;
  padding: 0;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
li {
  padding: 5px 0;
}
button {
  color: var(--accent);
  text-align: left;
}
button:hover {
  text-decoration: underline;
}
@media (max-width: 690px) {
  .facts {
    grid-template-columns: minmax(0, 1fr);
  }
  ul {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
