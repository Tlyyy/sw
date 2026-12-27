<script setup lang="ts">
import { computed } from "vue";
import { ArrowLeft, ArrowRight, ExternalLink } from "lucide-vue-next";
import type { EvidenceSource } from "../../domain/types";
import { publicAsset } from "../../utils/publicAsset";
import Modal from "../ui/Modal.vue";
import { oldGem } from "./archive";

const props = defineProps<{
  photo: EvidenceSource;
  photos: EvidenceSource[];
  title: string;
  assetId?: string;
}>();
const emit = defineEmits<{ close: []; change: [photo: EvidenceSource]; open: [id: string] }>();
const photoIndex = computed(() => props.photos.findIndex((row) => row.id === props.photo.id));
function move(offset: number) {
  const next = props.photos[photoIndex.value + offset];
  if (next) emit("change", next);
}
</script>

<template>
  <Modal :title="title" :width="680" @close="$emit('close')">
    <a class="photo" :href="publicAsset(photo.sourcePath)" target="_blank" rel="noopener">
      <img :src="publicAsset(photo.sourcePath)" :alt="photo.file" />
      <span
        ><time>{{ photo.capturedAt }}</time
        >打开原图 <ExternalLink :size="14"
      /></span>
    </a>
    <p v-if="oldGem(photo)">{{ oldGem(photo) }}</p>
    <template #footer>
      <button class="btn" :disabled="photoIndex <= 0" aria-label="上一张" @click="move(-1)">
        <ArrowLeft :size="16" />
      </button>
      <span>{{ photoIndex + 1 }}/{{ photos.length }}</span>
      <button class="btn" :disabled="photoIndex >= photos.length - 1" aria-label="下一张" @click="move(1)">
        <ArrowRight :size="16" />
      </button>
      <button v-if="assetId" class="btn primary" @click="$emit('open', assetId)">查看档案</button>
    </template>
  </Modal>
</template>

<style scoped>
.photo {
  display: grid;
  gap: 12px;
  margin-bottom: 12px;
}
.photo img {
  max-width: 100%;
  max-height: 52dvh;
  justify-self: center;
  min-width: 0;
}
.photo span {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 14px;
}
.photo time {
  margin-right: auto;
  color: var(--muted);
}
</style>
