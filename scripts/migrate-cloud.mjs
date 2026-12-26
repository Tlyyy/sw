import { preview } from "vite";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const port = Number(process.env.WANXIANG_PORT || 49435);
const host = "127.0.0.1";
const origin = "http://" + host + ":" + port;
const date = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
const backupRoot = fileURLToPath(new URL("../本地资料/备份/", import.meta.url));
const root = resolve(process.env.WANXIANG_ARCHIVES || resolve(backupRoot, date + "_sw_云端账本"));
const archive = z
  .object({
    format: z.literal("wanxiang-encrypted"),
    version: z.literal(1),
    kind: z.enum(["original", "v3"]),
    record: z
      .object({
        id: z.string().uuid(),
        revision: z.number().int().positive(),
        writerId: z.string().length(36),
        mutationId: z.string().length(36),
        updatedAt: z.number().finite(),
        iv: z.string().regex(/^[\w-]{16}$/),
        ciphertext: z
          .string()
          .min(20)
          .max(20_000_000)
          .regex(/^[\w-]+$/),
        cryptoVersion: z.union([z.literal(1), z.literal(2)]),
        payloadVersion: z.literal(1),
      })
      .strict(),
  })
  .strict();
const report = z
  .object({
    format: z.literal("wanxiang-migration-check"),
    revision: z.number().int().positive(),
    inventoryDays: z.number().int().nonnegative(),
    movements: z.number().int().nonnegative(),
    changes: z.number().int().nonnegative(),
    prices: z.number().int().nonnegative(),
    unassigned: z.number().int().nonnegative(),
    applied: z.boolean(),
    originalHash: z.string().regex(/^[a-f0-9]{64}$/),
    v3Hash: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
const sha = (data) => createHash("sha256").update(data).digest("hex");
async function save(file, bytes) {
  const handle = await open(file, "wx", 0o600);
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
  const read = await readFile(file);
  if (!read.equals(bytes)) throw new Error("disk verification failed");
  return read;
}
const batches = new Map();
function serverPlugin(server) {
  server.middlewares.use("/__archive", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    if (
      req.method !== "POST" ||
      req.headers.host !== host + ":" + port ||
      req.headers.origin !== origin ||
      req.headers["content-type"] !== "application/json" ||
      req.headers["x-wanxiang-backup"] !== "1"
    ) {
      res.writeHead(403).end("{}");
      return;
    }
    try {
      const parts = [];
      let n = 0;
      for await (const chunk of req) {
        if ((n += chunk.length) > 21_000_000) throw new Error("size");
        parts.push(chunk);
      }
      const bytes = Buffer.concat(parts),
        data = JSON.parse(bytes.toString("utf8"));
      const batch = req.headers["x-batch"];
      const prior = batches.get(batch);
      if (data.format === "wanxiang-migration-check") {
        const checked = report.parse(data);
        if (
          !prior?.v3 ||
          checked.revision !== prior.revision ||
          checked.originalHash !== prior.original ||
          checked.v3Hash !== prior.v3
        )
          throw new Error("check");
        await save(resolve(prior.dir, "核验.json"), bytes);
        batches.delete(batch);
        console.log("已完成恢复校验。云端版本", checked.revision, "本机导入", checked.applied);
        res.end("{}");
        return;
      }
      const { kind, record } = archive.parse(data);
      let current = prior;
      if (kind === "original" && !batch) {
        const id = randomUUID();
        const dir = resolve(root, "r" + record.revision + "-" + id);
        await mkdir(dir, { recursive: true });
        const { ciphertext, ...metadata } = record;
        current = { dir, id, revision: record.revision, metadata };
        batches.set(id, current);
      } else if (
        kind !== "v3" ||
        !prior?.original ||
        prior.v3 ||
        prior.metadata.iv === record.iv ||
        Object.keys(prior.metadata).some((k) => k !== "iv" && prior.metadata[k] !== record[k])
      )
        throw new Error("sequence");
      const file = kind === "original" ? "01-原云端密文.json" : "02-新版账本密文.json";
      const restored = await save(resolve(current.dir, file), bytes);
      const hash = sha(restored);
      await save(resolve(current.dir, file + ".sha256"), Buffer.from(hash + "  " + file + "\n"));
      current[kind] = hash;
      console.log("磁盘回读通过", file, "版本", record.revision);
      res.setHeader("X-Batch", current.id);
      res.setHeader("X-SHA256", hash);
      res.end(restored);
    } catch {
      res.writeHead(422).end("{}");
    }
  });
}
const server = await preview({
  configFile: false,
  base: "./",
  build: { outDir: "dist-v3" },
  preview: {
    host,
    port,
    strictPort: true,
    cors: false,
    headers: { "X-Frame-Options": "DENY", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  },
  plugins: [{ name: "archive-cloud", configurePreviewServer: serverPlugin }],
});
console.log("迁移入口", origin + "/#/migrate", "磁盘目录", root);
server.printUrls();
