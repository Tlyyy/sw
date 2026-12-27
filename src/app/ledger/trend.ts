import { accountIds, type AccountId } from "../../domain/types";
import { report, shiftDay, type Ledger, type Metric } from "./engine";

export function dailyTrend(
  ledger: Ledger,
  end: string,
  span: number,
  account: AccountId | undefined,
  metric: Metric,
  price: number,
) {
  const observed = new Map(
    ledger.snapshots
      .filter((s) => !account || s.accounts[account])
      .map((s) => [s.effectiveDate, account ? [account] : accountIds.filter((id) => s.accounts[id])]),
  );
  const first = observed.keys().next().value;
  return Array.from({ length: span }, (_, i) => {
    const date = shiftDay(end, i - span + 1);
    const { income, expense, crossing, included } = report(ledger, date, date, account, metric, price);
    const readings = observed.get(date) ?? [];
    const contributors = income === null ? readings : included.flatMap((pair) => pair.accounts);
    const scope = !account && contributors.length < accountIds.length ? contributors.join("、") : "";
    return {
      date,
      weekday: "日一二三四五六"[new Date(date).getUTCDay()],
      observed: readings.length > 0,
      opening: date === first,
      scope,
      gap: crossing.length > 0,
      income,
      expense: income === null && !expense ? null : expense,
    };
  });
}
export type Day = ReturnType<typeof dailyTrend>[number];

export function makePlot(data: Day[]) {
  const extrema = data.flatMap((day) => [day.income ?? 0, day.expense ?? 0]);
  const low = Math.min(0, ...extrema);
  const high = Math.max(0, ...extrema);
  const raw = (high - low) / 6 || 1;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((v) => v * unit >= raw) ?? 10) * unit;
  const bottom = Math.floor(low / step);
  const top = Math.ceil(high / step) || (bottom ? 0 : 1);
  const range = top - bottom;
  const ticks = Array.from({ length: range + 1 }, (_, i) => (top - i) * step);
  const y = (value: number) => (100 * (top - value / step)) / range;
  const x = (i: number) => (100 * i) / (data.length - 1);
  const baseline = y(0);

  function series(key: "income" | "expense") {
    // A missing reading starts a new path. Never interpolate across a gap.
    const segments: string[] = [];
    const fills: string[] = [];
    let first = 0;
    data.forEach((day, i) => {
      const value = day[key];
      if (value === null) return;
      const point = x(i) + "," + y(value);
      if (data[i - 1]?.[key] == null) {
        segments.push("M" + point);
        first = i;
      } else {
        segments[segments.length - 1] += " L" + point;
      }
      if (data[i + 1]?.[key] == null && first !== i) {
        fills.push(segments.at(-1) + " L" + x(i) + "," + baseline + " H" + x(first) + " Z");
      }
    });
    return { key, path: segments.join(" "), fill: fills.join(" ") };
  }
  return { ticks, x, y, series: [series("income"), series("expense")] };
}
