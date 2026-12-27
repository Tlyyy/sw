import type { AccountingResources } from "../../domain/accounting";
import type { Metric, Status } from "./engine";

export const metrics: Record<Metric, { title: string; unit: string }> = {
  silverWan: { title: "银子", unit: "万" },
  regularEggs: { title: "普通蛋", unit: "个" },
  dedicatedEggs: { title: "专用蛋", unit: "个" },
  innerShards: { title: "内丹碎片", unit: "片" },
  equivalent: { title: "银子 + 普通蛋估值", unit: "万" },
};

export const kinds = {
  income: "收入",
  expense: "支出",
  "transfer-in": "转入",
  "transfer-out": "转出",
  "adjustment-increase": "调增",
  "adjustment-decrease": "调减",
};
export const statuses: Record<Status, string> = {
  settled: "已核算",
  pending: "待核算",
  opening: "期初已含",
  void: "已撤销",
  draft: "草稿",
};

const numeral = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 4 });
export function fmt(value: number | null, signed = false) {
  if (value === null) return "—";
  return (signed && value > 0 ? "+" : "") + numeral.format(value);
}
export function tone(value: number | null) {
  return !value ? "" : value > 0 ? "positive" : "negative";
}
export function amounts(resources: AccountingResources) {
  const text = [];
  if (resources.silverWan) text.push(fmt(resources.silverWan) + " 万银子");
  if (resources.regularEggs) text.push("普通蛋 " + fmt(resources.regularEggs) + " 个");
  if (resources.dedicatedEggs) text.push("专用蛋 " + fmt(resources.dedicatedEggs) + " 个");
  if (resources.innerShards) text.push("内丹碎片 " + fmt(resources.innerShards) + " 片");
  return text.join("、") || "0";
}
export function clock(iso: string) {
  return new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(11, 19);
}
export function shortDay(date: string) {
  const [, m, d] = date.split("-");
  return Number(m) + "/" + Number(d);
}

type CsvRow = Array<string | number | null | undefined>;
export function csvText(rows: CsvRow[]) {
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((field) => {
            if (typeof field === "number") return String(field);
            const value = field ?? "";
            // Treat user-provided notes as text, including leading formula markers.
            const escaped = /^\s*[=+@-]/.test(value) ? "'" + value : value;
            return '"' + escaped.replaceAll('"', '""') + '"';
          })
          .join(","),
      )
      .join("\r\n")
  );
}

export function downloadCsv(name: string, rows: CsvRow[]) {
  const blob = new Blob([csvText(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "日常台账-" + name + ".csv";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
