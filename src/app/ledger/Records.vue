<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { BookOpenText, ClipboardList, ListFilter, Search } from "lucide-vue-next";
import type { AccountId } from "../../domain/types";
import { useBook } from "../context";
import { kinds, statuses } from "./display";
import { filters, type Filter, type Movement, type Observation } from "./queries";
import MovementList from "./MovementList.vue";
import StockList from "./StockList.vue";

const props = defineProps<{
  account?: AccountId;
  records: { view: "movements"; rows: Movement[] } | { view: "history"; rows: Observation[] };
}>();
defineEmits<{ inspect: [day: string] }>();
const filter = defineModel<Filter>({ required: true });
const { today, inventory, record } = useBook();
const limit = ref(30);
const hasFilters = computed(() => Object.values(filter.value).some(Boolean));
const count = computed(() => props.records.rows.length);
const history = computed(() => props.records.view === "history");
watch([filter, () => props.account, history], () => (limit.value = 30), { deep: true });
</script>

<template>
  <section class="panel records">
    <div class="filters">
      <template v-if="!history">
        <label class="search">
          <Search :size="16" />
          <input
            v-model="filter.text"
            type="search"
            aria-label="搜索流水"
            placeholder="搜索备注、账号或任务"
          />
        </label>
        <select v-model="filter.type" aria-label="流水类型">
          <option value="">全部类型</option>
          <option v-for="(name, key) in kinds" :key="key" :value="key">{{ name }}</option>
        </select>
        <select v-model="filter.status" aria-label="核算状态">
          <option value="">全部状态</option>
          <option v-for="(name, key) in statuses" :key="key" :value="key">{{ name }}</option>
        </select>
      </template>
      <div class="range">
        <input v-model="filter.from" type="date" :max="filter.to || today" aria-label="起始日期" />
        <span class="muted">至</span>
        <input v-model="filter.to" type="date" :min="filter.from" :max="today" aria-label="结束日期" />
      </div>
    </div>
    <div v-if="count || hasFilters" class="result-head" role="status">
      <span v-if="filter.to && filter.from > filter.to" class="negative">结束日期不能早于起始日期</span>
      <span v-else class="muted">
        <template v-if="filter.settledFrom">{{ filter.settledFrom }} 至 </template>
        <template v-if="filter.settledOn">{{ filter.settledOn }} 盘点核算{{ count ? " · " : "" }}</template>
        <template v-if="count">{{
          history ? "已盘点 " + count + " 天" : "共 " + count + " 笔流水"
        }}</template>
      </span>
      <button v-if="hasFilters" class="btn small" @click="filter = filters()">清除筛选</button>
    </div>
    <div v-if="!count" class="empty-results muted">
      <component :is="hasFilters ? ListFilter : history ? ClipboardList : BookOpenText" :size="32" />
      <h2 aria-live="polite">{{ hasFilters ? "无匹配记录" : history ? "暂无库存记录" : "暂无流水记录" }}</h2>
      <template v-if="!hasFilters">
        <button v-if="history" class="btn" @click="inventory(today, account)">首次盘点</button>
        <button v-else class="btn" @click="record(account)">添加流水</button>
      </template>
    </div>
    <MovementList
      v-else-if="records.view === 'movements'"
      :rows="records.rows.slice(0, limit)"
      @inspect="$emit('inspect', $event)"
    />
    <StockList v-else :rows="records.rows.slice(0, limit)" @inspect="$emit('inspect', $event)" />
    <button v-if="limit < count" class="btn more" @click="limit += 30">加载更多</button>
  </section>
</template>

<style scoped>
.filters,
.range,
.result-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.filters {
  flex-wrap: wrap;
}
.search {
  position: relative;
  flex: 1;
  min-width: 180px;
}
.search svg {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--muted);
}
.records .search input {
  width: 100%;
  padding-left: 34px;
}
.range {
  gap: 8px;
}
.range input {
  min-width: 0;
  width: 150px;
}
.result-head {
  min-height: 36px;
  font-size: 13px;
  justify-content: space-between;
  margin-block: 10px;
}
.empty-results {
  display: grid;
  justify-items: center;
  gap: 10px;
  text-align: center;
  padding: 48px 0;
  border-top: 1px solid var(--line);
}
.filters + .empty-results {
  margin-top: 1rem;
}
.empty-results svg {
  color: var(--accent);
}
.empty-results .btn {
  margin-top: 10px;
}
.more {
  display: flex;
  margin: 16px auto 0;
}
@media (min-width: 1081px) {
  .records {
    display: flex;
    flex-direction: column;
    flex: 1 0 auto;
  }
  .empty-results {
    flex: 1 0 auto;
    align-content: center;
    gap: 1rem;
  }
  .empty-results svg {
    width: 2.75rem;
    height: 2.75rem;
  }
  .range input {
    width: 11rem;
  }
  .result-head {
    font-size: 0.9375rem;
  }
}
@container ledger (max-width: 745px) {
  .search {
    flex-basis: 100%;
  }
  .filters {
    gap: 8px;
  }
  .filters select {
    min-width: 0;
    flex: 1;
  }
  .range {
    width: 100%;
    gap: 5px;
  }
  .records .range input {
    width: 0;
    flex: 1;
    padding-inline: 4px;
  }
}
</style>
