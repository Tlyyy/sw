import { buildPetViews } from "../../domain/pets";
import { formatGemLevel, gemPlanTargetLevels, marketItems } from "../../domain/gems";
import { available, reconcile, report, shiftDay } from "../ledger/engine";
import { currentCatalog, type Book } from "../model";
import { beastPlan } from "./beasts";
import { equipmentGoals } from "./gems";
import { forecast, type Resources } from "./forecast";
import { amount, ratio, round } from "./figures";

export function plan(
  book: Book,
  today: string,
  requestedTarget = book.settings.gemPlan.targetLevel,
  ledger = reconcile(book),
) {
  const data = currentCatalog(book);
  const levels = gemPlanTargetLevels(data);
  const target = levels.includes(requestedTarget) ? requestedTarget : "13";
  const settings = book.settings.settings;
  const market = marketItems(data, book.settings.gemPriceOverrides);
  const prices = Object.fromEntries(market.map((row) => [row.name, row.price || row.basePrice]));
  const pets = buildPetViews(
    { ...data, pets: data.pets.filter((p) => p.beastType) },
    book.settings.overrides,
  );
  const gems = equipmentGoals(data, prices, target);
  const accounts = data.accounts.map(({ id: accountId }) => {
    const balance = available(book, today, accountId, ledger);
    const beasts = pets
      .filter((pet) => pet.accountId === accountId)
      .map((pet) => beastPlan(book, pet, data.beastConfig, balance));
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
          result.income === null || !result.days
            ? null
            : Math.max(0, round((result.income * 7) / result.days)),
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
      id: level,
      name: `宝石 ${formatGemLevel(level)}`,
      percent: ratio(total - gap, total),
      detail: `已达标 ${rows.filter((g) => !g.gap).length} / ${rows.length} 件`,
    };
  };
  const goals = [
    { id: "beast", name: "神兽毕业", percent: ratio(done, stages), detail: `已完成 ${done} / ${stages} 项` },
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

export type Planning = ReturnType<typeof plan>;
export type AccountPlan = Planning["accounts"][number];

export function progressOf(account: AccountPlan, kind: "beast" | "gem") {
  const total = kind === "beast" ? account.stages : account.items.reduce((sum, item) => sum + item.goal, 0);
  // Extra stones on a finished slot cannot be applied to another piece.
  const done = kind === "beast" ? account.done : total - account.gap;
  return { done, total, percent: ratio(done, total) };
}

export function overview(book: Book, today: string) {
  const { goals, next } = plan(book, today);
  return { goals, next: next.map(({ accountId, label, detail }) => ({ accountId, label, detail })) };
}
