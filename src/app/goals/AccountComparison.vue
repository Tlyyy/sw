<script setup lang="ts">
import { computed, ref } from "vue";
import type { AccountId } from "../../domain/types";
import Account from "../ui/Account.vue";
import { useBook } from "../context";
import { latest } from "../ledger/engine";
import { progressOf, type Planning } from "./engine";
import { amount, duration } from "./figures";
import PlanMeter from "./PlanMeter.vue";

defineProps<{ page: Planning; selected: AccountId; beasts: boolean; targets: Planning["goals"] }>();
defineEmits<{ inspect: [id: AccountId] }>();
const { book, today } = useBook();
const observation = computed(() => latest(book.value, today.value));
const mode = ref<"progress" | "gems" | "budget">("progress");
</script>

<template>
  <section class="panel">
    <header class="plan-heading">
      <h2>五号对比</h2>
      <div class="tabs compare-tabs" role="group" aria-label="选择对比项目">
        <button
          :aria-pressed="mode === 'progress'"
          :class="{ active: mode === 'progress' }"
          @click="mode = 'progress'"
        >
          进度
        </button>
        <button :aria-pressed="mode === 'gems'" :class="{ active: mode === 'gems' }" @click="mode = 'gems'">
          缺口
        </button>
        <button
          v-if="observation"
          :aria-pressed="mode === 'budget'"
          :class="{ active: mode === 'budget' }"
          @click="mode = 'budget'"
        >
          预算
        </button>
      </div>
    </header>
    <div class="plan-scroll">
      <table
        class="plan-table interactive comparison"
        aria-label="五号对比"
        :data-show="!observation && mode === 'budget' ? 'progress' : mode"
      >
        <thead>
          <tr>
            <th>账号</th>
            <th class="progress">{{ beasts ? "神兽进度" : "宝石进度" }}</th>
            <th class="progress">{{ observation ? "缺蛋 / 碎片" : "需蛋 / 碎片" }}</th>
            <th class="gems">宝石缺口（颗）</th>
            <th class="gems">{{ observation ? "银子缺口（万）" : "宝石估价（万银币）" }}</th>
            <template v-if="observation">
              <th class="budget">周预算（万）</th>
              <th class="budget">全部达标</th>
            </template>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="a in page.accounts"
            :key="a.accountId"
            :class="{ chosen: a.accountId === selected }"
            @click="$emit('inspect', a.accountId)"
          >
            <td>
              <button :aria-label="'查看 ' + a.accountId + ' 计划'" :aria-pressed="a.accountId === selected">
                <Account :id="a.accountId" avatar :size="29" />
              </button>
            </td>
            <td class="progress"><PlanMeter :percent="progressOf(a, beasts ? 'beast' : 'gem').percent" /></td>
            <td class="progress">
              {{ observation ? (a.estimate.eggs ?? "—") : a.need.eggs }} /
              {{ observation && a.need.shards ? (a.estimate.shards ?? "—") : a.need.shards }}
            </td>
            <td class="gems">{{ amount(a.gap) }}</td>
            <td class="gems">
              {{
                !observation
                  ? amount(a.need.gems)
                  : a.estimate.gap === null
                    ? "待核对"
                    : amount(a.estimate.gap)
              }}
            </td>
            <template v-if="observation">
              <td class="budget">{{ a.weekly === null ? "—" : amount(a.weekly) }}</td>
              <td class="budget">{{ duration(a.estimate.weeks, a.done === a.stages && !a.gap) }}</td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="totals muted">
      <span v-for="goal in targets" :key="goal.id">
        <b>{{ goal.name }} {{ goal.percent }}%</b> · {{ goal.detail }}
      </span>
      <span v-if="observation">依据 {{ observation.effectiveDate }} 盘点及后续流水</span>
    </div>
  </section>
</template>

<style scoped>
.comparison :is(th, td):not(:first-child) {
  text-align: right;
  white-space: nowrap;
}
.compare-tabs {
  display: none;
}
.totals {
  display: flex;
  flex-wrap: wrap;
  column-gap: 25px;
  row-gap: 7px;
  margin-top: 13px;
  font-size: 13px;
}
.totals b {
  color: var(--ink);
}
@container goals (min-width: 1280px) {
  .comparison {
    table-layout: fixed;
  }
  .comparison :is(th, td):first-child {
    width: 15%;
  }
  .comparison .progress:nth-child(2) {
    width: 24%;
    text-align: left;
  }
  .comparison :deep(.meter) {
    width: 90%;
  }
  .totals {
    font-size: calc(1rem - 1px);
  }
}
@container goals (max-width: 810px) {
  .compare-tabs {
    display: flex;
  }
  .comparison:not([data-show="progress"]) .progress,
  .comparison:not([data-show="gems"]) .gems,
  .comparison:not([data-show="budget"]) .budget {
    display: none;
  }
}
@container goals (max-width: 450px) {
  .comparison th.gems:not(:first-child) {
    white-space: normal;
    text-wrap: balance;
  }
  .compare-tabs button {
    padding-inline: 9px;
  }
}
@container goals (max-width: 340px) {
  .comparison :deep(.portrait) {
    display: none;
  }
}
</style>
