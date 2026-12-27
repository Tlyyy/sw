<script setup lang="ts">
import { computed } from "vue";
import { CalendarClock, Wallet } from "lucide-vue-next";
import { formatGemLevel } from "../../domain/gems";
import { useBook } from "../context";
import { shiftDay } from "../ledger/engine";
import { progressOf, type AccountPlan } from "./engine";
import { amount, duration } from "./figures";
import type { Goal } from "./transactions";
import PlanMeter from "./PlanMeter.vue";

const props = defineProps<{ row: AccountPlan; beasts: boolean; target: string }>();
defineEmits<{ record: [task: Goal] }>();
const { book, today, inventory } = useBook();
const weeks = computed(() => (props.beasts ? props.row.estimate.beastWeeks : props.row.estimate.weeks));
const date = computed(() =>
  weeks.value && weeks.value < 5200 ? shiftDay(today.value, 7 * weeks.value) : "",
);
const progress = computed(() => progressOf(props.row, props.beasts ? "beast" : "gem"));
const beastSummary = computed(() => {
  const { need, estimate } = props.row;
  const { eggs, shards, beastCost, beastGap } = estimate;
  const parts: string[] = [];
  if (eggs === null) {
    if (need.beasts) parts.push(`需 ${amount(need.beasts)} 万银子`);
    if (need.eggs) parts.push(`需 ${need.eggs} 个蛋`);
  } else {
    if (eggs) parts.push(`补购 ${eggs} 个蛋`);
    if (beastCost === null) parts.push("蛋价待定");
    else if (beastCost) parts.push(`合计约 ${amount(beastCost)} 万银子`);
    if (beastGap) parts.push(`还差 ${amount(beastGap)} 万`);
  }
  if (shards) parts.push(`缺 ${shards} 片内丹`);
  if (shards === null && need.shards) parts.push(`需 ${need.shards} 片内丹`);
  return parts.join(" · ");
});
</script>

<template>
  <div class="plan-row estimate" :class="{ standalone: !row.balance }">
    <b
      >{{ row.accountId }} ·
      {{
        beasts
          ? "神兽毕业"
          : formatGemLevel(target) + (target === book.settings.gemPlan.targetLevel ? "目标" : "试算")
      }}</b
    >
    <PlanMeter :percent="progress.percent" />
    <span v-if="beasts && beastSummary">{{ beastSummary }}</span>
    <span v-else-if="!beasts">还需 {{ amount(row.gap) }} 颗，约 {{ amount(row.need.gems) }} 万银币</span>
    <span v-if="row.balance" class="forecast">
      <CalendarClock :size="16" />
      预计达标 {{ duration(weeks, progress.percent === 100) }} {{ progress.percent === 100 ? "" : date }}
    </span>
    <button v-else class="plan-link" @click="inventory(today, row.accountId)">
      <Wallet :size="17" />录入库存
    </button>
  </div>
  <div v-if="row.balance" class="plan-row inventory">
    <b><Wallet :size="17" />账号库存</b>
    <span>
      可用 {{ amount(row.balance.silverWan) }} 万银子 · 专用蛋 {{ row.balance.dedicatedEggs }} · 普通蛋
      {{ row.balance.regularEggs }} · 内丹碎片 {{ row.balance.innerShardCount ?? "待补" }}
    </span>
    <span v-if="row.estimate.unknown" class="negative">余额为负，请核对流水或重新盘点。</span>
    <button class="plan-link" @click="inventory(today, row.accountId)">
      {{ row.estimate.unknown ? "录入库存" : "更新库存" }}
    </button>
  </div>
  <div v-if="row.next" class="plan-row next">
    <b>近期可推进</b><span>{{ row.next.label }} · {{ row.next.detail }}</span>
    <button class="plan-link" @click="$emit('record', row.next.goal)">记录进度</button>
  </div>
</template>

<style scoped>
.estimate {
  margin: 15px 0 8px;
  padding: 14px 16px;
  border-radius: 10px;
  background: var(--soft);
}
.estimate > b {
  font-size: 16px;
}
.standalone {
  grid-column: 1 / -1;
}
.standalone button {
  gap: 6px;
  min-height: 1.6em;
}
.forecast,
.inventory b {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.forecast {
  margin-left: auto;
  color: var(--accent);
}
.inventory,
.next {
  padding-inline: 3px;
}
.next {
  margin-top: 4px;
}
.inventory svg {
  color: var(--accent);
}
@container goals (min-width: 1024px) {
  .estimate {
    margin: 0;
    padding-block: 0.8rem;
  }
  .estimate > b {
    font-size: 1.1rem;
  }
  .inventory {
    padding-right: 0.5rem;
  }
  .next {
    grid-column: 1 / -1;
    margin: 0;
  }
}
@container goals (max-width: 680px) {
  .estimate {
    padding: 12px;
    margin-top: 12px;
  }
  .forecast {
    margin-left: 0;
  }
  .inventory span,
  .next span {
    order: 2;
    width: 100%;
  }
  .next {
    border-top: 1px solid var(--line);
    margin-top: 10px;
    padding-top: 6px;
  }
}
</style>
