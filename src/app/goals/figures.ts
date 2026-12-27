const display = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
export const amount = display.format;
export function gemDuration(days: number | null) {
  if (days === null) return "—";
  if (days > 3650) return "超过 10 年";
  if (days > 365) return "约 " + (days / 365.25).toFixed(1) + " 年";
  return "约 " + days + " 天";
}

export const round = (v: number) => Math.round(v * 10000) / 10000;
export const ratio = (n: number, total: number) =>
  n >= total ? 100 : Math.min(99, Math.round((n / total) * 100));

export function duration(weeks: number | null, done: boolean) {
  if (done) return "已达标";
  if (weeks === null) return "待测算";
  return weeks ? amount(weeks) + " 周" : "资源已够";
}
