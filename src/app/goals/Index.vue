<script setup lang="ts">
import { computed, ref } from "vue";
import { ChartNoAxesCombined, SlidersHorizontal } from "lucide-vue-next";
import { accountIds, type AccountId } from "../../domain/types";
import { formatGemLevel } from "../../domain/gems";
import { useBook } from "../context";
import Account from "../ui/Account.vue";
import GemBatch from "../assets/GemBatch.vue";
import { usePlanning } from "./usePlanning";
import AccountComparison from "./AccountComparison.vue";
import BeastTasks from "./BeastTasks.vue";
import GemTasks from "./GemTasks.vue";
import GemTrend from "./GemTrend.vue";
import PlanSummary from "./PlanSummary.vue";
import TaskHistory from "./TaskHistory.vue";
import Budget from "./Budget.vue";
import Market from "./Market.vue";
import Settlement from "./Settlement.vue";

const { book } = useBook();
const {
  selected,
  tab,
  pane,
  action,
  petIndex,
  slotIndex,
  showingBeasts,
  page,
  current,
  targets,
  inspect,
  upgrade,
} = usePlanning();
const workspace = ref<HTMLElement>();
const source = computed(() =>
  book.value.forecast === "manual" ? "手动预算" : "近 " + book.value.forecast + " 天所得",
);

function jumpTo(id: AccountId) {
  inspect(id);
  workspace.value?.scrollIntoView({ block: "start" });
}
function budgetSaved(level: string) {
  pane.value = "";
  if (!showingBeasts.value || level !== page.value.target) tab.value = level;
}
</script>

<template>
  <div class="page goals">
    <header class="page-head">
      <div class="intro">
        <h1>养成计划</h1>
        <span class="muted">
          神兽优先 · 宝石目标 {{ formatGemLevel(book.settings.gemPlan.targetLevel) }} · {{ source }}
        </span>
      </div>
      <div class="actions">
        <button class="btn" @click="pane = 'market'"><ChartNoAxesCombined :size="17" />宝石行情</button>
        <button class="btn primary" @click="pane = 'budget'">
          <SlidersHorizontal :size="17" />目标与预算
        </button>
      </div>
    </header>
    <section class="panel workspace" ref="workspace" aria-label="账号养成明细">
      <div class="filters">
        <div class="accounts" role="group" aria-label="查看账号">
          <button v-for="id in accountIds" :key="id" :aria-pressed="selected === id" @click="inspect(id)">
            <Account :id="id" avatar :size="30" />
          </button>
        </div>
        <div class="tabs" role="group" aria-label="选择养成目标">
          <button
            v-for="goal in targets"
            :key="goal.id"
            :class="{ active: tab === goal.id }"
            :aria-pressed="tab === goal.id"
            @click="tab = goal.id"
          >
            {{ goal.name }}
          </button>
        </div>
      </div>
      <PlanSummary :row="current" :beasts="showingBeasts" :target="page.target" @record="action = $event" />
    </section>
    <BeastTasks v-if="showingBeasts" v-model="petIndex" :rows="current.beasts" @record="action = $event" />
    <GemTasks
      v-else
      v-model="slotIndex"
      :rows="current.items"
      @upgrade="upgrade"
      @edit="pane = 'gems'"
      @trend="pane = 'trend'"
    />
    <AccountComparison
      :page="page"
      :selected="selected"
      :beasts="showingBeasts"
      :targets="targets"
      @inspect="jumpTo"
    />
    <TaskHistory :account="selected" />
    <GemTrend v-if="pane === 'trend'" :account="selected" @close="pane = ''" />
    <GemBatch v-if="pane === 'gems'" :account="selected" @saved="inspect" @close="pane = ''" />
    <Settlement v-if="action" :goal="action" @close="action = undefined" />
    <Market v-if="pane === 'market'" :market="page.market" @close="pane = ''" />
    <Budget v-if="pane === 'budget'" :page="page" @close="pane = ''" @saved="budgetSaved" />
  </div>
</template>

<style scoped>
.goals {
  container: goals / inline-size;
}
.workspace {
  scroll-margin-top: 80px;
}
.filters,
.accounts,
.intro {
  display: flex;
  align-items: center;
  gap: 15px;
  flex-wrap: wrap;
}
.filters {
  justify-content: space-between;
}
.accounts {
  gap: 4px;
}
.accounts button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid transparent;
  padding: 5px 12px;
  border-radius: 10px;
  transition:
    background 160ms,
    border-color 160ms;
}
.accounts button:hover {
  background: var(--wash);
}
.accounts button[aria-pressed="true"] {
  background: var(--soft);
  border-color: var(--select-line);
}
.accounts button[aria-pressed="true"] :deep(.code) {
  color: var(--accent);
}

@media (min-width: 1081px) {
  .goals {
    /* Let the two table sections share spare height, keeping controls at their natural size. */
    grid-template-rows: max-content max-content auto auto;
    grid-auto-rows: max-content;
  }
  .accounts :deep(.portrait) {
    min-width: 2rem;
  }
}
@media (min-width: 1081px) and (max-height: 950px) {
  .goals {
    gap: 12px;
  }
}
@container goals (min-width: 1024px) {
  .workspace {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.8rem 1.3rem;
  }
  .filters {
    grid-column: 1 / -1;
  }
}
@container goals (max-width: 950px) {
  .intro {
    align-items: flex-start;
    gap: 4px;
    flex-direction: column;
  }
  .intro span {
    font-size: 13px;
  }
  .accounts button {
    padding-inline: 8px;
  }
  .filters {
    gap: 10px;
  }
}
@container goals (max-width: 780px) {
  .tabs,
  .accounts {
    width: 100%;
  }
  .tabs button,
  .accounts button {
    flex: 1;
    padding-inline: 6px;
  }
}
@container goals (max-width: 590px) {
  .accounts {
    flex-wrap: nowrap;
  }
  .accounts button {
    padding-inline: 0;
  }
  .accounts :deep(.code) {
    flex-direction: column;
    gap: 3px;
    font-size: 13px;
  }
  .actions {
    width: 100%;
  }
  .actions button {
    flex: 1;
  }
  .tabs {
    flex-wrap: wrap;
  }
}
</style>

<style src="./planning.css"></style>
