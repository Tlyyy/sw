<script setup lang="ts">
import { computed } from "vue";
import { ChevronRight } from "lucide-vue-next";
import { catalog } from "../../data/catalog";
import { formatGemLevel } from "../../domain/gems";
import { nameplate } from "../assets/archive";
import { useBook } from "../context";
import { plan } from "../goals/engine";

const selected = defineModel<number>("selected", { required: true });
const petIndex = defineModel<number>("petIndex", { required: true });
const { book, today, go } = useBook();
const planning = computed(() => plan(book.value, today.value));
const profiles = computed(() =>
  planning.value.accounts.map((a) => ({
    ...a,
    count: catalog.pets.filter((p) => p.accountId === a.accountId).length,
  })),
);
const active = computed(() => profiles.value[selected.value]);
const beast = computed(() => active.value.beasts[petIndex.value]);

const archiveStats = [
  { key: "宠物", value: catalog.pets.length },
  { key: "神兽", value: catalog.pets.filter((p) => p.beastType).length },
  { key: "装备", value: catalog.equipment.length },
  { key: "技能", value: catalog.skills.length },
];

function pick(i: number) {
  selected.value = i;
  petIndex.value = 0;
}
</script>
<template>
  <div class="archive" role="region" aria-label="账号档案">
    <div class="supplies">
      <button v-for="a in archiveStats" :key="a.key" @click="go('assets', a.key)">
        {{ a.key }} <b>{{ a.value }}</b></button
      ><button class="link" @click="go('goals', 'market')">价格记录</button>
    </div>
    <div class="selector">
      <button
        v-for="(a, i) in profiles"
        :key="a.accountId"
        :aria-label="'切换到 ' + a.accountId"
        :aria-pressed="selected === i"
        @click="pick(i)"
      >
        {{ a.accountId }}</button><span
        >{{ active.count }} 只宠物 · 进度 {{ active.done }} / {{ active.stages }}</span
      >
    </div>
    <div class="details">
      <section>
        <h3>神兽</h3>
        <div class="selector">
          <button
            v-for="(b, i) in active.beasts"
            :key="b.pet.id"
            :aria-pressed="petIndex === i"
            @click="petIndex = i"
          >
            {{ nameplate(b.pet) }}
          </button>
        </div>
        <button class="feature link" @click="go('assets', beast.pet.id)">
          {{ beast.pet.name }}<ChevronRight :size="14" />
        </button>
        <p>
          等级 {{ beast.pet.level }}　天资 {{ beast.pet.talent }}　进度 {{ beast.done }} /
          {{ beast.stages }}
        </p>
        <button class="btn small" @click="go('goals', beast.pet.id)">查看养成</button>
      </section>
      <section>
        <h3>装备</h3>
        <div class="equipment">
          <button
            v-for="{ item } in active.items"
            :key="item.id"
            @click="go('assets', item.id)"
            :aria-label="item.slot + ' ' + item.name + ' 装备档案'"
          >
            <span>{{ item.slot }}</span><b>{{ item.name }}</b
            ><span>{{ item.gem.name }} {{ formatGemLevel(item.gem.level) }}</span>
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
<style scoped>
.link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 28px;
  color: var(--accent);
}
.link:hover {
  text-decoration: underline;
}
.supplies,
.selector {
  display: flex;
  align-items: center;
}
.selector span {
  color: var(--muted);
}
.supplies,
.selector {
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
}
.archive {
  padding: 0 18px 15px;
}
.supplies {
  border-block: 1px solid var(--line);
  padding: 10px 0;
  gap: 22px;
}
.supplies b {
  margin-left: 5px;
}
.supplies .link {
  margin-left: auto;
}
.selector {
  margin: 12px 0;
}
.selector button {
  padding: 5px 13px;
  border-radius: 4px;
  background: var(--wash);
}
.selector button[aria-pressed="true"] {
  background: var(--soft);
  color: var(--accent);
  font-weight: 600;
}
.details {
  border-top: 1px solid var(--line);
  display: grid;
  grid-template-columns: 2fr 3fr;
  gap: 20px;
  padding: 14px 0 0;
}
.details p {
  margin: 8px 0 12px;
}
.equipment {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 20px;
  margin-top: 10px;
}
.equipment button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 9px 2px;
  font-size: 13px;
  border-bottom: 1px solid var(--line);
  text-align: left;
}
.equipment button:hover {
  color: var(--accent);
}
.equipment span:last-child {
  color: var(--muted);
}

@media (max-width: 970px) {
  .details {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 760px) {
  .archive {
    padding: 0 11px 12px;
  }
  .selector,
  .supplies {
    gap: 6px;
  }
  .selector button {
    padding: 6px 11px;
  }
  .equipment {
    grid-template-columns: 1fr;
  }
}
</style>
