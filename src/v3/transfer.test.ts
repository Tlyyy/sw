import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { instantWorkspaceId } from "../../instant.config";
import { createWorkspaceBackup } from "../persistence/state";
import { deriveCapability, deriveRootKey, encryptWorkspace } from "../sync/crypto";
import type { CloudWorkspace } from "../sync/types";
import { identity } from "./cloud";
import { blankBook } from "./model";
import { pack, unpack } from "./migrate";
import { backupAndImport, seal, unseal } from "./transfer";
import type { Revision, Vault } from "./vault";

const database = vi.hoisted(() => ({ queryOnce: vi.fn(), transact: vi.fn() }));
vi.mock("../sync/instant", () => ({ getSyncDatabase: () => database, resetSyncDatabase: vi.fn() }));

const password = "fixture-archive-only";
const batch = "synthetic-archive";
const at = "2026-08-16T04:00:00.000Z";

function memoryVault(id = 0) {
  let local: Revision = { id, label: "本机", at, book: blankBook() };
  const read = vi.fn<Vault["read"]>(async () => structuredClone(local));
  const save = vi.fn<Vault["save"]>(async (base, label, book, remote) => {
    if (base !== local.id) throw new Error("本机版本已变化");
    local = { id: base + 1, at, label, book: structuredClone(book), remote };
    return structuredClone(local);
  });
  return { read, save, list: vi.fn(), close: vi.fn() } satisfies Vault;
}

async function receipt(raw: string, id = batch) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  const sha = Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, "0")).join("");
  return new Response(raw, { headers: { "X-Batch": id, "X-SHA256": sha } });
}

describe("isolated cloud backup and migration", async () => {
  const key = await deriveRootKey(password);
  const metadata = {
    capability: await deriveCapability(key),
    cryptoVersion: 2,
    payloadVersion: 1,
    revision: 17,
    mutationId: crypto.randomUUID(),
    writerId: crypto.randomUUID(),
    updatedAt: Date.parse(at),
  };
  const { settings, publish, ui } = blankBook();
  const balance = { dedicatedEggs: 1, regularEggs: 2, innerShardCount: 3, silverWan: 4 };
  const original = createWorkspaceBackup(
    {
      inventory: {
        version: 2,
        snapshots: [
          {
            effectiveDate: "2026-08-16",
            recordedAt: at,
            accounts: { FC: balance, LG1: balance, PT: balance, LG2: balance, MYT: balance },
          },
        ],
      },
      settings: {
        ...settings,
        silverExpenses: [
          {
            id: "fixture-expense",
            effectiveDate: "2026-08-16",
            recordedAt: at,
            accountId: "FC",
            note: "样本支出",
            amountWan: 3,
          },
        ],
      },
      publish: { ...publish, draft: "仅测试的模拟旧草稿" },
      ui,
    },
    () => new Date(at),
  );
  async function record(payload: unknown, meta = metadata): Promise<CloudWorkspace> {
    return { id: instantWorkspaceId, ...meta, ...(await encryptWorkspace(key, payload, meta)) };
  }
  const initial = await record(original);
  const post = vi.fn(async (url: string, options: RequestInit) => {
    expect(url).toBe("/__archive");
    expect(options.method).toBe("POST");
    expect(new Headers(options.headers).get("X-Wanxiang-Backup")).toBe("1");
    return receipt(String(options.body));
  });
  const sent = () => post.mock.calls.map(([, options]) => String(options.body));
  const remote = (row: CloudWorkspace) => ({ data: { workspaces: [row] } });
  const run = (db: Vault) => backupAndImport(password, db, vi.fn());

  beforeEach(() => {
    post.mockClear();
    vi.stubGlobal("fetch", post);
    database.queryOnce.mockReset().mockResolvedValue(remote(initial));
    database.transact.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    expect(database.transact).not.toHaveBeenCalled();
  });

  it("preserves original ciphertext exactly and independently restores both files without disclosing access", async () => {
    const db = memoryVault();
    const result = await run(db);
    const [first, second, summary] = sent();
    expect(sent()).toHaveLength(3);
    for (const body of sent()) {
      expect(body).not.toContain("capability");
      expect(body).not.toContain(metadata.capability);
      expect(body).not.toContain(password);
      expect(body).not.toContain(original.publish.draft);
    }
    const { capability: _access, ...publicRecord } = initial;
    expect(JSON.parse(first)).toMatchObject({ kind: "original", record: publicRecord });
    expect(JSON.parse(second).kind).toBe("v3");
    expect(JSON.parse(second).record.ciphertext).not.toBe(initial.ciphertext);
    expect(await unseal(first, key)).toBe(JSON.stringify(original));
    const migrated = await unpack(await unseal(second, key), "恢复校验");
    expect(migrated.snapshots).toEqual(original.inventory.snapshots);
    expect(migrated.entries[0].legs[0].resources.silverWan).toBe(3);
    expect(migrated.sources[0].raw).toBe(JSON.stringify(original));
    expect(migrated.publish).toEqual(original.publish);
    expect(JSON.parse(summary)).toMatchObject({ revision: 17, inventoryDays: 1, movements: 1 });
    expect(post.mock.calls.slice(1).map(([, init]) => new Headers(init.headers).get("X-Batch"))).toEqual([
      batch,
      batch,
    ]);
    expect(database.queryOnce).toHaveBeenCalledTimes(2);
    expect(db.save).toHaveBeenCalledWith(0, expect.any(String), migrated, identity(initial));
    expect((await db.read()).book).toEqual(migrated);
    expect(result.applied).toBe(true);
    expect(result.receiptSaved).toBe(true);
  });

  it("reports a missing receipt separately after a verified local import", async () => {
    const db = memoryVault();
    post
      .mockImplementationOnce(async (_, options) => receipt(String(options.body)))
      .mockImplementationOnce(async (_, options) => receipt(String(options.body)))
      .mockResolvedValueOnce(new Response("", { status: 503 }));
    const result = await run(db);
    expect(result).toMatchObject({ applied: true, receiptSaved: false });
    expect(db.save).toHaveBeenCalledTimes(1);
    expect((await db.read()).book).toEqual(result.copy.book);
  });

  it("stops if another local tab commits before the migration can append its first revision", async () => {
    const db = memoryVault();
    db.save.mockRejectedValueOnce(new Error("本机版本已变化"));
    await expect(run(db)).rejects.toThrow(/本机版本已变化/);
    expect(post).toHaveBeenCalledTimes(2);
    expect((await db.read()).id).toBe(0);
  });

  it("does not accept an unrelated workspace or mismatched password", async () => {
    const raw = seal(initial, "original");
    const foreign = JSON.parse(raw);
    foreign.record.id = crypto.randomUUID();
    await expect(unseal(JSON.stringify(foreign), key)).rejects.toThrow(/工作区/);
    await expect(unseal(raw, await deriveRootKey("another-fixture"))).rejects.toThrow(/解密/);
  });

  it.each(["拒绝归档", "摘要错误", "回读内容错误", "批次错误"])(
    "does not apply a failed disk receipt · %s",
    async (issue) => {
      const db = memoryVault();
      if (issue === "拒绝归档") post.mockResolvedValueOnce(new Response("", { status: 500 }));
      if (issue === "摘要错误")
        post.mockImplementationOnce(
          async (_, options) =>
            new Response(String(options.body), { headers: { "X-Batch": batch, "X-SHA256": "not-a-receipt" } }),
        );
      if (issue === "回读内容错误")
        post.mockImplementationOnce(async (_, options) => receipt(String(options.body) + " "));
      if (issue === "批次错误")
        post
          .mockImplementationOnce(async (_, options) => receipt(String(options.body)))
          .mockImplementationOnce(async (_, options) => receipt(String(options.body), "another-batch"));
      await expect(run(db)).rejects.toThrow(/磁盘/);
      expect(db.save).not.toHaveBeenCalled();
    },
  );

  it.each(["renumbered", "replaced"])(
    "stops before committing if the cloud copy has changed · %s",
    async (mode) => {
      const db = memoryVault();
      const replacement = await record(original, mode === "renumbered" ? { ...metadata, revision: 18 } : metadata);
      database.queryOnce.mockResolvedValueOnce(remote(initial)).mockResolvedValueOnce(remote(replacement));
      await expect(run(db)).rejects.toThrow(/已变化/);
      expect(post).toHaveBeenCalledTimes(2);
      expect(db.save).not.toHaveBeenCalled();
    },
  );

  it("validates v3 backups without overwriting a previously saved local book", async () => {
    const db = memoryVault(8);
    const local = await db.read();
    const cloud = blankBook();
    cloud.publish.draft = "云端模拟新版";
    database.queryOnce.mockResolvedValue(remote(await record(await pack(cloud))));
    const result = await run(db);
    expect(result.applied).toBe(false);
    expect(result.copy.legacy).toBe(false);
    expect(result.copy.book).toEqual(cloud);
    expect(await db.read()).toEqual(local);
    expect(db.save).not.toHaveBeenCalled();
  });
});
