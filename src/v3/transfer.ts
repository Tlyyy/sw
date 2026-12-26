import { instantWorkspaceId } from "../../instant.config";
import {
  canonicalStringify,
  decryptWorkspace,
  deriveCapability,
  deriveRootKey,
  encryptWorkspace,
} from "../sync/crypto";
import { validateCloudCredential } from "../sync/validateCredential";
import { recordMetadata, type CloudWorkspace } from "../sync/types";
import { parseWorkspaceBackup } from "../persistence/state";
import { identity, type CloudCopy } from "./cloud";
import { pack, unpack } from "./migrate";
import { defaults, marketNames, type Book } from "./model";
import type { Vault } from "./vault";

type Kind = "original" | "v3";
export function seal(record: CloudWorkspace, kind: Kind) {
  // The capability authorizes access. It is re-derived only during restore.
  const { capability: _, ...meta } = recordMetadata(record);
  return JSON.stringify({
    format: "wanxiang-encrypted",
    version: 1,
    kind,
    record: { ...meta, id: record.id, iv: record.iv, ciphertext: record.ciphertext },
  });
}
export async function unseal(raw: string, key: CryptoKey) {
  const data = JSON.parse(raw);
  if (data.format !== "wanxiang-encrypted" || data.version !== 1 || data.record?.id !== instantWorkspaceId)
    throw new Error("加密备份版本或工作区不符");
  const record = { ...data.record, capability: await deriveCapability(key) };
  try {
    return JSON.stringify(await decryptWorkspace(key, record, recordMetadata(record)));
  } catch {
    throw new Error("无法解密备份，请检查备份文件和原工作区密码");
  }
}

async function digest(raw: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, "0")).join("");
}
async function send(body: string, batch = "") {
  const res = await fetch("/__archive", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Wanxiang-Backup": "1", "X-Batch": batch },
    body,
    cache: "no-store",
    redirect: "error",
  });
  if (!res.ok) throw new Error("磁盘存档未确认，请检查迁移服务和备份目录。云端未修改。");
  return res;
}
async function archive(record: CloudWorkspace, kind: Kind, batch = "") {
  const raw = seal(record, kind);
  const res = await send(raw, batch);
  const readback = await res.text(),
    id = res.headers.get("X-Batch"),
    hash = await digest(raw);
  if (!id || (batch && id !== batch) || raw !== readback || hash !== res.headers.get("X-SHA256"))
    throw new Error("磁盘回读不一致，迁移已停止");
  return { readback, hash, id };
}

function assertSame(a: unknown, b: unknown, part: string) {
  if (canonicalStringify(a) !== canonicalStringify(b)) throw new Error(part + "不一致，已停止迁移，云端未改动");
}

export function auditOriginal(raw: string, book: Book) {
  const data = JSON.parse(raw);
  if (data.format === "wanxiang-book") {
    assertSame(data.book, book, "新版账本");
    return;
  }
  if (data.format !== "sw-workspace-backup" || !book.sources.some((s) => s.raw === raw))
    throw new Error("缺少原始工作区存档");
  const old = parseWorkspaceBackup(data, defaults, marketNames);
  assertSame(old.inventory.snapshots, book.snapshots, "库存日期和五号余额");
  assertSame(old.ui, book.ui, "账号偏好");
  assertSame(old.publish, book.publish, "发布草稿");
  const { overrides, taskCompletions, silverExpenses, ...settings } = old.settings;
  const { overrides: current, taskCompletions: _t, silverExpenses: _s, ...updated } = book.settings;
  assertSame(settings, updated, "行情和计划参数");
  for (const [id, fields] of Object.entries(overrides))
    for (const [name, v] of Object.entries(fields))
      assertSame(v, current[id]?.[name as keyof typeof fields], "自定义任务");
  const entries = new Map(book.entries.map((e) => [e.id, e]));
  for (const row of old.accounting.entries) assertSame(row, entries.get(row.id), "旧流水");
  for (const e of silverExpenses) {
    const pending = book.unassigned.find((a) => a.id === e.id);
    if (pending) assertSame(e, pending, "未分配支出");
    else {
      const row = entries.get("legacy-silver-expense:" + e.id) ?? entries.get(e.id);
      if (
        !row ||
        row.legs[0].resources.silverWan !== e.amountWan ||
        (e.accountId && row.accountId !== e.accountId)
      )
        throw new Error("旧支出核对失败");
    }
  }
  for (const t of taskCompletions) {
    if (
      !book.entries.some(
        (row) => row.taskId === t.taskId && row.accountId === t.accountId && row.status !== "draft",
      )
    )
      throw new Error("任务记录未找到对应流水");
  }
}

// Never issue a cloud mutation here. A stale server response or a concurrently
// changed local book leaves the two independent disk copies available.
export async function backupAndImport(password: string, db: Vault, progress: (message: string) => void) {
  progress("正在只读验证原工作区");
  const key = await deriveRootKey(password);
  const { record, payload } = await validateCloudCredential(key);
  const raw = JSON.stringify(payload);
  progress("正在保存原始密文并从磁盘读回");
  const original = await archive(record, "original");
  if ((await unseal(original.readback, key)) !== raw) throw new Error("原始数据恢复校验失败，迁移已停止");
  progress("正在逐项核对库存、流水、养成、行情和草稿");
  const book = await unpack(raw, "云端原账本 · " + record.revision);
  auditOriginal(raw, book);
  const value = await pack(book);
  const metadata = recordMetadata(record);
  const encrypted = await encryptWorkspace(key, value, metadata);
  progress("正在从新版备份完整恢复并比对");
  const copy = await archive({ ...record, ...encrypted }, "v3", original.id);
  const restored = await unpack(await unseal(copy.readback, key), "新版恢复校验");
  assertSame(restored, book, "新版磁盘备份");
  auditOriginal(raw, restored);
  const latest = await validateCloudCredential(key);
  if (identity(latest.record) !== identity(record) || latest.record.ciphertext !== record.ciphertext)
    throw new Error("原云端在此期间已变化，请重新备份最新版本。旧备份已保留。");
  const local = await db.read();
  const applied = !local.id;
  if (applied) {
    const saved = await db.save(0, "已从云端备份迁移 · " + record.revision, restored, identity(record));
    assertSame((await db.read(saved.id)).book, book, "本机保存结果");
  }
  const remote: CloudCopy = {
    record,
    raw,
    book: restored,
    legacy: JSON.parse(raw).format === "sw-workspace-backup",
  };
  const summary = {
    format: "wanxiang-migration-check",
    revision: record.revision,
    inventoryDays: book.snapshots.length,
    movements: book.entries.length,
    changes: book.changes.length,
    prices: book.settings.gemPriceHistory.length,
    unassigned: book.unassigned.length,
    applied,
    originalHash: original.hash,
    v3Hash: copy.hash,
  };
  const receiptSaved = await send(JSON.stringify(summary), original.id).then(
    () => true,
    () => false,
  );
  return { key, copy: remote, applied, receiptSaved };
}
