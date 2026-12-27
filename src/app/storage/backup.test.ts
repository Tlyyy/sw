import { describe, expect, it } from "vitest";
import { instantWorkspaceId } from "../../../instant.config";
import { deriveCapability, deriveRootKey, encryptWorkspace, hashWorkspaceContent } from "../../sync/crypto";
import { pack, seal, sealedRecord, unseal, unpack } from "./backup";
import { blankBook, type Book } from "../model";
import { updateInventory } from "../../domain/inventory";

const date = "2026-07-20";
const at = date + "T03:00:00Z";
const balance = { dedicatedEggs: 1, regularEggs: 2, silverWan: 8, innerShardCount: 3 };

function populated(): Book {
  const book = blankBook();
  book.snapshots.push({
    effectiveDate: date,
    recordedAt: at,
    accounts: { FC: balance, LG1: balance, LG2: balance, PT: balance, MYT: balance },
  });
  book.entries.push({
    id: "expense-1",
    accountId: "FC",
    effectiveDate: date,
    occurredAt: at,
    recordedAt: at,
    legs: [
      { kind: "expense", resources: { dedicatedEggs: 0, regularEggs: 0, innerShards: 0, silverWan: 3 } },
    ],
    note: "修理",
    status: "confirmed",
  });
  book.forecast = "manual";
  book.settings.gemPlan = { targetLevel: "14", weeklyIncomeWan: 19 };
  book.changes.push({ id: "c1", assetId: "FC:pet:01", date, at, label: "更正", pet: { level: 138 } });
  return book;
}

describe("整本备份", () => {
  it("完整保留旧批次、单号时刻和有缺盘的日期", async () => {
    const book = populated();
    book.snapshots = updateInventory(book.snapshots, "2026-07-21", [
      { id: "LG2", balance, at: "2026-07-21T03:00:00.101Z" },
      { id: "FC", balance, at: "2026-07-21T01:30:00.045Z" },
    ]);
    const restored = await unpack(JSON.parse(JSON.stringify(await pack(book))));
    expect(restored.snapshots).toEqual(book.snapshots);
    expect(restored.snapshots[1].accounts.PT).toBeUndefined();
    expect(restored.snapshots[0].accountTimes).toBeUndefined();
  });
  it("导出后可完整恢复，现有 v3 附件不影响新账本", async () => {
    const book = populated();
    const withAttachments = {
      ...book,
      publish: { draft: "模拟存档" },
      sources: [{ at, origin: "本机", raw: "原文" }],
      unassigned: [],
      ui: { ...book.ui, version: 2, accountScope: "ALL" },
      settings: { ...book.settings, taskCompletions: [], silverExpenses: [] },
    };
    for (const original of [book, withAttachments]) {
      const restored = await unpack(JSON.parse(JSON.stringify(await pack(original))));
      expect(restored).toEqual(original);
    }
    expect(blankBook()).not.toHaveProperty("publish");
  });

  it("拒绝库存片段、旧版工作区、未知版本与损坏文件", async () => {
    const backup = await pack(populated());
    for (const invalid of [
      { version: 2, snapshots: backup.book.snapshots },
      { format: "sw-workspace-backup", version: 2 },
      { ...backup, version: 4 },
      { ...backup, digest: "" },
    ])
      await expect(unpack(invalid)).rejects.toThrow(/版本/);
    backup.book.entries = [];
    await expect(unpack(backup)).rejects.toThrow("校验");
    const broken = { ...backup.book, ui: {} };
    await expect(
      unpack({ ...backup, book: broken, digest: await hashWorkspaceContent(broken) }),
    ).rejects.toThrow();
  });

  it("重复盘点和无效资产不能导出", async () => {
    const book = populated();
    await expect(pack({ ...book, snapshots: [...book.snapshots, ...book.snapshots] })).rejects.toThrow(
      /同一天/,
    );
    book.changes[0].assetId = "invalid";
    await expect(pack(book)).rejects.toThrow(/资产变化/);
  });

  it("云端密文备份可本机解密，不附访问凭据，拒绝工作区不符的文件", async () => {
    const key = await deriveRootKey("fixture-only");
    const meta = {
      capability: await deriveCapability(key),
      cryptoVersion: 2,
      payloadVersion: 1,
      revision: 5,
      mutationId: crypto.randomUUID(),
      writerId: crypto.randomUUID(),
      updatedAt: Date.now(),
    };
    const original = await pack(populated());
    const record = { id: instantWorkspaceId, ...meta, ...(await encryptWorkspace(key, original, meta)) };
    const raw = seal(record);
    expect(raw).not.toContain(meta.capability);
    expect(raw).not.toContain("修理");
    const file = JSON.parse(raw);
    const encrypted = sealedRecord(file)!;
    expect(await unpack(await unseal(encrypted, key))).toEqual(original.book);
    await expect(unseal(encrypted, await deriveRootKey("wrong-fixture"))).rejects.toThrow("无法解密");
    expect(() => sealedRecord({ ...file, kind: "original" })).toThrow(/版本/);
    file.record.id = "invalid";
    expect(() => sealedRecord(file)).toThrow(/工作区/);
  });
});
