import { catalog } from "../../data/catalog";
import { equipment as originals } from "../../data/source/catalog.json";
import type { AccountId, EquipmentAsset } from "../../domain/types";
import { currentCatalog, type Book } from "../model";
import { equipmentProgress, gemProgress } from "./gems";
import { shiftDay } from "../ledger/engine";
import { ratio } from "./figures";

const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;
const captures = new Map(catalog.evidence.map((shot) => [shot.id, shot.capturedAt]));
const firstDate = captures.get(originals[0].evidenceId)!;
const baseDate = captures.get(catalog.equipment[0].evidenceId)!;
const originalGems = new Map(originals.map((row) => [row.id, row.gem]));
const owners = new Map(catalog.equipment.map((row) => [row.id, row.accountId]));
type Records = Pick<Book, "changes">;
export const minForecastDays = 30;

// Calendar shortcuts keep the day of the month, clamping to the last day of a shorter month.
function addMonths(date: string, months: number) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months + 1, 0);
  d.setUTCDate(Math.min(day, d.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

export function forecastDates(from: string) {
  return { month: shiftDay(from, 30), half: addMonths(from, 6), year: addMonths(from, 12) };
}

export function validForecastDate(from: string, date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date > from &&
    Number.isFinite(Date.parse(date)) && shiftDay(date, 0) === date;
}

export function gemPeriods(book: Records, account: AccountId, today: string) {
  const dates = new Set([firstDate, baseDate]);
  for (const { date, assetId, voidedAt, equipment } of book.changes) {
    if (voidedAt || !equipment?.gem || owners.get(assetId) !== account) continue;
    if (date > baseDate && date <= today) dates.add(date);
  }
  const days = [...dates].sort().reverse();
  const span = (from: string, to: string) => ({ from, to, days: daysBetween(from, to) });
  const periods = days.slice(1).map((day, i) => span(day, days[i]));
  // Keep a usable comparison when a new edit is only days after the previous one.
  if (periods[0].days < minForecastDays && days.length > 2) {
    const start = days.find((day) => daysBetween(day, days[0]) >= minForecastDays) ?? firstDate;
    periods.unshift(span(start, days[0]));
  }
  return periods;
}

type Period = ReturnType<typeof gemPeriods>[number];

function snapshot(book: Records, account: AccountId, day: string) {
  const data =
    day === firstDate
      ? catalog
      : currentCatalog({
          changes: book.changes.filter((row) => owners.get(row.assetId) === account && row.date <= day),
        });
  const equipment = data.equipment.filter((item) => item.accountId === account);
  return {
    ...data,
    equipment:
      day === firstDate ? equipment.map((row) => ({ ...row, gem: originalGems.get(row.id)! })) : equipment,
  };
}

function known(item: EquipmentAsset) {
  return item.gem.level === catalog.gemUpgradeSteps.at(-1)?.to || item.gem.progress?.current != null;
}

const maxStones = catalog.gemUpgradeSteps.reduce((sum, step) => sum + step.cost, 0);

function growth(rows: { added: number | null; current: number }[], days: number, horizon: number) {
  let total = 0;
  let capacity = 0;
  for (const row of rows) {
    if (row.added === null) return { total: null, daily: null, estimate: null };
    total += row.added;
    capacity += Math.max(0, maxStones - row.current);
  }
  const daily = total / days;
  const estimate = daily > 0 && horizon > 0 ? Math.min(capacity, Math.round(daily * horizon)) : null;
  return { total, daily, estimate };
}

export function gemTrend(
  book: Records, account: AccountId, period: Period, target: string,
  forecastDate = forecastDates(period.to).half,
) {
  const dates = forecastDates(period.to);
  const horizon = period.days >= minForecastDays && validForecastDate(period.to, forecastDate)
    ? daysBetween(period.to, forecastDate) : 0;
  const forecastLabel = forecastDate === dates.half ? "半年后"
    : forecastDate === dates.year ? "一年后"
    : forecastDate === dates.month ? "30 天后" : forecastDate.replaceAll("-", "/");
  const columns = !horizon ? [] : forecastDate === dates.half || forecastDate === dates.year
    ? [{ date: dates.half, label: "半年后" }, { date: dates.year, label: "一年后" }]
    : [{ date: forecastDate, label: forecastLabel }];
  const selectedIndex = columns.findIndex((col) => col.date === forecastDate);
  const level = target === "next" ? catalog.gemUpgradeSteps.at(-1)!.to : target;
  const before = equipmentProgress(snapshot(book, account, period.from), level);
  const after = equipmentProgress(snapshot(book, account, period.to), level);
  const previous = new Map(before.map((row) => [row.item.id, row]));
  const pieces = after.map((row) => {
    const prior = previous.get(row.item.id)!;
    const comparable = known(prior.item) && known(row.item) && prior.item.gem.name === row.item.gem.name;
    const added = comparable ? row.current - prior.current : null;
    const daily = added === null ? null : added / period.days;
    const gap = known(row.item) ? (target === "next" ? row.stepGap : row.gap) : null;
    const goal = target === "next" ? row.step : target;
    // Keep the exact per-slot rate until the last step. A fraction of a stone cannot unlock a level.
    const canProject = period.days >= minForecastDays && added !== null && added > 0;
    const eta = canProject && gap && goal ? Math.ceil((gap * period.days) / added) : null;
    const projections = columns.map(({ date }) => {
      if (!canProject) return null;
      const days = daysBetween(period.to, date);
      const gain = Math.min(maxStones - row.current, Math.floor((added * days) / period.days));
      return gain > 0 ? gemProgress(catalog, row.item, gain) : row.item.gem;
    });
    const projected = projections[selectedIndex] ?? null;
    const step = catalog.gemUpgradeSteps.find((s) => s.to === row.step);
    const percent = gap === null ? null : target === "next" && step ? ratio(step.cost - gap, step.cost) : row.percent;
    return { item: row.item, prior: prior.item.gem, current: row.current, projections, projected, added, daily, gap, goal, eta, percent };
  });
  const groups = new Map<string, typeof pieces>();
  const replaced = new Set<string>();
  for (const piece of pieces) {
    const name = piece.item.gem.name;
    if (piece.prior.name !== name) replaced.add(piece.prior.name);
    const group = groups.get(name) ?? [];
    group.push(piece);
    groups.set(name, group);
  }
  // A swap makes both types incomparable, even if another slot still uses the old type.
  const types = Array.from(groups, ([name, rows]) => {
    const summary = replaced.has(name)
      ? { total: null, daily: null, estimate: null }
      : growth(rows, period.days, horizon);
    return { name, rows, ...summary };
  }).sort((a, b) => (b.total ?? -Infinity) - (a.total ?? -Infinity));
  const fastest = pieces.filter((row) => row.eta !== null).sort((a, b) => a.eta! - b.eta!)[0];
  return { period, forecastDate, forecastLabel, horizon, columns, pieces, types, fastest, ...growth(pieces, period.days, horizon) };
}
