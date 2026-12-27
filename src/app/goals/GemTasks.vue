<script setup lang="ts">
import { computed } from "vue";
import { ChevronRight } from "lucide-vue-next";
import { formatGemLevel } from "../../domain/gems";
import { useBook } from "../context";
import type { GemGoal } from "./gems";
import { amount } from "./figures";
import PlanMeter from "./PlanMeter.vue";

const props = defineProps<{ rows: GemGoal[] }>();
const index = defineModel<number>({ required: true });
defineEmits<{ upgrade: [row: GemGoal]; edit: []; trend: [] }>();
const { go } = useBook();
const gem = computed(() => props.rows[index.value]);
</script>

<template>
  <section class="panel">
    <header class="plan-heading">
      <h2>宝石镶嵌</h2>
      <div class="gem-actions">
        <button class="plan-link" @click="$emit('trend')">宝石趋势<ChevronRight :size="14" /></button>
        <button class="btn small" @click="$emit('edit')">批量改宝石</button>
      </div>
    </header>
    <div class="plan-scroll">
      <table class="plan-table interactive" aria-label="宝石镶嵌明细">
        <thead>
          <tr>
            <th>部位</th>
            <th class="wide">装备</th>
            <th>宝石</th>
            <th class="wide">段位</th>
            <th class="wide num">已镶嵌</th>
            <th class="num">还需</th>
            <th class="wide num">估价（万银币）</th>
            <th class="wide num">完成率</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(g, i) in rows" :key="g.item.id" :class="{ chosen: i === index }" @click="index = i">
            <td>
              <button
                :aria-pressed="i === index"
                :aria-label="g.item.slot + ' ' + g.item.name"
                @click="index = i"
              >
                <strong>{{ g.item.slot }}</strong>
              </button>
            </td>
            <td class="wide">{{ g.item.name }}</td>
            <td>
              {{ g.item.gem.name }}<small class="compact">{{ formatGemLevel(g.item.gem.level) }}</small>
            </td>
            <td class="wide">{{ formatGemLevel(g.item.gem.level) }}</td>
            <td class="wide num">{{ amount(g.current) }}</td>
            <td class="num">{{ amount(g.gap) }}</td>
            <td class="wide num">{{ amount(g.cost) }}</td>
            <td class="wide num"><PlanMeter :percent="g.percent" /></td>
            <td>
              <button
                class="plan-link"
                :aria-label="'记录' + g.item.slot + '镶嵌'"
                :disabled="!g.step"
                @click.stop="$emit('upgrade', g)"
              >
                {{ g.gap ? "记镶嵌" : g.step ? "继续镶嵌" : "收录上限" }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="gem" class="plan-row detail">
      <b>{{ gem.item.slot }} · {{ gem.item.name }}</b>
      <span>{{ gem.item.gem.name }} {{ amount(gem.price) }} 银币 / 颗</span>
      <span v-if="gem.item.gem.progress">
        本段 {{ gem.item.gem.progress.current ?? "—" }} / {{ gem.item.gem.progress.required ?? "—" }}
      </span>
      <span v-if="gem.gap && gem.step">
        升至 {{ formatGemLevel(gem.step) }} 还差 {{ amount(gem.stepGap) }} 颗
      </span>
      <span class="compact">
        已镶嵌 {{ amount(gem.current) }} 颗 · 完成 {{ gem.percent }}% · 估价 {{ amount(gem.cost) }} 万银币
      </span>
      <button class="plan-link" @click="go('assets', gem.item.id)">
        查看档案<ChevronRight :size="15" />
      </button>
    </div>
  </section>
</template>

<style scoped>
.gem-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
}
.detail {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}
@media (min-width: 1081px) {
  .detail {
    margin-top: 0.65rem;
    padding-top: 0.65rem;
  }
}
</style>
