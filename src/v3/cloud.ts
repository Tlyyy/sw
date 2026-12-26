import { deriveRootKey, encryptWorkspace, type WorkspaceCryptoMetadata } from "../sync/crypto";
import { validateCloudCredential } from "../sync/validateCredential";
import { instantWorkspaceId } from "../../instant.config";
import type { CloudWorkspace } from "../sync/types";
import { pack, unpack } from "./migrate";
import type { Book } from "./model";

export function identity(record: CloudWorkspace) {
  return [record.revision, record.mutationId, record.updatedAt].join("/");
}
export interface CloudCopy {
  record: CloudWorkspace;
  book: Book;
  raw: string;
  legacy: boolean;
}
async function readCopy(key: CryptoKey, keepDatabase: boolean): Promise<CloudCopy> {
  const { record, payload } = await validateCloudCredential(key, { keepDatabase });
  const raw = JSON.stringify(payload);
  if (
    !raw ||
    !payload ||
    typeof payload !== "object" ||
    !("format" in payload) ||
    !["sw-workspace-backup", "wanxiang-book"].includes(String(payload.format))
  )
    throw new Error("云端账本格式不支持");
  return {
    record,
    raw,
    book: await unpack(raw, "旧版云端 · " + record.revision),
    legacy: payload.format !== "wanxiang-book",
  };
}
export function fetchCopy(key: CryptoKey): Promise<CloudCopy> {
  return readCopy(key, false);
}
export async function unlock(password: string) {
  const key = await deriveRootKey(password);
  return { key, copy: await fetchCopy(key) };
}

// A read or import never writes to the server. Re-check the authenticated
// record immediately before publishing, then require a fresh server read.
async function writeCopy(key: CryptoKey, base: string, book: Book) {
  const { getSyncDatabase, resetSyncDatabase } = await import("../sync/instant");
  const db = getSyncDatabase();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // The preflight query authenticates this client. A new client would only
    // enqueue the transaction until its own connection becomes authenticated.
    const prior = await readCopy(key, true);
    if (base !== identity(prior.record)) throw new Error("云端版本有变化，请先查看云端账本");
    if (prior.legacy && !book.sources.some((s) => s.raw === prior.raw))
      throw new Error("先导入这份旧版云端账本，保留原文后才能升级");
    const metadata: WorkspaceCryptoMetadata = {
      capability: prior.record.capability,
      cryptoVersion: prior.record.cryptoVersion,
      payloadVersion: 1,
      revision: prior.record.revision + 1,
      mutationId: crypto.randomUUID(),
      writerId: crypto.randomUUID(),
      updatedAt: Date.now(),
    };
    const payload = await pack(book);
    const encrypted = await encryptWorkspace(key, payload, metadata);
    if (encrypted.ciphertext.length > 5000000) throw new Error("超过远端容量，请先导出本机备份");
    const ack = await Promise.race([
      db.transact(
        db.tx.workspaces[instantWorkspaceId]
          .ruleParams({ capability: metadata.capability })
          .update({ ...metadata, ...encrypted }),
      ),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("未确认写入，请先重新读取云端")), 18000);
      }),
    ]);
    if (ack.status !== "synced") throw new Error("云端尚未确认，请重新读取核对");
    return { metadata, digest: payload.digest };
  } finally {
    clearTimeout(timer);
    resetSyncDatabase(db);
  }
}

export async function publishCopy(key: CryptoKey, base: string, book: Book) {
  const { metadata, digest } = await writeCopy(key, base, book);
  const confirmed = await fetchCopy(key);
  if (
    confirmed.legacy ||
    confirmed.record.revision !== metadata.revision ||
    confirmed.record.mutationId !== metadata.mutationId ||
    (await pack(confirmed.book)).digest !== digest
  )
    throw new Error("云端校验不一致，请先核对两个版本");
  return confirmed;
}
