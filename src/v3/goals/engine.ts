import { buildPetViews } from "../../domain/pets";
import { taskDisplayType } from "../../domain/plans";
import { formatGemLevel, gemPlanTargetLevels, marketItems } from "../../domain/gems";
import type {
  AccountId,
  Catalog,
  EquipmentAsset,
  GemPriceHistoryEntry,
  InventoryBalance,
  PetView,
} from "../../domain/types";
import { available, reconcile, report, shiftDay } from "../ledger/engine";
import { currentCatalog, shanghai, type Book } from "../model";

export const amount = (v: number) => v.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
const round = (v: number) => Math.round(v * 10000) / 10000;
const ratio = (n: number, total: number) => (n >= total ? 100 : Math.min(99, Math.round((n / total) * 100)));

// Use the last confirmed quote on each Shanghai day. Repeated price checks
// on one day should not outweigh the rest of the month.
export function priceAverages(history: GemPriceHistoryEntry[], today: string) {
  const from = shiftDay(today, -29);
  const daily = new Map<string, GemPriceHistoryEntry>();
  for (const record of history) {
    const timestamp = Date.parse(record.capturedAt);
    if (!Number.isFinite(timestamp)) continue;
    const day = shanghai(new Date(timestamp)).slice(0, 10);
    if (day < from || day > today) continue;
    const prior = daily.get(day);
    if (!prior || timestamp >= Date.parse(prior.capturedAt)) daily.set(day, record);
  }
  const prices = new Map<string, number[]>();
  for (const record of daily.values()) {
    for (const { name, price } of record.items) {
      if (price > 0 && Number.isFinite(price)) {
        const samples = prices.get(name) ?? [];
        samples.push(price);
        prices.set(name, samples);
      }
    }
  }
  const averages = new Map<string, number>();
  for (const [name, samples] of prices) {
    if (samples.length >= 2) averages.set(name, samples.reduce((sum, n) => sum + n, 0) / samples.length);
  }
  return { days: daily.size, averages };
}

// The legacy 10★★ cumulative field is inconsistent with the two 512-stone
// upgrades. Sum the per-stage requirements, just like the equipment editor.
function stages(data: Catalog) {
  let total = 0;
  return data.gemUpgradeSteps.map((s) => {
    total += s.cost;
    return { to: s.to, total };
  });
}

export function equipmentTotal(data: Catalog, item: EquipmentAsset) {
  return (stages(data).find((s) => s.to === item.gem.level)?.total ?? 0) + (item.gem.progress?.current ?? 0);
}

export function gemProgress(data: Catalog, item: EquipmentAsset, count: number): EquipmentAsset["gem"] {
  const total = equipmentTotal(data, item) + count;
  const step = stages(data)
    .filter((s) => s.total <= total)
    .at(-1);
  const next = stages(data).find((s) => s.total > total);
  if (!step || !Number.isSafeInteger(count) || count <= 0 || (!next && total > step.total)) {
    throw new Error("请核对镶嵌数量，不能超过最高段位");
  }
  return {
    name: item.gem.name,
    level: step.to,
    effect: item.gem.level === step.to ? item.gem.effect : "待核对",
    progress: next
      ? {
          ...(item.gem.level === step.to ? item.gem.progress : {}),
          current: total - step.total,
          required: next.total - step.total,
          next: next.to,
        }
      : undefined,
  };
}

function equipmentGoals(data: Catalog, prices: Record<string, number>, target: string) {
  const steps = stages(data);
  const goal = steps.find((s) => s.to === target)!.total;
  return data.equipment.map((item) => {
    const current = equipmentTotal(data, item);
    const gap = Math.max(0, goal - current);
    const next = steps.find((s) => s.total > current);
    const stepGap = next ? Math.min(gap, next.total - current) : 0;
    const price = prices[item.gem.name];
    return {
      item,
      goal,
      current,
      gap,
      stepGap,
      step: next?.to,
      percent: ratio(current, goal),
      price,
      cost: (gap * price) / 10000,
      stepCost: (stepGap * price) / 10000,
    };
  });
}
export type GemGoal = ReturnType<typeof equipmentGoals>[number];

export interface Resources {
  beasts: number;
  gems: number;
  eggs: number;
  shards: number;
}
interface Rates {
  silver: number | null;
  eggs: number;
  shards: number;
  eggPrice: number;
}

// One balance and one weekly budget per account. Naturally earned eggs
// replace purchases. A milestone includes every preceding milestone's cost.
export function forecast(need: Resources, balance: InventoryBalance | undefined, weekly: Rates) {
  const unknown =
    !balance ||
    balance.silverWan < 0 ||
    balance.dedicatedEggs < 0 ||
    balance.regularEggs < 0 ||
    (balance.innerShardCount ?? 0) < 0;
  const eggs = unknown ? null : Math.max(0, need.eggs - balance.dedicatedEggs - balance.regularEggs);
  const shards =
    unknown || balance.innerShardCount === null ? null : Math.max(0, need.shards - balance.innerShardCount);
  const total =
    eggs === null || (eggs && !weekly.eggPrice) ? null : round(need.beasts + need.gems + eggs * weekly.eggPrice);
  const gap = total === null || unknown ? null : round(Math.max(0, total - balance.silverWan));
  const silver = Math.max(0, weekly.silver ?? 0);
  const toBuy = (n: number) => Math.max(0, (eggs ?? 0) - Math.floor(n * weekly.eggs));
  function beastDuration() {
    if (!need.beasts && !need.eggs && !need.shards) return 0;
    if (unknown || eggs === null || (shards === null && need.shards)) return null;
    const enough = (n: number) => {
      if (Math.floor(n * weekly.shards) < (shards ?? 0)) return false;
      const buy = toBuy(n);
      if (buy && !weekly.eggPrice) return false;
      return balance.silverWan + n * silver + 1e-7 >= need.beasts + buy * weekly.eggPrice;
    };
    if (enough(0)) return 0;
    if (
      (shards && !weekly.shards) ||
      (eggs && !weekly.eggs && !weekly.eggPrice) ||
      (!silver && balance.silverWan < need.beasts + (weekly.eggs ? 0 : eggs * weekly.eggPrice))
    )
      return null;
    let hi = 1,
      lo = 0;
    while (!enough(hi)) {
      hi *= 2;
      if (!Number.isSafeInteger(hi)) return null;
    }
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (enough(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  }
  const beastWeeks = beastDuration();
  // Once the beast goal is met, later egg drops cannot refund eggs already
  // bought. Only the unspent balance rolls forward to the equipment target.
  let weeks = beastWeeks;
  if (need.gems) {
    if (unknown || beastWeeks === null) weeks = null;
    else {
      const spent = need.beasts + toBuy(beastWeeks) * weekly.eggPrice;
      const remaining = round(need.gems + spent - balance.silverWan - silver * beastWeeks);
      weeks = remaining <= 0 ? beastWeeks : silver ? beastWeeks + Math.ceil(remaining / silver - 1e-9) : null;
    }
  }
  return { eggs, shards, total, gap, beastWeeks, weeks, unknown };
}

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
  const type = pet.beastType;
  const cost = pet.beastCost;
  if (!type || !cost) return { pending, stages: 0 };
  const pendingBook = pet.role.primary === "待打书";
  const typeLabel = taskDisplayType(pet).label;
  let stages = config.costRules.filter((r) => !r.appliesTo || type === "horse").length;
  for (const action of config.taskActionOrder) {
    const rule =
      cost.missing.find((r) => r.key === action.sourceKey) ??
      cost.estimates.find((r) => r.key === action.sourceKey);
    const shardCount =
      action.key === "innerDan" && type === "horse" && pendingBook && pet.skillCount <= 4
        ? config.innerShardRequirement
        : 0;
    if (!rule && !shardCount) continue;
    const id = `${pet.accountId}:${type}:${action.key}`;
    const override = book.settings.overrides[id];
    if (action.kind !== "确认") {
      stages++;
      if (override?.done) continue;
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
  if (!pendingBook)
    pending.sort((a, b) => Number(a.actionKey === "talisman") - Number(b.actionKey === "talisman"));
  return { pending, stages };
}

const paid = (book: Book, task: BeastTask) =>
  book.entries
    .filter(
      (e) => e.taskId === task.id && e.accountId === task.accountId && (!e.status || e.status === "confirmed"),
    )
    .flatMap((e) => e.legs)
    .reduce((sum, leg) => sum + (leg.kind === "expense" ? leg.resources.silverWan : 0), 0);

function taskGoal(book: Book, task: BeastTask, pet: PetView, balance?: InventoryBalance) {
  const spent = paid(book, task);
  const progress = task.actionKey === "talisman" ? spent : 0;
  const wan = task.eggCount ? 0 : Math.max(0, round(task.priceWan - progress));
  const dedicatedEggs = Math.min(task.eggCount, Math.max(0, Math.floor(balance?.dedicatedEggs ?? 0)));
  const regularEggs = Math.min(task.eggCount - dedicatedEggs, Math.max(0, Math.floor(balance?.regularEggs ?? 0)));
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

export function plan(book: Book, today: string, requestedTarget = book.settings.gemPlan.targetLevel) {
  const data = currentCatalog(book);
  const levels = gemPlanTargetLevels(data);
  const target = levels.includes(requestedTarget) ? requestedTarget : "13";
  const settings = book.settings.settings;
  const market = marketItems(data, book.settings.gemPriceOverrides);
  const prices = Object.fromEntries(market.map((row) => [row.name, row.price || row.basePrice]));
  const ledger = reconcile(book);
  const pets = buildPetViews({ ...data, pets: data.pets.filter((p) => p.beastType) });
  const gems = equipmentGoals(data, prices, target);
  const accounts = data.accounts.map(({ id: accountId }) => {
    const balance = available(book, today, accountId);
    const beasts = pets
      .filter((pet) => pet.accountId === accountId)
      .map((pet) => {
        const { pending: missing, stages } = beastTasks(pet, data.beastConfig, book);
        const pending = missing.map((task) => taskGoal(book, task, pet, balance));
        return {
          pet,
          pending,
          stages,
          done: stages - pending.length,
          percent: ratio(stages - pending.length, stages),
        };
      });
    const pending = beasts.flatMap((b) => b.pending);
    const items = gems.filter((g) => g.item.accountId === accountId);
    const need = pending.reduce<Resources>(
      (sum, g) => ({
        beasts: round(sum.beasts + g.wan),
        eggs: sum.eggs + g.task.eggCount,
        shards: sum.shards + g.task.shardCount,
        gems: sum.gems,
      }),
      { beasts: 0, eggs: 0, shards: 0, gems: round(items.reduce((sum, g) => sum + g.cost, 0)) },
    );
    const window = (days: number) => {
      const result = report(ledger, shiftDay(today, 1 - days), today, accountId);
      return {
        income: result.income,
        days: result.days,
        weekly:
          result.income === null || !result.days ? null : Math.max(0, round((result.income * 7) / result.days)),
      };
    };
    const rates = { "7": window(7), "30": window(30) };
    const weekly =
      book.forecast === "manual" ? book.settings.gemPlan.weeklyIncomeWan : rates[book.forecast].weekly;
    const estimate = forecast(need, balance, {
      silver: weekly,
      eggs: settings.weeklyDedicatedEggs + settings.weeklyRegularEggs,
      shards: settings.weeklyInnerShards,
      eggPrice: settings.eggPriceWan,
    });
    const beast = beasts.map((b) => b.pending[0]).find((g) => g?.ready);
    const gem = items.filter((g) => g.stepGap && g.stepCost > 0).sort((a, b) => a.stepCost - b.stepCost)[0];
    const next = estimate.unknown
      ? undefined
      : beast
        ? { accountId, label: beast.label, detail: beast.detail, goal: beast }
        : !pending.length && gem && gem.stepCost <= balance!.silverWan
          ? {
              accountId,
              label: `${gem.item.slot} · ${gem.item.gem.name}`,
              detail: `升至 ${formatGemLevel(gem.step!)} 约 ${amount(gem.stepCost)} 万`,
              goal: gem,
            }
          : undefined;
    return {
      accountId,
      need,
      estimate,
      balance,
      rates,
      weekly,
      beasts,
      items,
      next,
      stages: beasts.reduce((n, b) => n + b.stages, 0),
      done: beasts.reduce((n, b) => n + b.done, 0),
      gap: items.reduce((n, g) => n + g.gap, 0),
    };
  });
  const stages = accounts.reduce((n, a) => n + a.stages, 0);
  const done = accounts.reduce((n, a) => n + a.done, 0);
  const totals = (level: string) => {
    const rows = level === target ? gems : equipmentGoals(data, prices, level);
    const total = rows.reduce((n, g) => n + g.goal, 0);
    const gap = rows.reduce((n, g) => n + g.gap, 0);
    return {
      name: `宝石 ${formatGemLevel(level)}`,
      percent: ratio(total - gap, total),
      detail: `已达标 ${rows.filter((g) => !g.gap).length} / ${rows.length} 件`,
    };
  };
  const goals = [
    { name: "神兽毕业", percent: ratio(done, stages), detail: `已完成 ${done} / ${stages} 项` },
    totals("13"),
    totals("14"),
  ];
  const next = accounts.flatMap((row) => (row.next ? [row.next] : []));
  const saved = book.settings.gemPlan.targetLevel;
  return {
    data,
    levels,
    target,
    goals,
    market,
    next,
    accounts,
    saved: totals(levels.includes(saved) ? saved : "13"),
  };
}

export function overview(book: Book, today: string) {
  const { goals, next } = plan(book, today);
  return { goals, next: next.map(({ accountId, label, detail }) => ({ accountId, label, detail })) };
}
