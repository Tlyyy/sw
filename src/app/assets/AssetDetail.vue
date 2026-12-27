<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { EvidenceSource } from "../../domain/types";
import Modal from "../ui/Modal.vue";
import { useBook } from "../context";
import AssetFacts from "./AssetFacts.vue";
import CopyText from "./CopyText.vue";
import Editor from "./Editor.vue";
import History from "./History.vue";
import { identifier, sameGroup, shareText, type Asset } from "./archive";
import { detailTabs, type DetailTab } from "./useArchive";

const props = defineProps<{ asset: Asset; items: Asset[] }>();
const emit = defineEmits<{
  close: [];
  skill: [label: string];
  preview: [shot: EvidenceSource];
  compare: [ids: string[]];
}>();
const { go } = useBook();
const panel = defineModel<DetailTab>({ required: true });
const tabBar = ref<HTMLElement>();
const editor = ref<InstanceType<typeof Editor>>();
const peers = computed(() => [
  props.asset.id,
  ...props.items
    .filter((item) => item.id !== props.asset.id && sameGroup(item, props.asset))
    .map((item) => item.id),
]);

function leave(next?: DetailTab) {
  if (next === panel.value || (editor.value && !editor.value.canLeave())) return;
  if (next) panel.value = next;
  else emit("close");
}
watch(panel, () => tabBar.value?.parentElement?.scrollTo(0, 0), { flush: "post" });
</script>

<template>
  <Modal :title="identifier(asset)" :width="810" @close="leave()">
    <div ref="tabBar" class="tabs detail-tabs">
      <button
        v-for="tab in detailTabs"
        :key="tab"
        :class="{ active: tab === panel }"
        :aria-pressed="tab === panel"
        @click="leave(tab)"
      >
        {{ tab }}
      </button>
    </div>
    <AssetFacts v-if="panel === '详情'" :asset="asset" @skill="$emit('skill', $event)" />
    <History v-else-if="panel === '成长历史'" :asset="asset" @preview="$emit('preview', $event)" />
    <Editor
      v-else-if="panel === '编辑档案'"
      ref="editor"
      :asset="asset"
      @saved="panel = '成长历史'"
      @cancel="leave('详情')"
    />
    <CopyText v-else :text="shareText([asset])" />
    <template v-if="panel === '详情'" #footer>
      <button v-if="'gem' in asset" class="btn" @click="go('goals', 'upgrade|' + asset.id)">记录镶嵌</button>
      <button v-else-if="asset.beastType" class="btn" @click="go('goals', asset.id)">查看养成</button>
      <button v-if="peers.length > 1" class="btn" @click="$emit('compare', peers)">
        {{ "gem" in asset ? "同部位对比" : "同名对比" }}（{{ peers.length }}）
      </button>
      <button class="btn primary" @click="panel = '成长历史'">查看历史原图</button>
    </template>
  </Modal>
</template>

<style scoped>
.detail-tabs {
  margin-bottom: 20px;
}
@media (max-width: 760px) {
  .detail-tabs {
    display: grid;
    width: 100%;
    grid-template-columns: 0.72fr repeat(3, minmax(0, 1fr));
    gap: 0;
  }
  .detail-tabs button {
    padding-inline: 0;
    font-size: 14px;
    min-height: 40px;
  }
}
</style>
