<script setup lang="ts">
import { computed, ref, watch, nextTick } from "vue";
import { Search, CornerDownLeft } from "lucide-vue-next";
import Modal from "./Modal.vue";
import { buildPetViews } from "../domain/pets";
import { useBook } from "./context";
import { currentCatalog } from "./model";
import { matches, nameplate, searchFields, type Asset } from "./assets/archive";
import Portrait from "./assets/Portrait.vue";
import Account from "./Account.vue";
const emit = defineEmits<{ close: [] }>();
const { book, go } = useBook();
const query = ref(""),
  active = ref(0),
  list = ref<HTMLElement>();
const items = computed(() => {
  const data = currentCatalog(book.value);
  const all: Asset[] = [...buildPetViews(data), ...data.equipment];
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
    <div class="hint muted">
      <span>{{ results.length }} 项资产</span><span>↑ ↓ 选择　回车打开</span>
    </div>
    <div ref="list" class="results">
      <button
        v-for="({ item }, i) in results"
        :key="item.id"
        :class="{ current: i === active }"
        @click="pick(item.id)"
      >
        <Portrait :asset="item" /><span
          ><strong>{{ item.name }}</strong
          ><small
            >{{ nameplate(item) }} · {{ "gem" in item ? item.gem.name : item.skillCount + " 技能" }}</small
          ></span
        ><Account :id="item.accountId" /><CornerDownLeft :size="15" class="muted" />
      </button>
      <p v-if="!results.length" class="muted">没有匹配项，可以试试单独输入账号或宠物名。</p>
    </div>
  </Modal>
</template>
<style scoped>
.finder,
.hint,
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
.hint {
  justify-content: space-between;
  font-size: 13px;
  margin: 15px 0 8px;
}
.results {
  height: min(52dvh, 392px);
  overflow-y: auto;
  overscroll-behavior: contain;
  --portrait: 40px;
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
  box-shadow: inset 2px 0 var(--blue);
}
.results button span:nth-child(2) {
  flex: 1;
  display: grid;
}
.results small {
  color: var(--muted);
}
</style>
