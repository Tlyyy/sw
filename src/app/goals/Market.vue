<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { ImagePlus } from "lucide-vue-next";
import { publicAsset } from "../../utils/publicAsset";
import { catalog } from "../../data/catalog";
import { shanghai } from "../model";
import { useBook } from "../context";
import type { GemMarketItem } from "../../domain/types";
import type { GemMarketOcrResult } from "../../features/data/gemMarketOcr";
import Modal from "../ui/Modal.vue";
import { amount } from "./figures";
import { priceAverages } from "./gems";
import { updateMarket } from "./transactions";

const props = defineProps<{ market: GemMarketItem[] }>();
const emit = defineEmits<{ close: [] }>();
const { book, commit, today } = useBook();
let openedPrices = book.value.settings.gemPriceOverrides;
const items = ref(props.market.map(({ name, price }) => ({ name, price })));
const baseline = catalog.gemMarketSnapshots.at(-1)!;
const history = computed(() =>
  [...book.value.settings.gemPriceHistory].sort(
    (a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt),
  ),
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
const showImage = ref(false);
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
  showImage.value = false;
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
  showImage.value = false;
  if (!useBaseline) openedPrices = book.value.settings.gemPriceOverrides;
  items.value = (useBaseline ? baseline.items : props.market).map(({ name, price }) => ({ name, price }));
}
async function save() {
  if (busy.value || !valid.value || progress.value) return;
  busy.value = true;
  try {
    const ok = await commit("已记录六项行情", (draft) => {
      if (items.value.some(({ name }) => draft.settings.gemPriceOverrides[name] !== openedPrices[name]))
        throw new Error("宝石行情已更新，请重新打开核对。");
      updateMarket(draft, items.value, scan.value.length ? "screenshot" : "manual");
    });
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
  <Modal title="宝石行情" :width="showImage ? 780 : 600" @close="!busy && emit('close')">
    <div class="market" :class="{ hiddenPreview: !showImage }">
      <div class="scan">
        <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp" hidden @change="choose" />
        <button
          class="upload"
          :disabled="!!progress || busy"
          @click="fileInput?.click()"
          @dragover.prevent
          @drop.prevent="read($event.dataTransfer?.files[0])"
        >
          <ImagePlus :size="20" />
          <span>
            <b>{{ progress || (preview ? "重新选择截图" : "选择、拖入或粘贴截图") }}</b>
            <small>保留表头和六行价格，本机识别</small>
          </span>
        </button>
        <button
          type="button"
          class="btn small reveal"
          :aria-expanded="showImage"
          @click="showImage = !showImage"
        >
          {{ showImage ? "收起截图" : preview ? "查看本次截图" : "查看基准截图" }}
        </button>
        <figure v-if="showImage">
          <figcaption>{{ preview ? "本次上传" : "基准截图 · " + baseline.sourceDate }}</figcaption>
          <img
            :src="preview || publicAsset(baseline.sourceImage)"
            :alt="preview ? '待核对的行情截图' : '基准行情截图'"
          />
        </figure>
        <div aria-live="polite">
          <template v-if="error">
            <p role="alert" class="negative">{{ error }}</p>
            <button class="btn small" @click="reset(false)">返回手填</button>
          </template>
          <p v-else-if="scan.length">请对照截图核对六项价格。</p>
        </div>
      </div>
      <div class="quotes">
        <div class="head">
          <span>{{ source }} · 银币 / 颗</span>
          <button class="btn small" :disabled="!!progress || busy" @click="reset(true)">填入基准价</button>
        </div>
        <div class="price headings"><span>宝石</span><span>已用单价</span><span>本次单价</span></div>
        <label
          v-for="(row, i) in items"
          :key="row.name"
          class="price"
          :class="{ changed: row.price !== market[i]?.price }"
        >
          <span class="name">
            <b>{{ row.name }}</b>
            <small v-if="scan[i] && scan[i].level !== 'high'" class="negative">请核对</small>
            <small v-if="comparison.days >= 2" class="comparison">{{ comparePrice(row) }}</small>
          </span>
          <span class="previous">{{ market[i]?.price }}</span>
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
        </label>
        <p v-if="!error && !valid" role="alert" class="negative">请填入 1 至 999999 的整数。</p>
        <small v-if="comparison.days >= 2">近 30 天均价 · {{ comparison.days }} 天的每日最后确认价</small>
      </div>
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
  grid-template-columns: minmax(210px, 0.62fr) minmax(0, 1fr);
  gap: 16px 24px;
  font-size: 14px;
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
}
.market > details {
  grid-column: 1/-1;
}
.market.hiddenPreview {
  grid-template-columns: minmax(0, 1fr);
}
.hiddenPreview .scan {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  column-gap: 12px;
  padding: 0;
  border: 0;
}
.hiddenPreview .reveal {
  margin: 0;
}
.hiddenPreview .scan > div {
  grid-column: 1/-1;
}
.hiddenPreview .upload {
  padding: 8px;
}
.scan {
  padding-right: 22px;
  border-right: 1px solid var(--line);
  align-self: stretch;
}
.upload,
.head,
.name {
  display: flex;
  align-items: center;
  gap: 8px;
}
.upload {
  width: 100%;
  padding: 14px 8px;
  border: 1px dashed color-mix(in srgb, var(--muted) 60%, transparent);
  border-radius: 4px;
  color: var(--accent);
  justify-content: center;
  text-align: left;
}
.upload:hover {
  border-color: var(--accent);
  background: var(--soft);
}
.upload small {
  font-size: 12px;
}
.reveal {
  margin-top: 10px;
}
figure {
  display: grid;
  gap: 9px;
  justify-items: center;
  margin-top: 18px;
}
figcaption {
  font-size: 13px;
  color: var(--muted);
}
figure img {
  max-width: 100%;
  max-height: 290px;
  object-fit: contain;
  border-radius: 4px;
}
.scan p {
  margin: 12px 0;
  font-size: 13px;
}
.market small {
  display: block;
  color: var(--muted);
  font-size: 12px;
}
.market .negative {
  color: var(--red);
}
.head {
  justify-content: space-between;
  flex-wrap: wrap;
  font-size: 13px;
  margin-bottom: 10px;
}
.price {
  display: grid;
  align-items: center;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr) 20% 28%;
  text-align: right;
}
.price > :first-child {
  text-align: left;
}
.headings {
  font-size: 12px;
  color: var(--muted);
  padding-bottom: 6px;
}
.headings > :last-child {
  padding-right: 10px;
}
label.price {
  padding: 7px 0;
  border-top: 1px solid var(--line);
}
.name {
  flex-wrap: wrap;
  row-gap: 3px;
}
.name .comparison {
  flex: 1 0 100%;
}
.previous {
  color: var(--muted);
}
.price input {
  text-align: right;
  min-width: 0;
  width: 100%;
  font-weight: 600;
}
.changed input {
  border-color: var(--accent);
  background: var(--soft);
  color: var(--ink);
}
.quotes > small {
  margin-top: 8px;
}
.market details {
  border-block: 1px solid var(--line);
}
.market summary {
  cursor: pointer;
  padding: 12px 0;
  color: var(--accent);
  font-weight: 600;
}
.past {
  padding: 10px 0;
  border-top: 1px solid var(--line);
}
@media (max-width: 700px) {
  .market {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
  .scan {
    border-right: 0;
    padding-right: 0;
  }
  .upload {
    text-align: center;
    padding-block: 9px;
  }

  figure {
    margin-top: 12px;
  }
  figure img {
    max-height: 185px;
  }
  .price {
    gap: 7px;
    grid-template-columns: minmax(0, 1fr) 19% minmax(86px, 28%);
  }
  .price input {
    padding-inline: 8px;
  }
  .head {
    margin-bottom: 8px;
  }
  label.price {
    padding: 5px 0;
  }
}
</style>
