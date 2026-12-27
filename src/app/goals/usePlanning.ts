import { computed, ref, shallowRef, watch } from "vue";
import type { AccountId } from "../../domain/types";
import { useBook } from "../context";
import { accountOf } from "../model";
import { plan } from "./engine";
import type { GemGoal } from "./gems";
import type { Goal } from "./transactions";

// The open tab can be a trial target. Only the budget form changes the saved plan.
export function usePlanning() {
  const { book, today, focus, toast } = useBook();
  const selected = ref<AccountId>("FC");
  const tab = ref("beast");
  const pane = ref<"market" | "budget" | "gems" | "trend" | "">("");
  const action = shallowRef<Goal>();
  const petIndex = ref(0);
  const slotIndex = ref(0);
  const showingBeasts = computed(() => tab.value === "beast");
  const page = computed(() => plan(book.value, today.value, showingBeasts.value ? undefined : tab.value));
  const current = computed(() => page.value.accounts.find((row) => row.accountId === selected.value)!);
  const targets = computed(() => {
    const { goals, saved } = page.value;
    return goals.some((goal) => goal.id === saved.id) ? goals : [...goals, saved];
  });

  function inspect(id: AccountId) {
    selected.value = id;
    petIndex.value = 0;
    slotIndex.value = 0;
  }
  function upgrade(row: GemGoal) {
    slotIndex.value = current.value.items.findIndex((g) => g.item.id === row.item.id);
    if (row.gap) action.value = row;
    else if (row.step) {
      // Allow recording beyond a reached target without silently moving the goal.
      action.value = plan(book.value, today.value, row.step)
        .accounts.find((a) => a.accountId === row.item.accountId)
        ?.items.find((g) => g.item.id === row.item.id);
    } else toast("这件装备已达台账收录上限。");
  }
  function asset(id: string, settle: boolean) {
    for (const owner of page.value.accounts) {
      const pet = owner.beasts.findIndex((b) => b.pet.id === id);
      if (pet >= 0 && !settle) {
        inspect(owner.accountId);
        petIndex.value = pet;
        tab.value = "beast";
        return;
      }
      const slot = owner.items.findIndex((g) => g.item.id === id);
      if (slot < 0) continue;
      inspect(owner.accountId);
      slotIndex.value = slot;
      tab.value = page.value.target;
      if (settle) upgrade(owner.items[slot]);
      return;
    }
  }
  watch(
    focus,
    (key) => {
      if (!key) return;
      const id = accountOf(key);
      if (id) {
        inspect(id);
        tab.value = "beast";
      } else if (key === "gem-trend" || key.startsWith("gem-trend|")) {
        inspect(accountOf(key.split("|")[1]) ?? selected.value);
        tab.value = page.value.saved.id;
        pane.value = "trend";
      } else if (key === "gem" || key.startsWith("gem|")) {
        inspect(accountOf(key.slice(4)) ?? selected.value);
        tab.value = page.value.saved.id;
      } else if (key === "market") pane.value = "market";
      else if (targets.value.some((goal) => goal.id === key)) tab.value = key;
      else if (key.startsWith("upgrade|")) asset(key.slice("upgrade|".length), true);
      else asset(key, false);
      focus.value = "";
    },
    { immediate: true },
  );

  return {
    selected,
    tab,
    pane,
    action,
    petIndex,
    slotIndex,
    showingBeasts,
    page,
    current,
    targets,
    inspect,
    upgrade,
  };
}
