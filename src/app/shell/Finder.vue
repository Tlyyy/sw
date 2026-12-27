<script setup lang="ts">
import { computed, ref, watch, nextTick } from "vue";
import { Search, CornerDownLeft } from "lucide-vue-next";
import Modal from "../ui/Modal.vue";
import { buildPetViews } from "../../domain/pets";
import { useBook } from "../context";
import { currentCatalog } from "../model";
import { matches, nameplate, searchFields, type Asset } from "../assets/archive";
import Account from "../ui/Account.vue";
const emit = defineEmits<{ close: [] }>();
const { book, go } = useBook();
const query = ref(""),
  active = ref(0),
  list = ref<HTMLElement>();
const items = computed(() => {
  const data = currentCatalog(book.value);
  const all: Asset[] = [...buildPetViews(data, book.value.settings.overrides), ...data.equipment];
  return all.map((item) => ({
    item,
    text: searchFields(item) + " " + ("skills" in item ? item.skills.join(" ") : item.gem.name),
  }));
});
const results = computed(() => items.value.filter((row) => matches(query.value, row.text)));
function pick(id?: string) {
  if (id) {
    emit("close");
    go("assets", id);
  }
}
function move(step: number) {
  const count = results.value.length;
  if (!count) return;
  active.value = (active.value + step + count) % count;
  nextTick(() => list.value?.children[active.value]?.scrollIntoView({ block: "nearest" }));
}
watch(query, () => {
  active.value = 0;
  list.value?.scrollTo(0, 0);
});
</script>
<template>
  <Modal title="快速查找" :width="600" @close="emit('close')">
    <label class="finder"
      ><Search :size="19" /><input
        v-model="query"
        aria-label="查找账号、宠物、技能或装备"
        autofocus
        placeholder="按账号、名称或技能查找"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.enter.prevent="!$event.isComposing && pick(results[active]?.item.id)"
    /></label>
    <p class="count muted" role="status">{{ results.length ? results.length + " 项资产" : "无匹配结果" }}</p>
    <div ref="list" class="results">
      <button
        v-for="({ item }, i) in results"
        :key="item.id"
        :class="{ current: i === active }"
        @click="pick(item.id)"
      >
        <span
          ><strong>{{ item.name }}</strong
          ><small
            >{{ nameplate(item) }} · {{ "gem" in item ? item.gem.name : item.skillCount + " 技能" }}</small
          ></span
        ><Account :id="item.accountId" avatar /><CornerDownLeft :size="15" class="muted" />
      </button>
    </div>
  </Modal>
</template>
<style scoped>
.finder,
.results button {
  display: flex;
  align-items: center;
  gap: 12px;
}
.finder {
  border-radius: 12px;
  border: 1px solid var(--accent);
  color: var(--accent);
  padding: 2px 14px;
}
.finder input[type],
.finder input:not([type]) {
  background: transparent;
  border: 0;
  padding: 9px 0;
  outline: 0;
  box-shadow: none;
  min-width: 0;
  flex: 1;
  color: var(--ink);
}
.count {
  font-size: 13px;
  margin: 15px 0 8px;
}
.results {
  max-height: min(52dvh, 392px);
  overflow-y: auto;
  overscroll-behavior: contain;
}
.results button {
  padding: 10px 12px;
  width: 100%;
  text-align: left;
  border-radius: 10px;
}
.results button.current,
.results button:hover {
  background: var(--wash);
  box-shadow: inset 2px 0 var(--accent);
}
.results button > span:first-child {
  flex: 1;
  display: grid;
}
.results button > :deep(.code) {
  min-width: 72px;
  font-size: 13px;
}
.results small {
  color: var(--muted);
}
</style>
