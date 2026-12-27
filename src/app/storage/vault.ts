import { blankBook, validateBook, type Book } from "../model";
import { hashWorkspaceContent } from "../../sync/crypto";
import type { StockEdit } from "./stockSync";
import type { DataEdit } from "./dataSync";

// Local metadata, persisted atomically but never packed into a backup or upload.
export interface SyncState {
  pendingGems?: string[];
  pendingStock?: StockEdit[];
  stockBase?: Book["snapshots"];
  pendingData?: DataEdit[];
  dataBase?: Book;
}

export interface Revision extends SyncState {
  id: number;
  label: string;
  at: string;
  book: Book;
  remote?: string;
}
type Detail = Pick<Revision, "id" | "label" | "at">;
const conflict = "另一个窗口已保存了新版本。请保留输入，刷新后核对再保存。";

function open(name: string) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("versions", { keyPath: "id" });
      request.result.createObjectStore("index", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("请关闭其他正在升级的日常台账窗口"));
  });
}
function query<T>(q: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
}

// Append-only versions. The revision check and both writes occur in one
// IndexedDB transaction. Stale tabs, write failures and imports never replace
// or truncate the previous copy.
export async function openVault(name = "wanxiang-books-v3") {
  const db = await open(name);
  async function list(through: number, size = 5): Promise<Detail[]> {
    if (through <= 0) return [];
    // Revision numbers are contiguous. Read only the requested page of labels
    // and keep newer writes by a different tab out of this snapshot.
    const range = IDBKeyRange.bound(Math.max(1, through - size + 1), through);
    const index = db.transaction("index").objectStore("index");
    return (await query<Detail[]>(index.getAll(range))).reverse();
  }
  async function read(id?: number): Promise<Revision> {
    const source = db.transaction("versions").objectStore("versions");
    const row: Revision | undefined = id
      ? await query(source.get(id))
      : (await query(source.openCursor(null, "prev")))?.value;
    if (!row) {
      if (id) throw new Error("找不到该版本");
      return { id: 0, label: "空白账本", at: "", book: blankBook() };
    }
    const book = validateBook(row.book);
    return { ...row, book, dataBase: row.dataBase === row.book ? book : row.dataBase };
  }
  async function save(base: number, label: string, value: Book, remote?: string, sync?: SyncState) {
    const book = validateBook(JSON.parse(JSON.stringify(value)));
    const detail = { id: base + 1, label, at: new Date().toISOString() };
    const next: Revision = { ...detail, book, remote };
    if (sync?.pendingGems?.length) next.pendingGems = [...sync.pendingGems];
    if (sync?.pendingStock?.length) next.pendingStock = sync.pendingStock;
    if (sync?.pendingData?.length) next.pendingData = sync.pendingData;
    // Bootstrap and explicit cloud restores already have a verified snapshot.
    // Shared references are stored only once by IndexedDB's structured clone.
    if (sync?.stockBase === value.snapshots || (!sync && remote)) next.stockBase = book.snapshots;
    else if (sync?.stockBase) next.stockBase = sync.stockBase;
    if (sync?.dataBase === value || (!sync && remote)) next.dataBase = book;
    else if (sync?.dataBase) next.dataBase = sync.dataBase;
    return new Promise<Revision>((resolve, reject) => {
      const tx = db.transaction(["versions", "index"], "readwrite");
      const store = tx.objectStore("versions");
      const cursor = store.openKeyCursor(null, "prev");
      let reason: unknown;
      cursor.onsuccess = () => {
        if ((cursor.result?.key ?? 0) !== base) {
          reason = new Error(conflict);
          tx.abort();
          return;
        }
        try {
          store.add(next);
          tx.objectStore("index").add(detail);
        } catch (e) {
          reason = e;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(next);
      tx.onabort = () => reject(reason ?? tx.error ?? new Error("写入失败，之前的版本仍然保留"));
    });
  }
  return { list, read, save, close: () => db.close() };
}
export type Vault = Awaited<ReturnType<typeof openVault>>;

// Only a new origin can bootstrap automatically. Existing books, including
// any pending changes, always require an explicit choice before replacement.
export async function openVerifiedBook(
  db: Pick<Vault, "read" | "save">,
  cloud?: { book: Book; remote: string },
) {
  const local = await db.read();
  if (local.id || !cloud) return local;
  const saved = await db.save(0, "首次载入云端账本", cloud.book, cloud.remote);
  const restored = await db.read(saved.id);
  if (
    restored.remote !== cloud.remote ||
    (await hashWorkspaceContent(restored.book)) !== (await hashWorkspaceContent(cloud.book))
  ) {
    throw new Error("本机回读不一致，请核对版本，云端未改动");
  }
  return restored;
}
