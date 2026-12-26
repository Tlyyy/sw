import { describe, expect, it, vi } from "vitest";
import { blankBook } from "./model";
import { openVerifiedBook } from "./vault";

function fixture() {
  const cloud = { book: blankBook(), remote: "2/m/1", legacy: false };
  cloud.book.publish.draft = "已保留";
  const initial = { id: 0, label: "空白", at: "", book: blankBook() };
  const row = { ...initial, id: 1, remote: cloud.remote, book: structuredClone(cloud.book) };
  const db = {
    read: vi.fn().mockResolvedValueOnce(initial).mockResolvedValue(row),
    save: vi.fn().mockResolvedValue(row),
  };
  return { db, cloud, initial, row };
}
describe("新版首次解锁", () => {
  it("仅在空白设备初始化已验证的新版数据，并回读比对", async () => {
    const { db, cloud, row } = fixture();
    expect(await openVerifiedBook(db, cloud)).toEqual(row);
    expect(db.save).toHaveBeenCalledWith(0, expect.any(String), cloud.book, cloud.remote);
    expect(db.read).toHaveBeenLastCalledWith(1);
  });
  it("已有本机数据或云端仍是旧版时不会覆盖", async () => {
    const { db, cloud, initial, row } = fixture();
    expect(await openVerifiedBook(db, { ...cloud, legacy: true })).toEqual(initial);
    row.book.publish.draft = "本机待同步内容";
    expect((await openVerifiedBook(db, cloud)).book.publish.draft).toBe("本机待同步内容");
    expect(db.save).not.toHaveBeenCalled();
  });
  it("本机回读不一致会停止", async () => {
    const { db, cloud, row } = fixture();
    row.book.publish.draft = "";
    await expect(openVerifiedBook(db, cloud)).rejects.toThrow(/回读不一致/);
  });
});
