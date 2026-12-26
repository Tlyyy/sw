<script setup lang="ts">
import { formatGemLevel } from "../../domain/gems";
import type { PetView } from "../../domain/types";
import { gemProgress, identifier, nameplate, type Asset } from "./archive";

defineProps<{
  items: Asset[];
  filter: string;
  equipment: boolean;
  columns: { label: string; key: keyof PetView }[];
}>();
const selected = defineModel<string[]>({ required: true });
defineEmits<{
  open: [id: string];
  history: [id: string];
  sort: [label: string];
}>();
</script>

<template>
  <div class="register">
    <table :aria-label="equipment ? '装备记录' : '宠物记录'">
      <thead>
        <tr>
          <th class="check" scope="col">对比</th>
          <th class="account" scope="col">账号</th>
          <th scope="col">名称</th>
          <th class="plate" scope="col">{{ equipment ? "部位" : "编号" }}</th>
          <template v-if="equipment">
            <th class="role" scope="col">类型</th>
            <th scope="col">宝石</th>
            <th class="number" scope="col">段位</th>
            <th class="number" scope="col">镶嵌进度</th>
            <th class="number extra" scope="col">耐久</th>
            <th class="extra" scope="col">特技与特效</th>
          </template>
          <template v-else>
            <th class="role" scope="col">定位</th>
            <th class="number level" scope="col">等级</th>
            <th
              v-for="({ label }, i) in columns"
              :key="label"
              class="number metric"
              :data-column="i"
              scope="col"
              :aria-sort="filter === label ? 'descending' : 'none'"
            >
              <button
                @click="$emit('sort', label)"
                :title="filter === label ? '恢复默认顺序' : '按' + label + '从高到低排序'"
              >
                {{ label }}<span v-if="filter === label"> ↓</span>
              </button>
            </th>
          </template>
          <th class="history" scope="col">操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in items" :key="item.id" :class="{ selected: selected.includes(item.id) }">
          <td class="check">
            <label>
              <input
                v-model="selected"
                type="checkbox"
                :value="item.id"
                :aria-label="'对比 ' + identifier(item)"
              />
            </label>
          </td>
          <td class="account">{{ item.accountId }}</td>
          <td class="name">
            <button :aria-label="'查看 ' + identifier(item)" @click="$emit('open', item.id)">
              {{ item.name }}
              <small>{{ item.accountId }} · {{ nameplate(item) }}</small>
            </button>
          </td>
          <td class="plate">{{ nameplate(item).replace(/^编号 /, "") }}</td>
          <template v-if="'gem' in item">
            <td class="role">{{ item.type }}</td>
            <td>{{ item.gem.name }}</td>
            <td class="number">{{ formatGemLevel(item.gem.level) }}</td>
            <td class="number">{{ gemProgress(item.gem) }}</td>
            <td class="number extra">{{ item.durability ?? "—" }}</td>
            <td class="extra">{{ item.effects.join("、") || "—" }}</td>
          </template>
          <template v-else>
            <td class="role">{{ item.role.primary }}</td>
            <td class="number level">{{ item.level ?? "—" }}</td>
            <td
              v-for="({ key, label }, i) in columns"
              :key="key"
              :data-column="i"
              class="number metric"
              :class="{ ranked: filter === label }"
            >
              {{ item[key] ?? "—" }}
            </td>
          </template>
          <td class="history">
            <button :aria-label="'成长历史 ' + identifier(item)" @click="$emit('history', item.id)">
              历史
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.register {
  min-width: 0;
  overflow: auto;
  max-height: max(365px, calc(100dvh - 258px));
}
table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-variant-numeric: tabular-nums;
}
th,
td {
  font-size: 14px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--line);
  line-height: 1.45;
  color: var(--ink);
  text-align: left;
  white-space: nowrap;
}
th {
  position: sticky;
  top: 0;
  background: var(--wash);
  color: var(--muted);
  font-weight: 500;
  z-index: 1;
  font-size: 13px;
}
td {
  height: 42px;
}
th[aria-sort="descending"],
.ranked {
  color: var(--accent);
  font-weight: 600;
}
td.name,
td.check,
td.history {
  padding-block: 0;
}
.check,
.history {
  text-align: center;
  width: 58px;
}
.number {
  text-align: right;
}
.name button,
.history button {
  min-height: 38px;
  color: var(--accent);
  font-size: 14px;
  text-align: left;
}
.name button {
  font-weight: 550;
  display: block;
  white-space: normal;
  min-width: 70px;
  max-width: 175px;
  overflow-wrap: anywhere;
}
.check label {
  display: grid;
  place-items: center;
  min-height: 40px;
  cursor: pointer;
}
.check input {
  margin: 0;
  width: 15px;
  height: 15px;
  cursor: pointer;
  accent-color: var(--accent);
}
tbody tr.selected {
  background: var(--soft);
}
small {
  display: none;
}
@media (hover: hover) {
  tbody tr:not(.selected):hover {
    background: var(--bg);
  }
  button:hover {
    text-decoration: underline;
    color: var(--accent);
  }
}
@container register (max-width:935px) {
  .metric:is([data-column="5"], [data-column="6"]) {
    display: none;
  }
  th,
  td {
    padding-inline: 8px;
  }
}
@container register (max-width:765px) {
  .extra,
  .role,
  .metric[data-column="4"] {
    display: none;
  }
}
@container register (max-width:610px) {
  .account,
  .plate,
  .history,
  .metric[data-column="3"] {
    display: none;
  }
  .check {
    width: 38px;
  }
  td,
  th {
    font-size: 13px;
    padding-inline: 6px;
  }
  .name button {
    padding: 6px 0;
  }
  small {
    display: block;
    color: var(--muted);
    font-size: 12px;
    font-weight: 400;
    white-space: nowrap;
  }
}
@container register (max-width:420px) {
  .metric[data-column="2"] {
    display: none;
  }
}
@container register (max-width:330px) {
  .level,
  .metric[data-column="1"] {
    display: none;
  }
  td,
  th {
    padding-inline: 4px;
    font-size: 12px;
  }
}
</style>
