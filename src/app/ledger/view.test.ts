import { computed, createSSRApp, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { describe, expect, it, vi } from "vitest";
import { contextKey } from "../context";
import { blankBook, type Book } from "../model";
import { accountIds, type InventorySnapshot } from "../../domain/types";
import { clock, csvText, fmt } from "./display";
import Index from "./Index.vue";

function render(book: Book, focus = "") {
  const app = createSSRApp(Index);
  app.provide(contextKey, {
    book: computed(() => book),
    focus: ref(focus),
    today: computed(() => "2026-12-22"),
    record: vi.fn(),
    go: vi.fn(),
    toast: vi.fn(),
    commit: vi.fn(),
    inventory: vi.fn(),
    voidEntry: vi.fn(),
  });
  return renderToString(app);
}

describe("收支账本展示与导出", () => {
  it("shows missing observations and a direct inventory action", async () => {
    const html = await render(blankBook());
    expect(html).toContain("暂无库存记录");
    expect(html).toContain("首次盘点");
    expect(html).not.toContain("核算依据");
    expect(html).toContain("暂无单日数据");
    expect(fmt(null)).toBe("—");
    expect(fmt(0)).toBe("0");
  });

  it("uses the same results for the trend and a selected account", async () => {
    const book = blankBook();
    for (const day of ["2026-12-21", "2026-12-22"]) {
      const accounts = Object.fromEntries(
        accountIds.map((id) => [
          id,
          {
            silverWan: day === "2026-12-21" ? 6 : 17,
            dedicatedEggs: 0,
            regularEggs: 0,
            innerShardCount: 0,
          },
        ]),
      ) as InventorySnapshot["accounts"];
      book.snapshots.push({ effectiveDate: day, recordedAt: day + "T10:00:00Z", accounts });
    }
    const html = await render(book, "LG1");
    expect(html).toContain("LG1 · 已核算 1 天");
    expect(html).toContain("所得 +11 万");
    expect(html).toContain("+55");
    expect(clock("2026-12-21T10:00:00Z")).toBe("18:00:00");
  });

  it("escapes imported notes and spreadsheet formulas without changing negative numbers", () => {
    const text = csvText([
      ["备注", "净变"],
      ['花了 "两万",\n记账', -2],
      [" =SUM(1)", null],
    ]);
    expect(text).toBe('\uFEFF"备注","净变"\r\n"花了 ""两万"",\n记账",-2\r\n"\' =SUM(1)",""');
  });
});
