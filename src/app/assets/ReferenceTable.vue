<script setup lang="ts">
import { Image as ImageIcon } from "lucide-vue-next";
import type { EvidenceSource, PetView } from "../../domain/types";
import { publicAsset } from "../../utils/publicAsset";
import type { Skill } from "./archive";

defineProps<{
  skills?: Skill[];
  usage: Map<string, PetView[]>;
  photos?: EvidenceSource[];
  caption: (shot: EvidenceSource) => string;
}>();
defineEmits<{ skill: [skill: Skill]; preview: [shot: EvidenceSource] }>();
</script>

<template>
  <div class="register">
    <table v-if="skills" aria-label="技能清单">
      <thead>
        <tr>
          <th>技能名称</th>
          <th>类型</th>
          <th class="number">掌握数量</th>
          <th class="wide">核对状态</th>
          <th class="wide">说明</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in skills" :key="row.type + row.name">
          <td>
            <button @click="$emit('skill', row)">
              <img
                v-if="row.icon"
                :src="publicAsset(row.icon)"
                loading="lazy"
                width="27"
                height="27"
                alt=""
              />
              {{ row.name }}
            </button>
          </td>
          <td>{{ row.type }}</td>
          <td class="number">{{ usage.get(row.name)?.length ?? 0 }}</td>
          <td class="wide">{{ row.certainty }}</td>
          <td class="wide">{{ row.note || "—" }}</td>
        </tr>
      </tbody>
    </table>
    <table v-else aria-label="原图清单">
      <thead>
        <tr>
          <th>采集日期</th>
          <th>关联档案</th>
          <th class="wide">文件名</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in photos" :key="row.id">
          <td class="date">{{ row.capturedAt }}</td>
          <td>{{ caption(row) }}</td>
          <td class="wide">{{ row.file }}</td>
          <td>
            <button :aria-label="'预览 ' + caption(row) + ' ' + row.file" @click="$emit('preview', row)">
              <ImageIcon :size="15" class="wide" />预览
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
td button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  color: var(--accent);
  font-weight: 550;
  text-align: left;
  white-space: nowrap;
}
img {
  border-radius: 5px;
  object-fit: contain;
}
.date {
  white-space: nowrap;
}
@container register (max-width: 680px) {
  .wide {
    display: none;
  }
  img {
    width: 21px;
    height: 21px;
  }
  td button {
    white-space: normal;
    gap: 4px;
  }
}
</style>
