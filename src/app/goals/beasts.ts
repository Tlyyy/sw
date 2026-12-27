import { taskDisplayType } from "../../domain/plans";
import { skillsNeedBook } from "../../domain/pets";
import type { AccountId, Catalog, InventoryBalance, PetView } from "../../domain/types";
import type { Book } from "../model";
import { amount, round, ratio } from "./figures";

interface BeastTask {
  id: string;
  accountId: AccountId;
  typeLabel: string;
  actionKey: string;
  actionLabel: string;
  kind: string;
  priceWan: number;
  eggCount: number;
  shardCount: number;
}

// The archive already applies historical progress and any newer corrections.
// Use those facts for permanent upgrades and the saved flags for consumables.
function beastTasks(pet: PetView, config: Catalog["beastConfig"], book: Book) {
  const pending: BeastTask[] = [];
  const completed: string[] = [];
  const type = pet.beastType;
  const cost = pet.beastCost;
  if (!type || !cost) return { pending, completed };
  // Updating the displayed role must never mark the independent shard task done.
  const needsInnerDan = type === "horse" && skillsNeedBook(pet) && pet.skillCount <= 4;
  const typeLabel = taskDisplayType(pet).label;
  for (const action of config.taskActionOrder) {
    const id = `${pet.accountId}:${type}:${action.key}`;
    const override = book.settings.overrides[id];
    // A completed optional task stays in the history even after the skill
    // sheet is updated and no longer generates an estimate for it.
    if (action.kind !== "确认" && override?.done) {
      completed.push(action.label);
      continue;
    }
    const rule =
      cost.missing.find((r) => r.key === action.sourceKey) ??
      cost.estimates.find((r) => r.key === action.sourceKey);
    const shardCount = action.key === "innerDan" && needsInnerDan ? config.innerShardRequirement : 0;
    if (!rule && !shardCount) {
      if (config.costRules.some((r) => r.key === action.sourceKey && (!r.appliesTo || type === "horse")))
        completed.push(action.label);
      continue;
    }
    const eggCount = rule?.eggCount ?? 0;
    const base = eggCount ? eggCount * book.settings.settings.eggPriceWan : (rule?.priceWan ?? 0);
    pending.push({
      id,
      accountId: pet.accountId,
      typeLabel,
      actionKey: action.key,
      actionLabel: action.label,
      kind: action.kind,
      eggCount,
      shardCount,
      priceWan: shardCount ? 0 : (override?.priceWan ?? base),
    });
  }
  if (!pending.some((task) => task.actionKey === "book"))
    pending.sort((a, b) => Number(a.actionKey === "talisman") - Number(b.actionKey === "talisman"));
  return { pending, completed };
}

const paid = (book: Book, task: BeastTask) =>
  book.entries
    .filter(
      (e) =>
        e.taskId === task.id && e.accountId === task.accountId && (!e.status || e.status === "confirmed"),
    )
    .flatMap((e) => e.legs)
    .reduce((sum, leg) => sum + (leg.kind === "expense" ? leg.resources.silverWan : 0), 0);

function taskGoal(book: Book, task: BeastTask, pet: PetView, balance?: InventoryBalance) {
  const spent = paid(book, task);
  const progress = task.actionKey === "talisman" ? spent : 0;
  const wan = task.eggCount ? 0 : Math.max(0, round(task.priceWan - progress));
  const dedicatedEggs = Math.min(task.eggCount, Math.max(0, Math.floor(balance?.dedicatedEggs ?? 0)));
  const regularEggs = Math.min(
    task.eggCount - dedicatedEggs,
    Math.max(0, Math.floor(balance?.regularEggs ?? 0)),
  );
  const split = { dedicatedEggs, regularEggs };
  const buy = task.eggCount - split.dedicatedEggs - split.regularEggs;
  const eggPrice = book.settings.settings.eggPriceWan;
  const need = round(wan + buy * eggPrice);
  const ready = Boolean(
    balance &&
    (!buy || eggPrice > 0) &&
    (!task.shardCount || task.shardCount <= (balance.innerShardCount ?? 0)) &&
    need <= balance.silverWan &&
    (task.kind !== "预估" || wan > 0),
  );
  const detail = task.shardCount
    ? `${task.shardCount} 片内丹`
    : task.eggCount
      ? `${task.eggCount} 个蛋${balance && buy ? ` · 补购 ${buy} 个${eggPrice ? `约 ${amount(need)} 万` : "，待定价"}` : ""}`
      : task.kind === "预估"
        ? wan
          ? `预计还需 ${amount(wan)} 万`
          : "已达预算，花费待定"
        : `${amount(wan)} 万`;
  return {
    task,
    pet,
    spent,
    split,
    buy,
    wan,
    ready,
    detail,
    label: `${task.typeLabel} · ${task.actionLabel}`,
  };
}
export type BeastGoal = ReturnType<typeof taskGoal>;

export function beastPlan(
  book: Book,
  pet: PetView,
  config: Catalog["beastConfig"],
  balance?: InventoryBalance,
) {
  const { pending: missing, completed } = beastTasks(pet, config, book);
  const pending = missing.map((task) => taskGoal(book, task, pet, balance));
  const done = completed.length;
  const stages = done + pending.length;
  return { pet, pending, completed, stages, done, percent: ratio(done, stages) };
}
