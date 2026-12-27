import { describe, it, expect, vi, beforeEach } from "vitest";
import { instantWorkspaceId } from "../../../instant.config";
import { deriveCapability, deriveRootKey, decryptWorkspace, encryptWorkspace } from "../../sync/crypto";
import { recordMetadata, type CloudWorkspace } from "../../sync/types";
import { blankBook } from "../model";
import { pack } from "./backup";
import { fetchCopy, identity, publishCopy } from "./cloud";

const { database, reset } = vi.hoisted(() => ({
  database: {
    queryOnce: vi.fn(),
    tx: { workspaces: {} as Record<string, { ruleParams: () => { update: (value: unknown) => unknown } }> },
    transact: vi.fn(),
  },
  reset: vi.fn(),
}));
vi.mock("../../sync/instant", () => ({ getSyncDatabase: () => database, resetSyncDatabase: reset }));

describe("authenticated cloud handoff with an in-memory server", async () => {
  const key = await deriveRootKey("fixture-only");
  const capability = await deriveCapability(key);
  const original = await pack(blankBook());
  let row: CloudWorkspace;
  let authenticated: boolean;
  beforeEach(async () => {
    vi.clearAllMocks();
    authenticated = false;
    reset.mockImplementation(() => {
      authenticated = false;
    });
    const meta = {
      cryptoVersion: 2,
      payloadVersion: 1,
      revision: 5,
      updatedAt: Date.now(),
      capability,
      writerId: crypto.randomUUID(),
      mutationId: crypto.randomUUID(),
    };
    row = { id: instantWorkspaceId, ...meta, ...(await encryptWorkspace(key, original, meta)) };
    database.queryOnce.mockImplementation(async () => {
      authenticated = true;
      return { data: { workspaces: [row] } };
    });
    database.tx.workspaces[instantWorkspaceId] = { ruleParams: () => ({ update: (v) => v }) };
    database.transact.mockImplementation(async (patch) => {
      if (!authenticated) return { status: "enqueued" };
      row = { ...row, ...patch };
      return { status: "synced" };
    });
  });
  it("reads without writing and confirms an encrypted round trip", async () => {
    const copy = await fetchCopy(key);
    expect(database.transact).not.toHaveBeenCalled();
    expect(copy.book).toEqual(original.book);
    expect(authenticated).toBe(false);
    copy.book.forecast = "manual";
    const after = await publishCopy(key, identity(copy.record), copy.book);
    expect(database.transact).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(row)).not.toContain("manual");
    expect(row.revision).toBe(6);
    expect(after.book.forecast).toBe("manual");
    const payload = await decryptWorkspace(key, row, recordMetadata(row));
    expect(payload).toMatchObject({ digest: (await pack(after.book)).digest });
  });
  it("refuses incompatible cloud records without writing", async () => {
    const metadata = recordMetadata(row);
    const incompatible = { format: "sw-workspace-backup", version: 2 };
    row = { ...row, ...(await encryptWorkspace(key, incompatible, metadata)) };
    await expect(fetchCopy(key)).rejects.toThrow(/版本/);
    await expect(publishCopy(key, identity(row), blankBook())).rejects.toThrow(/版本/);
    expect(database.transact).not.toHaveBeenCalled();
    expect(authenticated).toBe(false);
  });
  it("keeps the preflight connection through the write and reconnects for the readback", async () => {
    const copy = await fetchCopy(key);
    vi.clearAllMocks();
    expect(authenticated).toBe(false);
    const after = await publishCopy(key, identity(copy.record), copy.book);
    expect(after.record.revision).toBe(copy.record.revision + 1);
    expect(database.queryOnce).toHaveBeenCalledTimes(2);
    expect(database.transact).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(2);
    const [preflight, readback] = database.queryOnce.mock.invocationCallOrder;
    const [write] = database.transact.mock.invocationCallOrder;
    const [disconnect, done] = reset.mock.invocationCallOrder;
    expect(preflight).toBeLessThan(write);
    expect(write).toBeLessThan(disconnect);
    expect(disconnect).toBeLessThan(readback);
    expect(readback).toBeLessThan(done);
    expect(authenticated).toBe(false);
  });
  it("rejects a readback at another revision even with the sent mutation and content", async () => {
    const copy = await fetchCopy(key);
    database.transact.mockImplementationOnce(async (patch) => {
      const written = { ...row, ...patch };
      const payload = await decryptWorkspace(key, written, recordMetadata(written));
      const meta = { ...recordMetadata(written), revision: written.revision + 1 };
      row = { id: instantWorkspaceId, ...meta, ...(await encryptWorkspace(key, payload, meta)) };
      return { status: "synced" };
    });
    await expect(publishCopy(key, identity(copy.record), copy.book)).rejects.toThrow(/校验不一致/);
    expect(authenticated).toBe(false);
  });
  it("refuses stale revisions before submitting changes", async () => {
    const copy = await fetchCopy(key);
    await expect(publishCopy(key, "stale", copy.book)).rejects.toThrow(/版本有变化/);
    expect(database.transact).not.toHaveBeenCalled();
    expect(authenticated).toBe(false);
  });
  it("does not send a prepared write after the local session changed", async () => {
    const copy = await fetchCopy(key);
    await expect(publishCopy(key, identity(row), copy.book, async () => {
      throw new Error("账本已锁定");
    })).rejects.toThrow("账本已锁定");
    expect(database.transact).not.toHaveBeenCalled();
    expect(authenticated).toBe(false);
  });
  it("does not acknowledge queued or unverified writes", async () => {
    const copy = await fetchCopy(key);
    database.transact.mockResolvedValueOnce({ status: "enqueued" });
    await expect(publishCopy(key, identity(row), copy.book)).rejects.toThrow(/尚未确认/);
    expect(authenticated).toBe(false);
    database.transact.mockResolvedValueOnce({ status: "synced" });
    await expect(publishCopy(key, identity(row), copy.book)).rejects.toThrow(/校验不一致/);
  });
});
