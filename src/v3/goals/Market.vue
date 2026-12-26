<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { ImagePlus } from "lucide-vue-next";
import { catalog } from "../../data/catalog";
import { shanghai } from "../model";
import { useBook } from "../context";
import type { GemMarketItem } from "../../domain/types";
import type { GemMarketOcrResult } from "../../features/data/gemMarketOcr";
import Modal from "../Modal.vue";
import { amount, priceAverages } from "./engine";
import { updateMarket } from "./transactions";

const props = defineProps<{ market: GemMarketItem[] }>();
const emit = defineEmits<{ close: [] }>();
const { book, commit, today } = useBook();
const items = ref(props.market.map(({ name, price }) => ({ name, price })));
const baseline = catalog.gemMarketSnapshots.at(-1)!;
const history = computed(() =>
  [...book.value.settings.gemPriceHistory].sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt)),
);
const comparison = computed(() => priceAverages(book.value.settings.gemPriceHistory, today.value));
function comparePrice(item: GemMarketItem) {
  const mean = comparison.value.averages.get(item.name);
  if (!mean || !(item.price > 0)) return "";
  const percent = Math.abs(item.price / mean - 1) * 100;
  const delta = percent < 0.05 ? "持平" : (item.price > mean ? "高 " : "低 ") + percent.toFixed(1) + "%";
  return "均价 " + amount(mean) + " · " + delta;
}
const fileInput = ref<HTMLInputElement>();
const scan = ref<GemMarketOcrResult[]>([]);
const preview = ref("");
const progress = ref("");
const error = ref("");
const busy = ref(false);
const valid = computed(
  () =>
    !error.value &&
    items.value.length === 6 &&
    items.value.every((r) => Number.isSafeInteger(r.price) && r.price >= 1 && r.price <= 999999),
);
const source = computed(() =>
  history.value[0]
    ? shanghai(new Date(history.value[0].capturedAt)).slice(0, 10) + " 更新"
    : Object.keys(book.value.settings.gemPriceOverrides).length
      ? "历史自定价"
      : baseline.sourceDate + " 截图基准",
);

async function read(file?: File) {
  if (!file || busy.value || progress.value) return;
  if (!file.type.startsWith("image/")) {
    error.value = "请选择行情截图";
    return;
  }
  if (preview.value) URL.revokeObjectURL(preview.value);
  preview.value = URL.createObjectURL(file);
  progress.value = "正在读取截图";
  error.value = "";
  try {
    const { recognizeGemMarketScreenshot } = await import("../../features/data/gemMarketOcr");
    const rows = await recognizeGemMarketScreenshot(file, (state) => {
      progress.value = state.label;
    });
    if (rows.length !== 6) throw new Error("请使用包含表头与六行价格的截图");
    scan.value = rows;
    items.value = rows.map((row) => ({
      name: row.name,
      price: row.price ?? 0,
    }));
  } catch (e) {
    error.value = e instanceof Error ? e.message : "无法读取截图，请重新选择或手动填写";
  } finally {
    progress.value = "";
  }
}
function paste(event: ClipboardEvent) {
  const img = Array.from(event.clipboardData?.files || []).find((file) => file.type.startsWith("image/"));
  if (img) {
    event.preventDefault();
    void read(img);
  }
}
function choose(event: Event) {
  const el = event.target as HTMLInputElement;
  void read(el.files?.[0]);
  el.value = "";
}
function reset(useBaseline: boolean) {
  scan.value = [];
  error.value = "";
  if (preview.value) URL.revokeObjectURL(preview.value);
  preview.value = "";
  items.value = (useBaseline ? baseline.items : props.market).map(({ name, price }) => ({ name, price }));
}
async function save() {
  if (busy.value || !valid.value || progress.value) return;
  busy.value = true;
  try {
    const ok = await commit("已记录六项行情", (draft) =>
      updateMarket(draft, items.value, scan.value.length ? "screenshot" : "manual"),
    );
    if (ok) emit("close");
  } finally {
    busy.value = false;
  }
}
onMounted(() => window.addEventListener("paste", paste));
onBeforeUnmount(() => {
  window.removeEventListener("paste", paste);
  if (preview.value) URL.revokeObjectURL(preview.value);
});
</script>

<template>
  <Modal title="宝石行情" :width="620" @close="!busy && emit('close')">
    <div class="market">
      <div class="head">
        <span class="muted">{{ source }} · 银币 / 颗</span
        ><button class="btn small" :disabled="!!progress || busy" @click="reset(true)">填入基准价</button>
      </div>
      <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp" hidden @change="choose" />
      <button
        class="upload"
        :disabled="!!progress || busy"
        @click="fileInput?.click()"
        @dragover.prevent
        @drop.prevent="read($event.dataTransfer?.files[0])"
      >
        <img v-if="preview" :src="preview" alt="待核对的行情截图" /><ImagePlus v-else :size="25" />
        <span
          ><b>{{ progress || (preview ? "重新选择截图" : "选择、拖入或粘贴截图") }}</b>
          <small>保留表头和六行价格，在本机识别</small></span
        >
      </button>
      <div aria-live="polite">
        <div v-if="error" class="head">
          <p role="alert" class="negative">{{ error }}</p>
          <button class="btn small" @click="reset(false)">返回手填</button>
        </div>
        <p v-else-if="scan.length">请对照截图核对六项价格，特别留意标有“请核对”的数字。</p>
        <small v-if="comparison.days >= 2"
          >输入价与近 30 天均价比较。共 {{ comparison.days }} 天有记录，每天取最后一次确认价。</small
        >
        <small v-else>近 30 天有 {{ comparison.days }} 天记录。记满两天后可比较均价。</small>
      </div>
      <div class="prices">
        <label v-for="(row, i) in items" :key="row.name" :class="{ changed: row.price !== market[i]?.price }">
          <span
            >{{ row.name }} <small v-if="scan[i] && scan[i].level !== 'high'" class="negative">请核对</small></span
          >
          <input
            v-model.number="row.price"
            :aria-label="row.name + '单价'"
            :disabled="busy || !!progress || !!error"
            type="number"
            step="1"
            min="1"
            max="999999"
            inputmode="numeric"
          />
          <small>{{ row.price !== market[i]?.price ? "原价" : "现价" }} {{ market[i]?.price }}</small>
          <small v-if="comparison.days >= 2" class="comparison">{{ comparePrice(row) }}</small>
        </label>
      </div>
      <p v-if="!error && !valid" role="alert" class="negative">请填入 1 至 999999 的整数。</p>
      <details v-if="history.length">
        <summary>行情记录 · {{ history.length }} 次</summary>
        <div v-for="r in history" :key="r.id" class="past">
          <b
            >{{ shanghai(new Date(r.capturedAt)).slice(0, 16).replace("T", " ") }} ·
            {{ r.source === "manual" ? "手填" : "截图" }}</b
          >
          <small>{{ r.items.map((i) => i.name + " " + i.price).join(" · ") }}</small>
        </div>
      </details>
      <small>确认后只更新计划估价，历史支出保持原值。</small>
    </div>
    <template #footer>
      <button class="btn" :disabled="busy" @click="emit('close')">取消</button>
      <button class="btn primary" :disabled="!valid || busy || !!progress" @click="save">
        确认并应用六项价格
      </button>
    </template>
  </Modal>
</template>

<style scoped>
.market {
  display: grid;
  gap: 12px;
  font-size: 14px;
  line-height: 1.65;
}
.head,
.upload {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.upload {
  background: var(--soft);
  color: var(--accent);
  border: 1px dashed var(--accent);
  border-radius: 12px;
  padding: 15px 10px;
  justify-content: center;
  cursor: pointer;
}
.upload img {
  max-width: 45%;
  max-height: 215px;
  object-fit: contain;
}
.market small {
  display: block;
  font-size: 13px;
  color: var(--muted);
}
.market .comparison {
  color: var(--accent);
}
.prices {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}
.prices input {
  width: 100%;
  margin: 4px 0;
}
.prices span small {
  color: var(--red);
  display: inline;
}
.past {
  padding: 12px 0;
  border-top: 1px solid var(--line);
}
.market summary {
  cursor: pointer;
  padding: 10px 0;
  color: var(--accent);
}
.upload {
  padding: 19px 14px;
  line-height: 1.75;
  border-color: #83afa1;
}
.upload:hover {
  border-color: var(--accent);
  background: #deefe7;
}
.upload > svg {
  width: 32px;
  height: 32px;
  stroke-width: 1.6;
}
.prices {
  gap: 12px;
  font-variant-numeric: tabular-nums;
}
.prices label {
  padding: 10px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: var(--bg);
  min-width: 0;
}
.prices label.changed {
  background: #fbf6ea;
  border-color: #e8d7b1;
}
.prices label.changed > small:first-of-type {
  color: var(--gold);
}
.prices label:focus-within {
  border-color: var(--accent);
}
.prices label > span {
  font-weight: 650;
}
.prices input {
  font-weight: 650;
  font-size: 16px;
  min-width: 0;
}
.market details {
  border-block: 1px solid var(--line);
}
.market summary {
  font-weight: 600;
}
@media (max-width: 530px) {
  .prices {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .upload {
    flex-wrap: wrap;
  }
  .upload img {
    max-width: 100%;
  }
}
</style>
