<script setup lang="ts">
import Account from "../ui/Account.vue";
import { useBook } from "../context";
import { amounts, clock, kinds, statuses } from "./display";
import { movementKind } from "./engine";
import type { Movement } from "./queries";
defineProps<{ rows: Movement[] }>();
defineEmits<{ inspect: [day: string] }>();
const { voidEntry } = useBook();
</script>

<template>
  <div class="movement-labels" aria-hidden="true">
    <span>发生时间</span><span>账号</span><span>收支与用途</span><span>核算状态</span><span>操作</span>
  </div>
  <article
    v-for="{ entry, status, settledOn, peer } in rows"
    :key="entry.id"
    class="movement"
    :class="{ voided: status === 'void' }"
  >
    <time :datetime="entry.occurredAt">
      <b>{{ entry.effectiveDate }}</b>
      <small class="muted">{{ clock(entry.occurredAt) }}</small>
    </time>
    <Account :id="entry.accountId" avatar :size="28" />
    <div class="description">
      <div v-for="(leg, i) in entry.legs" :key="i" class="movement-leg">
        <strong :class="{ positive: entry.source === 'income', negative: leg.kind === 'expense' }">
          {{ kinds[movementKind(entry, leg)] }}
        </strong>
        <span v-if="peer && leg.kind.startsWith('transfer-')" class="muted">
          {{ leg.kind === "transfer-out" ? "至" : "来自" }} {{ peer }}
        </span>
        <span>{{ amounts(leg.resources) }}</span>
        <span v-if="leg.note && leg.note !== entry.note" class="muted">{{ leg.note }}</span>
      </div>
      <small v-if="entry.note || entry.taskId" class="muted">{{ entry.note || entry.taskId }}</small>
    </div>
    <div class="movement-status">
      <span :data-state="status">{{ statuses[status] }}</span>
      <button v-if="settledOn" @click="$emit('inspect', settledOn)">{{ settledOn }}</button>
    </div>
    <button v-if="status !== 'void'" class="btn small undo" @click="voidEntry(entry.id)">撤销</button>
  </article>
</template>

<style scoped>
.movement,
.movement-labels {
  display: grid;
  grid-template-columns: 165px 96px minmax(0, 1fr) 155px 56px;
  align-items: center;
  gap: 14px;
  padding: 10px 12px;
}
.movement-labels {
  font-size: 13px;
  color: var(--label);
  background: var(--soft);
  border-radius: 6px;
}
.movement + .movement {
  border-top: 1px solid var(--line);
}
.movement:hover {
  background: var(--wash);
}
.movement-labels span:last-child,
.undo {
  justify-self: end;
}
.undo:hover {
  color: var(--red);
}
time,
.movement-status,
.movement-leg {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
}
time,
.movement-status {
  font-size: 13px;
}
time b {
  font-weight: 550;
}
small {
  font-size: 12px;
}
.description {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  align-items: baseline;
  min-width: 0;
  font-size: 14px;
  overflow-wrap: anywhere;
}
.movement-status {
  color: var(--muted);
}
.movement-status button {
  color: var(--accent);
  font-weight: 550;
}
.movement-status button:hover {
  text-decoration: underline;
}
[data-state="pending"] {
  color: var(--gold);
}
[data-state="settled"] {
  color: var(--positive);
}
.voided .description {
  text-decoration: line-through;
  color: var(--muted);
}
@media (min-width: 1081px) {
  .movement,
  .movement-labels {
    grid-template-columns: minmax(12rem, 18%) minmax(7rem, 14%) 1fr minmax(12rem, 20%) 5rem;
    padding: 0.875rem 1rem;
  }
  time,
  .movement-status,
  .movement-labels {
    font-size: 0.9375rem;
  }
  .description {
    font-size: 1rem;
  }
  small {
    font-size: 0.875rem;
  }
}
@container ledger (max-width: 745px) {
  .movement-labels {
    display: none;
  }
  .movement {
    font-size: 13px;
    gap: 7px;
    padding: 12px 0;
    grid-template-columns: auto minmax(0, 1fr) auto;
  }
  .movement time {
    grid-column: 2;
    grid-row: 1;
  }
  .movement .description {
    grid-column: 1/-1;
    grid-row: 2;
  }
  .movement .undo {
    grid-column: 3;
    grid-row: 1;
    min-width: 37px;
    padding-inline: 9px;
  }
  .movement-status {
    grid-column: 1/-1;
    grid-row: 3;
    font-size: 12px;
  }
}
</style>
