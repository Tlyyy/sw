<script setup lang="ts">
import { computed } from "vue";
import { ChevronRight, CircleCheck, ListChecks } from "lucide-vue-next";
import { useBook } from "../context";
import { beastStages, nameplate } from "../assets/archive";
import type { BeastGoal } from "./beasts";
import type { AccountPlan } from "./engine";
import { amount } from "./figures";
import PlanMeter from "./PlanMeter.vue";

const props = defineProps<{ rows: AccountPlan["beasts"] }>();
const index = defineModel<number>({ required: true });
defineEmits<{ record: [task: BeastGoal] }>();
const { go } = useBook();
const beast = computed(() => props.rows[index.value]);
const completed = computed(() =>
  beastStages(beast.value.pet)
    .filter((step) => step.done)
    .map((step) => step.label),
);
</script>

<template>
  <div class="beast-grid">
    <section class="panel">
      <h2>神兽进度</h2>
      <div class="plan-scroll">
        <table class="plan-table interactive" aria-label="神兽毕业明细">
          <thead>
            <tr>
              <th>神兽</th>
              <th class="wide">定位</th>
              <th>进度</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(b, i) in rows" :key="b.pet.id" :class="{ chosen: i === index }" @click="index = i">
              <td>
                <button
                  :aria-pressed="i === index"
                  :aria-label="b.pet.name + ' ' + b.pet.role.primary + ' #' + b.pet.sourceRecordId"
                  @click="index = i"
                >
                  <strong>{{ b.pet.name }}</strong>
                  <small>{{ nameplate(b.pet) }}</small>
                </button>
                <span class="compact">{{ b.pet.role.primary }}</span>
              </td>
              <td class="wide">{{ b.pet.role.primary }}</td>
              <td>
                <span class="progress">
                  <PlanMeter :percent="b.percent" />
                  <small>{{ b.done }} / {{ b.stages }} 项</small>
                </span>
              </td>
              <td>
                <button
                  class="plan-link"
                  :aria-label="'查看 ' + b.pet.name + ' #' + b.pet.sourceRecordId + ' 档案'"
                  @click.stop="go('assets', b.pet.id)"
                >
                  档案<ChevronRight :size="14" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <section v-if="beast" class="panel pending">
      <header class="plan-heading">
        <h2>
          {{ beast.pet.name }} <small>#{{ beast.pet.sourceRecordId }}</small>
        </h2>
        <span class="muted"><ListChecks :size="17" />待办 {{ beast.pending.length }} 项</span>
      </header>
      <div v-if="beast.pending.length" class="plan-scroll">
        <table class="plan-table" aria-label="待办明细">
          <thead>
            <tr>
              <th>事项</th>
              <th>需求与估价</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="g in beast.pending" :key="g.task.id">
              <td>{{ g.task.actionLabel }}</td>
              <td>
                {{ g.detail }}
                <small v-if="g.spent">已支出 {{ amount(g.spent) }} 万</small>
              </td>
              <td>
                <button
                  class="plan-link"
                  :aria-label="'记录 ' + g.label + ' #' + beast.pet.sourceRecordId"
                  @click="$emit('record', g)"
                >
                  {{ g.task.actionKey === "talisman" ? "记进度" : "记完成" }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="done"><CircleCheck :size="22" />已完成全部养成</p>
      <p v-if="completed.length" class="complete">
        <CircleCheck :size="15" />已完成 {{ completed.join("、") }}
      </p>
    </section>
  </div>
</template>

<style scoped>
.beast-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  gap: inherit;
}
button small {
  margin-left: 8px;
}
.progress,
.muted,
.complete,
.done {
  display: flex;
  align-items: center;
  gap: 8px;
}
.complete,
.muted {
  font-size: 13px;
}
.complete {
  color: var(--muted);
  border-top: 1px solid var(--line);
  padding-top: 14px;
  margin-top: 14px;
}
.complete svg,
.done {
  color: var(--accent);
}
.done {
  justify-content: center;
  min-height: 110px;
}
.pending {
  display: flex;
  flex-direction: column;
}
.pending td:nth-child(2) {
  text-wrap: pretty;
}
.pending td small {
  display: block;
}
.progress {
  flex-wrap: wrap;
}
@media (min-width: 1081px) {
  .muted,
  .complete {
    font-size: calc(1rem - 1px);
  }
  .complete,
  .done {
    flex: auto;
  }
  .complete {
    margin: 0;
    padding-block: 8px;
  }
}
@container goals (max-width: 920px) {
  .beast-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .plan-table .wide {
    display: table-cell;
  }
  .plan-table .compact {
    display: none;
  }
}
@container goals (max-width: 560px) {
  .plan-table .wide {
    display: none;
  }
  .plan-table .compact {
    display: block;
  }
  .progress {
    align-items: flex-start;
    flex-direction: column;
    gap: 0;
  }
  button small {
    margin-left: 4px;
  }
}
@container goals (max-width: 375px) {
  .plan-table td:first-child button {
    gap: 3px;
  }
  .plan-table td:first-child button small {
    margin-left: 0;
  }
}
</style>
