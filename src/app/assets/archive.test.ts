import { describe, expect, it, vi } from "vitest";
import { computed, createSSRApp, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { catalog } from "../../data/catalog";
import { buildPetViews } from "../../domain/pets";
import { contextKey } from "../context";
import { blankBook, currentCatalog, validateBook, type AssetChange } from "../model";
import Index from "./Index.vue";
import {
  comparison,
  diff,
  gemAtLevel,
  historyOf,
  identifier,
  imagesOf,
  matches,
  oldGem,
  sameGroup,
  searchFields,
  shareText,
  skillIcon,
  skillLibrary,
  splitValues,
} from "./archive";

const pets = buildPetViews(catalog);
const gear = catalog.equipment[0];
const date = "2026-09-21";
const at = date + "T02:00:00Z";
const edit = { id: "one", assetId: gear.id, date, at, label: "复核属性" } satisfies AssetChange;

describe("万象册 · 资产档案", () => {
  it("uses the individual ID even for same-name pets in one account", () => {
    const pair = pets.filter((pet) => pet.accountId === "LG2" && pet.name === "雷司");
    expect(pair).toHaveLength(2);
    expect(identifier(pair[0])).not.toBe(identifier(pair[1]));
    expect(sameGroup(pair[0], pair[1])).toBe(true);
    expect(comparison(pair).some((row) => row.differs)).toBe(true);
    expect(shareText(pair)).toContain(identifier(pair[1]));
    expect(matches("lg2   雷司", searchFields(pair[1]))).toBe(true);
    expect(matches("LG1 雷司", searchFields(pair[1]))).toBe(false);
    expect(skillIcon("高级必杀(符)")).toBe(skillIcon("高级必杀"));
    expect(skillIcon("护盾(驭)")).toBeTruthy();
    expect(splitValues("护盾(驭)、空，空\n觉醒 1/5")).toEqual(["护盾(驭)", "空", "空", "觉醒 1/5"]);
  });

  it("keeps pet-only skills searchable without inventing icons or counting empty slots", () => {
    const { usage, rows } = skillLibrary([pets[0]]);
    expect(usage.has("空")).toBe(false);
    expect(usage.has("觉醒 1/5")).toBe(false);
    expect(usage.get("高级法术连击")).toEqual([pets[0]]);
    expect(rows.find((row) => row.name === "涡轮火")?.icon).toBe("");
    expect(rows.filter((row) => row.icon)).toHaveLength(catalog.skills.length);
  });

  it("keeps the original screenshots and both imports of equipment progress", () => {
    const allIds = [...pets, ...catalog.equipment].flatMap((asset) => imagesOf(asset).map((shot) => shot.id));
    expect(new Set(allIds)).toEqual(
      new Set(catalog.evidence.filter((shot) => shot.kind !== "market").map((shot) => shot.id)),
    );
    const [recent, early] = imagesOf(gear);
    expect(oldGem(recent)).toContain("61 / 256");
    expect(oldGem(early)).toContain("50 / 256");
  });

  it("edits only the requested values and keeps old and voided properties out of subsequent comparisons", () => {
    const book = blankBook();
    const patch = diff(gear, { durability: 650, type: gear.type });
    expect(patch).toEqual({ durability: 650 });
    book.changes = [
      { ...edit, equipment: patch },
      { ...edit, id: "two", equipment: { durability: 300 }, voidedAt: at },
      { ...edit, id: "three", equipment: { durability: 600 } },
    ];
    const current = currentCatalog(validateBook(book)).equipment[0];
    expect(current.durability).toBe(600);
    const events = historyOf(current, book.changes, []);
    expect(events[0].fields[0].values).toEqual(["650", "600"]);
    expect(events[1].fields).toHaveLength(0);
    expect(gear.durability).toBe(674);
  });

  it("rejects invalid progress and obtains the next threshold from the exact step", () => {
    const gem = gemAtLevel(gear.gem, "10", 3, "神秘石", "待核对", "");
    expect(gem.progress).toMatchObject({ current: 3, required: 512, next: "10★★" });
    for (const amount of [-1, 1.5, 513])
      expect(() => gemAtLevel(gear.gem, "10", amount, "神秘石", "", "")).toThrow();
    expect(gemAtLevel(gem, "14★★★★★", 0, "太阳石", "", "").progress).toMatchObject({
      next: "15",
      required: 2048,
    });
    expect(gemAtLevel(gem, "15", 0, "太阳石", "", "").progress).toBeUndefined();
  });

  it("links partial payments to the matching beast, even before task completion", () => {
    const pet = pets.find((row) => row.beastType === "snake1")!;
    const other = pets.find((row) => row.beastType === "snake2")!;
    const book = blankBook();
    const taskId = `${pet.accountId}:snake1:talisman`;
    book.entries.push({
      id: "entry",
      taskId,
      accountId: pet.accountId,
      recordedAt: at,
      occurredAt: at,
      effectiveDate: date,
      legs: [
        { kind: "expense", resources: { silverWan: 12, regularEggs: 0, dedicatedEggs: 0, innerShards: 0 } },
      ],
    });
    expect(historyOf(pet, [], book.entries)[0].costs[0]).toContain("银子 12 万");
    expect(historyOf(other, [], book.entries)).toHaveLength(0);
    book.changes.push({ ...edit, assetId: pet.id, taskId, entryId: "entry" });
    expect(historyOf(pet, book.changes, book.entries)).toHaveLength(1);
  });

  it("filters by the selected account when entering the archive", async () => {
    const book = blankBook();
    const render = () => {
      const app = createSSRApp({ render: () => h(Index) });
      app.provide(contextKey, {
        book: computed(() => book),
        focus: ref("FC"),
        today: computed(() => date),
        commit: vi.fn(),
        go: vi.fn(),
        record: vi.fn(),
        inventory: vi.fn(),
        voidEntry: vi.fn(),
        toast: vi.fn(),
      });
      return renderToString(app);
    };
    const html = await render();
    expect(html).toContain("查看 FC · 祸斗");
    expect(html).not.toContain("查看 LG1 · 祸斗");
    expect(html).not.toContain("旧版发布草稿");
  });
});
