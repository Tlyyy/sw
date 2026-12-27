import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref, shallowRef } from "vue";
import { catalog } from "../../data/catalog";
import { blankBook, type Book } from "../model";
import { gemProgress } from "../goals/gems";
import { fetchCopy, identity, publishCopy, type CloudCopy } from "./cloud";
import { useAutoSync } from "./useAutoSync";
import { updateInventory } from "../../domain/inventory";
import { pendingStock, resolveReading } from "./stockSync";
import type { Revision, SyncState, Vault } from "./vault";

vi.mock("vue", async (load) => ({
  ...(await load<typeof import("vue")>()),
  onMounted: vi.fn(),
  onBeforeUnmount: vi.fn(),
}));
vi.mock("./cloud", () => ({
  fetchCopy: vi.fn(),
  publishCopy: vi.fn(),
  identity: (record: { revision: number }) => String(record.revision),
}));

function edit(id: string, amount: number) {
  const item = catalog.equipment[0];
  return {
    id,
    assetId: item.id,
    label: "更正宝石",
    date: "2026-12-27",
    at: "2026-12-27T08:00:00Z",
    equipment: { gem: gemProgress(catalog, item, amount) },
  };
}

function setup() {
  const copy = (book: Book, revision: number) => ({ book, record: { revision } }) as CloudCopy;
  const cloud = shallowRef(copy(blankBook(), 1));
  const session = shallowRef<CryptoKey | undefined>({} as CryptoKey);
  const revision = shallowRef<Revision>({
    id: 1,
    label: "本机",
    at: "",
    remote: identity(cloud.value.record),
    book: { ...blankBook(), changes: [edit("a", 1)] },
    pendingGems: ["a"],
  });
  const read = vi.fn(async () => revision.value);
  const save = vi.fn(async (base: number, label: string, book: Book, remote: string, state?: SyncState) => ({
    id: base + 1,
    label,
    at: "",
    book,
    remote,
    ...state,
  }));
  const vault = shallowRef({ read, save } as unknown as Vault);
  const worker = useAutoSync({ vault, revision, session, cloud, saving: ref(false), toast: vi.fn() });
  let server = cloud.value;
  vi.mocked(fetchCopy).mockImplementation(async () => server);
  vi.mocked(publishCopy).mockImplementation(async (_, base, book, guard) => {
    await guard?.();
    expect(base).toBe(identity(server.record));
    return (server = copy(book, server.record.revision + 1));
  });
  return { ...worker, read, save, cloud, session, revision, copy };
}

function stock(silverWan: number) {
  return updateInventory([], "2026-12-27", [
    {
      id: "FC",
      at: "2026-12-27T08:30:00Z",
      balance: { silverWan, regularEggs: 0, dedicatedEggs: 1, innerShardCount: null },
    },
  ]);
}

describe("库存和宝石后台同步", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("navigator", { onLine: true });
  });
  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it("旧设备首次核对建立基线，采用云端版本后仍能继续接收更正，保留未同步内容", async () => {
    const { sync, conflicts, revision, copy } = setup();
    const initial = { ...blankBook(), snapshots: stock(11) };
    revision.value = { ...revision.value, book: { ...initial, forecast: "manual" }, pendingGems: undefined };
    await sync(copy(initial, 1));
    expect(revision.value.stockBase).toEqual(initial.snapshots);
    expect(publishCopy).not.toHaveBeenCalled();
    const second = { ...initial, snapshots: stock(13) };
    await sync(copy(second, 2));
    expect(revision.value.book.snapshots).toEqual(stock(13));
    expect(revision.value.remote).toBe("1");
    revision.value = {
      ...revision.value,
      book: { ...revision.value.book, snapshots: stock(16) },
      pendingStock: pendingStock(stock(13), stock(16)),
    };
    const other = copy({ ...initial, snapshots: stock(27) }, 3);
    await sync(other);
    expect(conflicts.value).toHaveLength(1);
    const accepted = resolveReading(stock(16), revision.value.pendingStock!, conflicts.value[0], "remote");
    revision.value = {
      ...revision.value,
      book: { ...revision.value.book, snapshots: accepted.days },
      pendingStock: accepted.pending,
    };
    await sync(other);
    await sync(copy({ ...initial, snapshots: stock(31) }, 4));
    expect(revision.value.book.snapshots).toEqual(stock(31));
    expect(revision.value.book.forecast).toBe("manual");
    expect(publishCopy).not.toHaveBeenCalled();
  });
  it("库存和宝石在一次云端写入中合并并回执，库存冲突时仍能同步独立宝石", async () => {
    const { sync, revision, copy, conflicts } = setup();
    revision.value = {
      ...revision.value,
      book: { ...revision.value.book, snapshots: stock(8) },
      pendingStock: pendingStock([], stock(8)),
    };
    await sync();
    expect(publishCopy).toHaveBeenCalledTimes(1);
    expect(vi.mocked(publishCopy).mock.calls[0][2]).toMatchObject({
      snapshots: stock(8),
      changes: [{ id: "a" }],
    });
    expect(revision.value.pendingStock).toHaveLength(0);
    revision.value = {
      ...revision.value,
      book: { ...revision.value.book, snapshots: stock(13), changes: [edit("a", 1), edit("b", 2)] },
      pendingGems: ["b"],
      pendingStock: pendingStock(stock(8), stock(13)),
    };
    vi.mocked(publishCopy).mockImplementationOnce(async (_, base, value) => {
      expect(base).toBe("3");
      return copy(value, 4);
    });
    await sync(copy({ ...blankBook(), snapshots: stock(21), changes: [edit("a", 1)] }, 3));
    expect(vi.mocked(publishCopy).mock.calls[1][2]).toMatchObject({
      snapshots: stock(21),
      changes: [{ id: "a" }, { id: "b" }],
    });
    expect(conflicts.value[0].id).toBe("FC");
    expect(revision.value.pendingStock).toHaveLength(1);
    expect(revision.value.pendingGems).toBeUndefined();
    expect(revision.value.book.snapshots).toEqual(stock(13));
    expect(vi.getTimerCount()).toBe(0);
  });
  it("云端回执到达前再次保存时合并队列，已送达的记录不再追加", async () => {
    const { sync, revision, copy, save } = setup();
    const sent = copy(revision.value.book, 2);
    vi.mocked(publishCopy).mockImplementationOnce(async () => {
      revision.value = {
        ...revision.value,
        id: 2,
        pendingGems: ["a", "b"],
        book: { ...blankBook(), changes: [edit("a", 1), edit("b", 2)] },
      };
      return sent;
    });
    vi.mocked(fetchCopy).mockResolvedValue(sent);
    vi.mocked(publishCopy).mockImplementation(async (_, base, book) => {
      expect(base).toBe("2");
      return copy(book, 3);
    });
    await sync(copy(blankBook(), 1));
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(revision.value.pendingGems).toBeUndefined();
    expect(revision.value.book.changes.map((c) => c.id)).toEqual(["a", "b"]);
    expect(revision.value.remote).toBe("3");
  });
  it("锁定期间取消尚未发送的上传，保留待传记录", async () => {
    const { session, revision, sync, save } = setup();
    const write = vi.fn();
    vi.mocked(publishCopy).mockImplementationOnce(async (_, __, ___, guard) => {
      session.value = undefined;
      await guard!();
      write();
      throw new Error("锁定后不应写入");
    });
    await sync();
    expect(save).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(revision.value.pendingGems).toEqual(["a"]);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("恢复前一个窗口已经同步的版本，不提交过期队列", async () => {
    const { read, revision, sync, save, copy } = setup();
    const fresh = {
      ...revision.value,
      remote: "2",
      id: 2,
      pendingGems: undefined,
      dataBase: revision.value.book,
      stockBase: revision.value.book.snapshots,
    };
    read.mockResolvedValue(fresh);
    vi.mocked(fetchCopy).mockResolvedValue(copy(fresh.book, 2));
    await sync();
    expect(revision.value).toBe(fresh);
    expect(publishCopy).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
  it("核对备份时暂停，返回后继续网络失败的任务", async () => {
    const { sync, pause, warning, revision } = setup();
    vi.mocked(fetchCopy).mockRejectedValueOnce(new Error("断网"));
    await sync();
    expect(warning.value).toMatch(/重试/);
    pause(true);
    await vi.advanceTimersByTimeAsync(8000);
    expect(publishCopy).not.toHaveBeenCalled();
    pause(false);
    await vi.advanceTimersByTimeAsync(300);
    expect(publishCopy).toHaveBeenCalledTimes(1);
    expect(revision.value.remote).toBe("2");
    expect(warning.value).toBe("");
  });
});
