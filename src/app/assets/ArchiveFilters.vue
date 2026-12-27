<script setup lang="ts">
import { BookOpen, Images, PawPrint, RotateCcw, Search, Sparkles, Swords } from "lucide-vue-next";
import { accountIds, type AccountId } from "../../domain/types";
import { categories, type Category } from "./useArchive";

defineProps<{
  category: Category;
  options: string[];
  count: number;
  list: boolean;
}>();
const query = defineModel<string>("query", { required: true });
const account = defineModel<AccountId | "">("account", { required: true });
const filter = defineModel<string>("filter", { required: true });
defineEmits<{ select: [category: Category]; reset: [] }>();
const icons = { 宠物: PawPrint, 神兽: Sparkles, 装备: Swords, 技能: BookOpen, 原图: Images };
const hints = {
  宠物: "搜索宠物、编号或技能",
  神兽: "搜索神兽、编号或技能",
  装备: "搜索装备、宝石或特技",
  技能: "搜索技能或宠物名",
  原图: "搜索名称、日期或文件名",
};
</script>

<template>
  <div class="categories" role="group" aria-label="档案分类">
    <button
      v-for="kind in categories"
      :key="kind"
      :aria-pressed="kind === category"
      @click="$emit('select', kind)"
    >
      <component :is="icons[kind]" :size="17" aria-hidden="true" />{{ kind }}
    </button>
  </div>
  <div class="filters">
    <label class="search">
      <Search :size="16" />
      <input v-model="query" type="search" aria-label="搜索档案" :placeholder="hints[category]" />
    </label>
    <select v-model="account" aria-label="筛选账号">
      <option value="">全部账号</option>
      <option v-for="id in accountIds" :key="id">{{ id }}</option>
    </select>
    <select v-model="filter" aria-label="排序或筛选">
      <option value="">
        {{ list && category !== "装备" ? "默认顺序" : category === "装备" ? "全部部位" : "全部类型" }}
      </option>
      <option v-for="option in options" :key="option" :value="option">
        {{ option }}{{ list && category !== "装备" ? "从高到低" : "" }}
      </option>
    </select>
    <button v-if="account || filter || query" class="reset" @click="$emit('reset')">
      <RotateCcw :size="14" />重置
    </button>
    <span class="count muted" aria-live="polite">共 {{ count }} 条</span>
  </div>
</template>

<style scoped>
.categories,
.filters,
.categories button,
.search,
.reset {
  display: flex;
  align-items: center;
}
.categories {
  gap: 18px;
  border-bottom: 1px solid var(--line);
}
.categories button {
  gap: 7px;
  justify-content: center;
  min-height: 49px;
  padding: 0 15px;
  font-size: 16px;
  color: var(--label);
  border-bottom: 3px solid transparent;
  margin-bottom: -1px;
}
.categories [aria-pressed="true"] {
  border-color: var(--accent);
  color: var(--accent);
  font-weight: 650;
}
.filters {
  padding-block: 15px;
  flex-wrap: wrap;
  gap: 10px;
}
.filters select {
  min-width: 125px;
}
.search {
  position: relative;
  width: min(100%, 280px);
}
.search svg {
  position: absolute;
  left: 11px;
  color: var(--muted);
}
.search input[type="search"] {
  width: 100%;
  padding-left: 34px;
}
.reset {
  gap: 5px;
  color: var(--accent);
  font-size: 13px;
  min-height: 36px;
  padding: 0 4px;
}
.count {
  font-size: 13px;
  margin-left: auto;
  white-space: nowrap;
}
@media (hover: hover) {
  .categories button:hover {
    color: var(--accent);
  }
  .reset:hover {
    text-decoration: underline;
  }
}
@container register (max-width: 750px) {
  .filters {
    gap: 8px;
    padding-block: 12px;
  }
  .categories {
    gap: 0;
    justify-content: space-between;
  }
  .categories button {
    padding-inline: 5px;
    font-size: 14px;
    flex: 1;
  }
  .filters select {
    min-width: 0;
    flex: 1;
  }
  .search {
    width: 100%;
  }
}
@container register (max-width: 450px) {
  .categories button svg,
  .reset svg {
    display: none;
  }
  .filters select {
    padding-inline: 4px;
  }
  .count {
    font-size: 12px;
  }
}
@container register (max-width: 365px) {
  .filters select {
    font-size: 14px !important;
  }
}
</style>
