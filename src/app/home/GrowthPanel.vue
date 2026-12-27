<script setup lang="ts">
import { computed, ref } from "vue";
import { ChevronRight } from "lucide-vue-next";
import { progressOf, type Planning } from "../goals/engine";
import { useBook } from "../context";
import Account from "../ui/Account.vue";
import type { AccountId } from "../../domain/types";
const props = defineProps<{ planning: Planning }>();
const { go } = useBook();
const goals = { beast: "神兽", gem: "宝石" };
const kind = ref<keyof typeof goals>("beast");
const total = computed(() => (kind.value === "beast" ? props.planning.goals[0] : props.planning.saved));
const rows = computed(() =>
  props.planning.accounts.map((a) => ({
    id: a.accountId,
    ...progressOf(a, kind.value),
  })),
);
function open(id?: AccountId) {
  go("goals", id ? (kind.value === "gem" ? "gem|" : "") + id : kind.value);
}
</script>
<template>
  <section class="panel growth">
    <header>
      <h2>养成进度</h2>
      <button class="text-action" @click="open()">查看计划<ChevronRight :size="15" /></button>
    </header>
    <div class="switch" role="group" aria-label="进度类型">
      <button v-for="(name, key) in goals" :key :aria-pressed="kind === key" @click="kind = key">
        {{ name }}
      </button>
      <span v-if="kind === 'gem'">目标 {{ planning.target }} 段</span>
    </div>
    <button
      v-for="row in rows"
      :key="row.id"
      class="goal"
      @click="open(row.id)"
      :aria-label="row.id + ' ' + goals[kind] + '进度 ' + row.percent + '%，查看计划'"
    >
      <Account :id="row.id" avatar :size="34" />
      <span class="track"><i :style="{ width: row.percent + '%' }" /></span>
      <span class="fraction">{{ row.done }} / {{ row.total }}</span
      ><strong>{{ row.percent }}%</strong>
    </button>
    <footer>
      <b>{{ total.name }}</b>
      <span>{{ total.detail }}</span>
      <strong>{{ total.percent }}%</strong>
    </footer>
  </section>
</template>
<style scoped>
.growth {
  display: grid;
  grid-template-rows: auto auto repeat(5, minmax(49px, 1fr));
  align-items: stretch;
  padding: 11px 20px 10px;
  container-type: inline-size;
}
header,
.switch {
  display: flex;
  align-items: center;
}
header {
  justify-content: space-between;
  min-height: 37px;
}
.switch {
  border-bottom: 1px solid var(--border);
  gap: 4px;
}
.switch button {
  padding: 8px 25px;
  position: relative;
  font-size: calc(1rem + 1px);
  color: var(--label);
}
.switch button[aria-pressed="true"] {
  color: var(--accent);
  font-weight: 650;
}
.switch button[aria-pressed="true"]:after {
  content: "";
  position: absolute;
  bottom: -1px;
  inset-inline: 0;
  height: 3px;
  border-radius: 4px;
  background: currentColor;
}
.switch span {
  font-size: 12px;
  color: var(--muted);
  margin-left: auto;
}
.goal {
  display: grid;
  grid-template-columns: calc(6rem + 6px) minmax(36px, 1fr) auto calc(3rem + 2px);
  align-items: center;
  gap: 4%;
  text-align: left;
  min-width: 0;
  min-height: 50px;
  font-size: calc(1rem + 3px);
}
.goal + .goal {
  border-top: 1px solid var(--line);
}
.goal:hover {
  color: var(--accent);
}
.track {
  height: calc(0.5rem + 2px);
  background: var(--track);
  border-radius: 8px;
  overflow: hidden;
}
.track i {
  height: 100%;
  display: block;
  border-radius: inherit;
  background: var(--accent);
  transition: width 0.28s ease;
}
.fraction {
  font-size: calc(1rem + 1px);
  color: var(--label);
  white-space: nowrap;
}
strong {
  text-align: right;
  color: var(--accent);
}
footer {
  display: none;
}
@media (min-width: 1081px) {
  .growth {
    padding-block: var(--panel-top) 6px;
    grid-template-rows:
      calc(var(--header-height) + var(--header-gap)) var(--column-height)
      repeat(5, minmax(var(--row-height), 1fr))
      calc(var(--total-height) + var(--note-height));
  }
  header {
    min-height: 0;
    margin-bottom: var(--header-gap);
  }
  .switch button {
    height: 100%;
    padding-block: 0;
  }
  .goal {
    min-height: 0;
  }
  footer {
    display: flex;
    align-items: center;
    align-self: start;
    min-height: var(--total-height);
    border-radius: 6px;
    padding: 4px 12px;
    background: var(--total);
    gap: 12px;
  }
  footer span {
    color: var(--label);
    margin-left: auto;
  }
}
@media (min-width: 1081px) and (max-height: 1060px) {
  .goal :deep(.portrait) {
    max-width: 30px;
  }
}
@container (max-width:390px) {
  .goal {
    grid-template-columns: 77px minmax(30px, 1fr) auto 38px;
    gap: 3%;
    font-size: 14px;
  }
  .fraction {
    font-size: 13px;
  }
  .track {
    height: 8px;
  }
}
@container (max-width:295px) {
  .goal {
    gap: 8px;
    grid-template-columns: 74px minmax(0, 1fr) auto 34px;
  }
  .fraction {
    font-size: 11px;
  }
  .switch button {
    padding-inline: 16px;
  }
}
@media (max-width: 1060px) {
  .growth {
    padding-inline: 14px;
  }
}
@media (max-width: 760px) {
  .growth {
    padding-block: 9px 6px;
    grid-template-rows: auto auto repeat(5, 46px);
  }
  .goal {
    min-height: 46px;
  }
  .goal :deep(.portrait) {
    max-width: 30px;
  }
  .switch button {
    padding-block: 8px;
    font-size: 14px;
  }
}
</style>
