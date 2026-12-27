<script setup lang="ts">
import { computed } from "vue";
import { Clock3, Egg, Gem } from "lucide-vue-next";
import Account from "../ui/Account.vue";
import { clock, fmt, shortDay } from "../ledger/display";
import type { balances } from "./balances";
const props = defineProps<{ rows: ReturnType<typeof balances>["rows"]; materials: boolean }>();
const selected = defineModel<number>("selected", { required: true });
const row = computed(() => props.rows[selected.value]);
defineEmits<{ show: [materials: boolean] }>();
const stats = [
  { key: "balance", title: "银子余额" },
  { key: "regular", title: "普通蛋" },
  { key: "dedicated", title: "专用蛋" },
  { key: "shards", title: "内丹碎片" },
] as const;
</script>
<template>
  <section class="resources" aria-label="单号库存">
    <div class="context">
      <div class="accounts" role="group" aria-label="选择库存账号">
        <button
          v-for="account in rows"
          :key="account.id"
          :aria-label="'查看 ' + account.id + ' 库存'"
          :aria-pressed="row.id === account.id"
          @click="selected = account.i"
        >
          <Account :id="account.id" avatar :size="22" />
        </button>
      </div>
      <time
        v-if="row.date && row.recordedAt"
        :datetime="row.recordedAt"
        :title="row.id + ' · ' + row.date + ' ' + clock(row.recordedAt)"
      >
        <Clock3 :size="14" aria-hidden="true" />
        {{ shortDay(row.date) }} {{ clock(row.recordedAt).slice(0, 5) }}
      </time>
      <span v-else-if="rows.some((item) => item.date)" class="empty">未盘点</span>
    </div>
    <div
      class="metrics"
      :aria-label="row.id + ' 盘点数据'"
      role="group"
      aria-live="polite"
      aria-atomic="true"
    >
      <button
        class="stat"
        v-for="stat in stats"
        :key="stat.key"
        :title="stat.key === 'balance' ? '查看各账号收支' : '查看各账号物品数量'"
        :aria-pressed="stat.key === 'balance' ? !materials : materials"
        @click="$emit('show', stat.key !== 'balance')"
      >
        <span>
          <svg
            v-if="stat.key === 'balance'"
            viewBox="0 0 28 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.65"
            stroke-linejoin="round"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path
              d="M2 8.1C5.8 7.5 8.4 11 14 11S22.2 7.5 26 8.1l-3.8 9.1c-1.1 2.6-3.5 3.4-8.2 3.4s-7.1-.8-8.2-3.4z"
            />
            <path d="M7.4 9.5C8.3 6.2 10.6 3 14 3s5.7 3.2 6.6 6.5" />
          </svg>
          <Egg v-else-if="stat.key === 'regular'" />
          <svg
            v-else-if="stat.key === 'dedicated'"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.65"
            stroke-linejoin="round"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path
              d="M4 12C4 7 8 2 12 2s8 5 8 10M12 17c-1.7-1.8-4.6-1.6-5.6-.5M12 17c1.7-1.8 4.6-1.6 5.6-.5"
            />
            <path
              d="M3 18c-2.1-2.7-.1-7 3.1-6.7C7 8 10 8 12 10.5 14 8 17 8 17.9 11.3 21.1 11 23.1 15.3 21 18c-1 2-4 4-9 4s-8-2-9-4Z"
            />
          </svg>
          <Gem v-else />
          <span>{{ stat.title }}<small v-if="stat.key === 'balance'"> (万)</small></span>
        </span>
        <b :class="{ long: fmt(row[stat.key]).length > 7 }">{{ fmt(row[stat.key]) }}</b>
      </button>
    </div>
  </section>
</template>
<style scoped>
.resources {
  grid-column: 1/-1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: clamp(9px, 1.3dvh, 17px);
  min-height: clamp(146px, 12.1vw, 184px);
  position: relative;
  overflow: hidden;
  background: #fcf9f6;
  border-radius: 17px;
  padding: 13px clamp(18px, 2.65vw, 42px);
  color: #112925;
}
.resources:before {
  content: "";
  position: absolute;
  inset: 0;
  background: url("../art/landscape.webp") right 57%/88% 177% no-repeat;
  mask-image: linear-gradient(to right, transparent 12%, black 24%);
}
.metrics,
.context,
.accounts,
.context time {
  display: flex;
  align-items: center;
  position: relative;
}
.context {
  gap: clamp(12px, 1.6vw, 28px);
}
.accounts {
  gap: 4px;
}
.accounts button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 4px clamp(8px, 0.8vw, 15px);
  border: 1px solid transparent;
  border-radius: 9px;
  color: var(--label);
  min-height: 32px;
  font-size: max(13px, 0.96rem);
}
.accounts button:hover {
  background: var(--hover);
}
.accounts button[aria-pressed="true"] {
  color: var(--accent);
  background: var(--soft);
  border-color: color-mix(in srgb, var(--accent) 38%, transparent);
}
.context time,
.empty {
  font-size: max(12px, 0.92rem);
  color: var(--label);
  gap: 6px;
  font-variant-numeric: tabular-nums;
}
.stat {
  padding: 0 clamp(14px, 1.85vw, 31px);
  display: grid;
  justify-items: center;
  gap: 8px;
  position: relative;
  line-height: 1.3;
  min-width: 0;
}
.stat:first-child {
  padding-left: 0;
  justify-items: start;
}
.stat + .stat::before {
  content: "";
  position: absolute;
  top: 12%;
  height: 80%;
  left: 0;
  width: 1px;
  background: #bed1cd;
}
.stat > span {
  display: flex;
  align-items: center;
  gap: 7px;
  font-weight: 500;
  font-size: clamp(14px, 1.14vw, 17px);
  white-space: nowrap;
}
small {
  font: inherit;
}
.stat svg {
  color: var(--accent);
  width: 1.55em;
  height: 1.55em;
  stroke-width: 1.65;
}
.stat:hover > span {
  color: var(--accent);
}
b {
  font: 700 clamp(29px, 2.8vw, 43px)/1.1 var(--number);
  font-variant-numeric: lining-nums tabular-nums;
  letter-spacing: -0.035em;
}
b.long {
  font-size: clamp(22px, 2.1vw, 32px);
}
@media (min-width: 1081px) {
  .resources {
    --scene-height: clamp(120px, 36dvh - 200px, min(12vw, 19dvh, 400px));
    min-height: var(--scene-height);
    padding-block: clamp(9px, 1.2dvh, 18px);
  }
  .resources:before {
    left: auto;
    width: min(100%, calc(var(--scene-height) * 7.65));
  }
}
@media (min-width: 1540px) {
  .resources {
    padding-inline: 2.8%;
  }
  .stat {
    min-width: 10%;
    padding-inline: 2.1%;
  }
  .stat:first-child {
    min-width: 11.5%;
    padding-left: 0;
  }
  .stat > span {
    font-size: calc(1rem + 3px);
  }
  b {
    font-size: 3.1rem;
  }
  b.long {
    font-size: 2.3rem;
  }
}
@media (max-width: 1080px) {
  .stat {
    padding-inline: 13px;
  }
  .stat > span {
    gap: 5px;
  }
}
@media (min-width: 761px) and (max-width: 920px) {
  .resources:before {
    background-size: 72% 162%;
    mask-image: linear-gradient(to right, transparent 40%, #0004 64%, black 79%);
  }
}
@media (max-width: 760px) {
  .resources {
    min-height: clamp(126px, 30vw, 163px);
    padding: 12px;
    border-radius: 14px;
  }
  .resources:before {
    background-image: url("../art/lake.webp");
    background-size: 131% 126%;
    mask-image: linear-gradient(to right, transparent 42%, #0004 68%, black 89%);
  }
  .stat {
    padding-inline: clamp(6px, 1.9vw, 14px);
    gap: 5px;
    align-content: start;
  }
  .stat > span {
    gap: 3px;
    font-size: clamp(11px, 2.65vw, 14px);
    min-height: 23px;
    align-items: center;
  }
  .stat svg {
    width: 1.36em;
    height: 1.36em;
  }
  b {
    font-size: clamp(19px, 4.7vw, 29px);
  }
  b.long {
    font-size: clamp(13px, 3.35vw, 22px);
  }
}
@media (max-width: 620px) {
  .accounts :deep(.portrait),
  .context time svg {
    display: none;
  }
  .accounts {
    flex: 1;
    gap: 2px;
  }
  .accounts button {
    flex: 1;
    padding-inline: 3px;
    font-size: 12px;
    border-radius: 7px;
  }
  .context {
    gap: 8px;
  }
  .context time,
  .empty {
    width: 5.4em;
    justify-content: center;
    font-size: 11px;
    line-height: 1.15;
    text-align: center;
  }
}
@media (max-width: 535px) {
  .resources {
    padding: 12px;
  }
  .resources:before {
    mask-image: linear-gradient(to right, transparent 48%, #0003 80%, black 98%);
  }
  .stat {
    padding-inline: 1.7vw;
  }
  .stat > span {
    font-size: clamp(11px, 2.8vw, 13px);
  }
  small {
    font-size: 0.92em;
  }
}
@media (max-width: 389px) {
  .stat {
    padding-inline: 4px;
  }
  .stat > span {
    font-size: 10.5px;
  }
  .stat:last-child svg {
    display: none;
  }
  b {
    font-size: 18px;
  }
  .resources {
    padding-inline: 8px;
  }
  .resources:before {
    background-size: 113% 123%;
  }
}
@media (prefers-color-scheme: dark) {
  .resources {
    background: #03252a;
    color: var(--ink);
    box-shadow: inset 0 0 0 1px var(--surface-line);
  }
  .resources:before {
    background-image: url("../art/night.webp");
    background-size: 80% 185%;
    background-position: right 52%;
    mask-image: linear-gradient(to right, transparent 20%, black 56%);
  }
  .stat + .stat::before {
    background: #3d6664;
  }
}
@media (prefers-color-scheme: dark) and (max-width: 920px) {
  .resources:before {
    background-size: 69% 153%;
    mask-image: linear-gradient(to right, transparent 44%, black 74%);
  }
}
@media (prefers-color-scheme: dark) and (max-width: 760px) {
  .resources:before {
    background-size: auto 136%;
    background-position: calc(100% + 38px) 50%;
    mask-image: linear-gradient(to right, transparent 40%, black 83%);
  }
  .stat {
    text-shadow: 0 1px 4px #062926;
  }
}
@media (prefers-color-scheme: dark) and (max-width: 535px) {
  .resources:before {
    background-size: 69% 110%;
    background-position: right bottom;
    mask-image: linear-gradient(to right, transparent 59%, #0004 73%, black 88%);
  }
}
</style>
