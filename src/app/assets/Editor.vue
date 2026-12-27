<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { catalog } from "../../data/catalog";
import { formatGemLevel } from "../../domain/gems";
import type { EquipmentAsset, PetAsset } from "../../domain/types";
import { useBook } from "../context";
import { stamp, type AssetChange } from "../model";
import { beastStages, diff, splitValues, type Asset } from "./archive";
import { adjustGem, changedGem, gemDraft, gemNames } from "./gemEdits";

const props = defineProps<{ asset: Asset }>();
const emit = defineEmits<{ saved: []; cancel: [] }>();
const { book, today, commit } = useBook();
const initial = props.asset;
const prior = (rows: AssetChange[]) => JSON.stringify(rows.filter((row) => row.assetId === initial.id));
const revision = prior(book.value.changes);
const note = ref("");
const warning = ref("");
const saving = ref(false);
const dirty = ref(false);
defineExpose({
  canLeave: () => !saving.value && (!dirty.value || window.confirm("放弃尚未保存的档案修改？")),
});
const sections = { panel: "面板", points: "加点", aptitudes: "资质", growth: "养成记录" } as const;
const pet = ref(
  "gem" in initial
    ? null
    : {
        ...(JSON.parse(JSON.stringify(initial)) as PetAsset),
        skillText: initial.skills.join("、"),
        stages: beastStages(initial),
      },
);
const gear = ref(
  "gem" in initial
    ? {
        name: initial.name,
        type: initial.type,
        durability: initial.durability,
        attributes: initial.attributes.join("、"),
        effects: initial.effects.join("、"),
        ...gemDraft(initial),
      }
    : null,
);
const next = computed(() => catalog.gemUpgradeSteps.find((step) => step.from === gear.value?.level));

function syncGem() {
  if (gear.value && "gem" in initial) adjustGem(initial, gear.value, splitValues(gear.value.effects));
}

watch(
  () => gear.value && splitValues(gear.value.effects).includes("易成长"),
  () => {
    if (!gear.value) return;
    const current = gear.value.current;
    syncGem();
    gear.value.current = current;
  },
);

function editedFields(): Pick<AssetChange, "pet" | "equipment"> {
  const p = pet.value;
  if (p && !("gem" in initial)) {
    const { level, talent, bloodline, heart, panel, points, aptitudes, growth } = p;
    const skills = splitValues(p.skillText);
    if (!skills.length) throw new Error("请填写技能，空位可以写“空”。");
    for (const row of [...panel, ...points, ...aptitudes, ...growth]) {
      row[1] = row[1].trim().replace("／", "/");
      if (!/^\d+(\/\d+)?$/.test(row[1]) && !(row[0] === "寿命" && row[1] === "永生")) {
        throw new Error(`请核对${row[0]}，填写整数或“当前值/上限”。`);
      }
    }
    const patch = diff<PetAsset>(initial, {
      level,
      talent,
      bloodline,
      heart,
      panel,
      points,
      aptitudes,
      growth,
      skills,
    });
    if (patch.talent !== undefined || patch.bloodline !== undefined) {
      patch.meta = [`天资 ${talent}`, `血脉 ${bloodline}`].join("｜");
    }
    const original = beastStages(initial);
    for (const stage of p.stages) {
      if (stage.done !== original.find((item) => item.key === stage.key)?.done) {
        patch.beastProgress ??= { ...initial.beastProgress };
        patch.beastProgress[stage.key] = stage.done;
      }
    }
    return Object.keys(patch).length ? { pet: patch } : {};
  }
  const g = gear.value;
  if (g && "gem" in initial) {
    const { name, type, durability } = g;
    if (!name || !type) throw new Error("请填写装备名称和类型。");
    const effects = splitValues(g.effects);
    const gem = changedGem(initial, g, effects);
    const patch = diff<EquipmentAsset>(initial, {
      name,
      type,
      durability,
      ...(gem ? { gem } : {}),
      attributes: splitValues(g.attributes),
      effects,
    });
    return Object.keys(patch).length ? { equipment: patch } : {};
  }
  return {};
}

async function save() {
  if (saving.value) return;
  warning.value = "";
  saving.value = true;
  try {
    const patch = editedFields();
    if (!Object.keys(patch).length && !note.value) throw new Error("请先修改资料或填写成长备注。");
    const date = today.value;
    const change: AssetChange = {
      id: crypto.randomUUID(),
      assetId: initial.id,
      date,
      at: stamp(date),
      label: note.value || "更新档案",
      ...patch,
    };
    const ok = await commit("档案已更新", (draft) => {
      if (revision !== prior(draft.changes)) throw new Error("此档案已有更新，请关闭后重新核对。");
      draft.changes.push(change);
    });
    if (ok) emit("saved");
    else warning.value = "本次修改未保存，请核对最新档案。";
  } catch (error) {
    warning.value = error instanceof Error ? error.message : "无法保存档案。";
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <form @submit.prevent="save" @input="dirty = true">
    <p class="muted">变更日期 {{ today }} · 仅更新档案</p>
    <template v-if="pet">
      <div class="fields">
        <label>等级<input v-model.number="pet.level" type="number" min="1" step="1" required /></label>
        <label>天资<input v-model.number="pet.talent" type="number" min="0" step="1" required /></label>
        <label>血脉<input v-model.trim="pet.bloodline" required maxlength="36" /></label>
        <label>成长<input v-model.trim="pet.heart" required maxlength="16" /></label>
      </div>
      <div v-if="pet.stages.length" class="stages">
        <label v-for="stage in pet.stages" :key="stage.key"
          ><input v-model="stage.done" type="checkbox" />{{ stage.label }}</label
        >
      </div>
      <div v-for="(label, key) in sections" :key="key">
        <h3>{{ label }}</h3>
        <div class="fields">
          <label v-for="row in pet[key]" :key="row[0]"
            >{{ row[0] }}<input v-model.trim="row[1]" maxlength="30" required
          /></label>
        </div>
      </div>
      <label
        >技能与觉醒（用顿号或换行分隔）
        <textarea v-model="pet.skillText" rows="4" maxlength="1000" required />
      </label>
    </template>
    <template v-else-if="gear">
      <div class="fields">
        <label>装备名称<input v-model.trim="gear.name" maxlength="36" required /></label>
        <label>装备类型<input v-model.trim="gear.type" maxlength="36" required /></label>
        <label>耐久<input v-model.number="gear.durability" type="number" min="0" step="1" required /></label>
      </div>
      <label>装备属性（用顿号分隔）<input v-model="gear.attributes" maxlength="300" /></label>
      <label>特技与特效（用顿号分隔）<input v-model="gear.effects" maxlength="300" /></label>
      <h3>宝石镶嵌</h3>
      <div class="fields">
        <label
          >宝石<select v-model="gear.gemName" @change="syncGem">
            <option v-for="name in gemNames" :key="name">{{ name }}</option>
          </select></label
        >
        <label
          >当前段位<select v-model="gear.level" @change="syncGem">
            <option v-for="step in catalog.gemUpgradeSteps" :key="step.to" :value="step.to">
              {{ formatGemLevel(step.to) }}
            </option>
          </select></label
        >
        <label v-if="next"
          >镶嵌进度（共 {{ next.cost }} 颗）
          <input v-model.number="gear.current" min="0" :max="next.cost" type="number" step="1" required />
        </label>
        <label>当前效果<input v-model.trim="gear.effect" maxlength="48" /></label>
        <label v-if="next"
          >下次提升<input v-model.trim="gear.gain" maxlength="48"
        /></label>
      </div>
    </template>
    <label>成长备注（可选）<input v-model.trim="note" maxlength="100" /></label>
    <p v-if="warning" class="negative" role="alert">{{ warning }}</p>
    <div class="actions">
      <button type="button" class="btn" :disabled="saving" @click="emit('cancel')">取消</button>
      <button class="btn primary" :disabled="saving">{{ saving ? "保存中…" : "保存档案" }}</button>
    </div>
  </form>
</template>

<style scoped>
form {
  display: grid;
  gap: 18px;
}
.fields {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
h3 + .fields {
  margin-top: 10px;
}
label {
  display: grid;
  gap: 5px;
  font-size: 13px;
  min-width: 0;
  align-content: end;
}
input,
textarea,
select {
  width: 100%;
  min-width: 0;
  font-size: 15px;
}
.stages {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 20px;
}
.stages label {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  cursor: pointer;
}
.stages input {
  width: 18px;
  height: 18px;
  accent-color: var(--accent);
}
.actions {
  justify-content: flex-end;
}
@media (max-width: 570px) {
  .fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  input,
  textarea,
  select {
    font-size: 16px;
  }
}
</style>
