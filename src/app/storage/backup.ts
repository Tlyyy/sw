import { z } from "zod";
import { instantWorkspaceId } from "../../../instant.config";
import {
  canonicalStringify,
  decryptWorkspace,
  deriveCapability,
  hashWorkspaceContent,
} from "../../sync/crypto";
import { recordMetadata, type CloudWorkspace } from "../../sync/types";
import { validateBook, type Book } from "../model";

const envelope = z
  .object({
    format: z.literal("wanxiang-book"),
    version: z.literal(3),
    exportedAt: z.string().datetime(),
    book: z.record(z.unknown()),
    digest: z.string().min(1),
  })
  .strict();

export async function pack(book: Book) {
  const value = validateBook(book);
  return {
    format: "wanxiang-book",
    version: 3,
    exportedAt: new Date().toISOString(),
    book: value,
    digest: await hashWorkspaceContent(value),
  };
}

/** Files and cloud records must contain the same complete, unmodified book. */
export async function unpack(value: unknown): Promise<Book> {
  const result = envelope.safeParse(value);
  if (!result.success) throw new Error("账本版本或文件格式不支持，请选择完整的台账备份");
  const { book, digest } = result.data;
  if (digest !== (await hashWorkspaceContent(book))) throw new Error("账本校验未通过，请检查文件是否完整");
  const restored = validateBook(book);
  if (canonicalStringify(restored) !== canonicalStringify(book))
    throw new Error("账本内容与校验结果不一致，请核对原文件");
  return restored;
}

const encrypted = z
  .object({
    format: z.literal("wanxiang-encrypted"),
    version: z.literal(1),
    kind: z.literal("v3"),
    record: z
      .object({
        id: z.literal(instantWorkspaceId),
        cryptoVersion: z.number().int().positive(),
        payloadVersion: z.literal(1),
        revision: z.number().int().positive(),
        mutationId: z.string().min(1),
        writerId: z.string().min(1),
        updatedAt: z.number().finite(),
        iv: z.string().min(1),
        ciphertext: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export type SealedRecord = z.infer<typeof encrypted>["record"];

export function sealedRecord(value: unknown): SealedRecord | undefined {
  if (!value || typeof value !== "object" || !("format" in value) || value.format !== "wanxiang-encrypted")
    return undefined;
  const parsed = encrypted.safeParse(value);
  if (!parsed.success) throw new Error("加密备份不完整，或与当前工作区版本不符");
  return parsed.data.record;
}

export function seal(record: CloudWorkspace) {
  // Never include the credential that authorizes cloud access in a download.
  const { capability: _, ...metadata } = recordMetadata(record);
  return JSON.stringify({
    format: "wanxiang-encrypted",
    version: 1,
    kind: "v3",
    record: { ...metadata, id: record.id, iv: record.iv, ciphertext: record.ciphertext },
  });
}

export async function unseal(record: SealedRecord, key: CryptoKey) {
  const capability = await deriveCapability(key);
  try {
    return await decryptWorkspace(key, record, recordMetadata({ ...record, capability }));
  } catch {
    throw new Error("无法解密备份，请检查文件和备份时的密码");
  }
}

export function counts(book: Book) {
  return [
    book.snapshots.length + " 天库存",
    book.entries.length + " 笔流水",
    book.changes.length + " 次成长",
    book.settings.gemPriceHistory.length + " 份行情",
  ].join(" · ");
}
