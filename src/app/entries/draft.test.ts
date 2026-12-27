import { describe, expect, it } from "vitest";
import { entryTime, inventoryDraft, movementDraft, movements, stockDraft, stockSourceChanged } from "./draft";
import { updateInventory } from "../../domain/inventory";
import { parseEntries } from "../../persistence/state";
const date = "2025-01-01",
  at = date + "T05:30:00.189Z";
describe("盘点与流水", () => {
  it("盘点表单只跟踪所选账号的余额和独立截止时间，其他号和无关日期更新不影响保存", () => {
    const accounts = inventoryDraft();
    const prior = [{ effectiveDate: date, recordedAt: at, accounts }];
    const other = updateInventory(prior, date, [
      { id: "LG2", at: date + "T06:30:00Z", balance: { ...accounts.LG2, silverWan: 20 } },
    ]);
    const more = updateInventory(other, "2025-01-02", [
      { id: "FC", at: "2025-01-02T03:00:00Z", balance: { ...accounts.FC, regularEggs: 4 } },
    ]);
    expect(stockSourceChanged(prior, more, date, "FC")).toBe(false);
    expect(stockSourceChanged(prior, more, date, "LG2")).toBe(true);
    const timeOnly = updateInventory(more, date, [
      { id: "FC", at: date + "T05:30:00.190Z", balance: accounts.FC },
    ]);
    expect(stockSourceChanged(more, timeOnly, date, "FC")).toBe(true);
    expect(stockSourceChanged(more, timeOnly, "2025-01-02", "FC")).toBe(false);
  });

  it("沿用库存的来源被更正、删除或出现新记录时需要核对，未盘点账号互不影响", () => {
    const day = "2025-01-04";
    const balance = inventoryDraft().FC;
    const prior = updateInventory([], date, [{ id: "FC", at, balance }]);
    const changed = updateInventory(prior, date, [
      { id: "FC", at, balance: { ...balance, innerShardCount: null } },
    ]);
    const newer = updateInventory(prior, "2025-01-03", [{ id: "FC", at: "2025-01-03T00:00:00Z", balance }]);
    expect(stockSourceChanged(prior, changed, day, "FC")).toBe(true);
    expect(stockSourceChanged(prior, changed, date, "FC")).toBe(true);
    expect(stockSourceChanged(prior, newer, day, "FC")).toBe(true);
    expect(stockSourceChanged(prior, [], day, "FC")).toBe(true);
    expect(stockSourceChanged([], prior, date, "FC")).toBe(true);
    expect(stockSourceChanged([], prior, date, "MYT")).toBe(false);
  });

  it("新日期分别沿用各号最近实盘余额，改已有日期只选实盘账号，补录不带入未来数据", () => {
    const later = "2025-01-02";
    const empty = inventoryDraft();
    const start = updateInventory([], date, [
      { id: "FC", at, balance: { ...empty.FC, silverWan: 33, innerShardCount: null } },
    ]);
    const days = updateInventory(start, later, [
      { id: "LG2", at: later + "T04:30:00Z", balance: { ...empty.LG2, regularEggs: 22 } },
    ]);
    const draft = stockDraft(days, later);
    expect(draft.selected).toEqual(["LG2"]);
    expect(draft.times).toMatchObject({ FC: "", LG2: "12:30:00" });
    expect(draft.balances.FC).toMatchObject({ silverWan: 33, innerShardCount: null });
    expect(stockDraft(days, later, "PT").selected).toEqual(["PT"]);
    expect(stockDraft(days, date, "LG2").balances.LG2).toEqual(empty.LG2);
    const future = stockDraft(days, "2025-01-03");
    expect(future.balances.FC.silverWan).toBe(33);
    expect(future.balances.LG2.regularEggs).toBe(22);
    expect(future.times.LG2).toBe("");
    draft.balances.FC.silverWan = 0;
    expect(days[0].accounts.FC?.silverWan).toBe(33);
  });
  it("更正库存不改变截止毫秒，也不会直接写入原余额", () => {
    const original = { effectiveDate: date, recordedAt: at, accounts: inventoryDraft() };
    const copy = inventoryDraft(original);
    copy.FC.silverWan = 10;
    expect(original.accounts.FC.silverWan).toBe(0);
    expect(entryTime(date, "13:30:00", "2025-01-02", true, original)).toBe(at);
    expect(entryTime(date, "13:30", "2025-01-02", true, original)).toBe(at);
    expect(() => entryTime(date, "25:00", "2025-01-02", true)).toThrow("有效时间");
    expect(entryTime(date, "", "2025-01-02", true)).toBe(date + "T15:59:59.000Z");
  });
  it("拒绝空白、负数、小数物品和同账号转账", () => {
    const draft = movementDraft("PT");
    expect(() => movements(draft, date, at)).toThrow("至少");
    draft.resource.silverWan = -1;
    expect(() => movements(draft, date, at)).toThrow("数量");
    draft.resource.silverWan = 2.55;
    draft.resource.regularEggs = 0.5;
    expect(() => movements(draft, date, at)).toThrow("数量");
    draft.type = "transfer";
    draft.resource.regularEggs = 1;
    draft.destination = "PT";
    expect(() => movements(draft, date, at)).toThrow("不同");
  });
  it("转账组一次创建，可通过保存校验并保留转出、转入双方", () => {
    const draft = movementDraft("MYT");
    draft.type = "transfer";
    draft.destination = "LG1";
    draft.resource.silverWan = 12.33;
    const rows = parseEntries(movements(draft, date, at));
    expect(rows).toHaveLength(2);
    expect(rows[0].groupId).toBe(rows[1].groupId);
    expect(rows.find((r) => r.accountId === "LG1")?.legs[0].kind).toBe("transfer-in");
  });
});
