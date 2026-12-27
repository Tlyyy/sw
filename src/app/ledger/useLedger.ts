import { computed, ref, watch } from "vue";
import { isDateKey } from "../../domain/inventory";
import type { AccountId } from "../../domain/types";
import { useBook } from "../context";
import { accountOf } from "../model";
import { movementRows, statementRows, stockRows } from "./csv";
import { downloadCsv } from "./display";
import { reconcile, type Metric } from "./engine";
import {
  filters,
  historyRows,
  movements,
  statement,
  views,
  type Filter,
  type Period,
  type View,
} from "./queries";

export function useLedger() {
  const { book, today, focus, toast } = useBook();
  const view = ref<View>("overview");
  const account = ref<AccountId>();
  const period = ref<Period>("week");
  const anchor = ref("");
  const metric = ref<Metric>("silverWan");
  const filter = ref(filters());

  const ledger = computed(() => reconcile(book.value));
  const summary = computed(() =>
    statement(ledger.value, {
      account: account.value,
      today: today.value,
      date: anchor.value || today.value,
      period: period.value,
      metric: metric.value,
      price: book.value.settings.settings.eggPriceWan,
    }),
  );
  const pending = computed(
    () =>
      ledger.value.rows.filter(
        (row) => row.status === "pending" && (!account.value || row.entry.accountId === account.value),
      ).length,
  );

  // Return a discriminated union so the list and its export cannot disagree.
  const records = computed(() => {
    if (view.value === "movements") {
      return { view: view.value, rows: movements(ledger.value, filter.value, account.value) } as const;
    }
    if (view.value === "history") {
      return { view: view.value, rows: historyRows(ledger.value, filter.value, account.value) } as const;
    }
  });

  const actionDay = computed(() => {
    const { from, to } = filter.value;
    if (view.value === "overview") return summary.value.date;
    return from && from === to && from <= today.value ? from : today.value;
  });
  function showView(next: View, query?: Partial<Filter>) {
    if (next !== view.value || query) filter.value = filters(query);
    view.value = next;
  }
  function pickDay(day: string) {
    showView("overview");
    period.value = "day";
    anchor.value = day;
  }
  watch(
    focus,
    (value) => {
      account.value = accountOf(value);
      if (value === "pending") return showView("movements", { status: "pending" });
      if (value === "entries") return showView("movements", {});
      if (value === "inventory") return showView("history", {});
      if (isDateKey(value) && value <= today.value) return pickDay(value);
      showView("overview");
      period.value = value === "day" || value === "month" ? value : "week";
      anchor.value = "";
    },
    { immediate: true },
  );

  function exportCsv() {
    const result = records.value;
    const scope = account.value || "五号";
    if (!result) {
      const s = summary.value;
      downloadCsv(["收支", scope, s.from, s.end].join("-"), statementRows(s));
      toast("已导出所选时段的收支与核算明细");
      return;
    }
    const { from, to, settledFrom, settledOn } = filter.value;
    const settlement = [settledFrom, settledOn].filter(Boolean).join("-");
    const range = from || to ? (from || "起始") + "-" + (to || "至今") : settlement || "全部日期";
    downloadCsv(
      [views[result.view], scope, range].join("-"),
      result.view === "movements" ? movementRows(result.rows) : stockRows(result.rows, account.value),
    );
    toast("已导出筛选结果");
  }

  return {
    view,
    account,
    period,
    anchor,
    metric,
    filter,
    ledger,
    summary,
    pending,
    records,
    actionDay,
    showView,
    pickDay,
    exportCsv,
  };
}
