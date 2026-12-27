import { computed, ref, type ComputedRef } from "vue";
import { catalog } from "../../data/catalog";
import { buildPetViews } from "../../domain/pets";
import type { AccountId, EvidenceSource } from "../../domain/types";
import { currentCatalog, type Book } from "../model";
import { identifier, imagesOf, matches, oldGem, searchFields, skillLibrary, type Asset } from "./archive";

export const categories = ["宠物", "神兽", "装备", "技能", "原图"] as const;
export type Category = (typeof categories)[number];
export const detailTabs = ["详情", "成长历史", "编辑档案", "分享文案"] as const;
export type DetailTab = (typeof detailTabs)[number];

export function useArchive(book: ComputedRef<Book>) {
  const category = ref<Category>("宠物");
  const account = ref<AccountId | "">("");
  const query = ref("");
  const filter = ref("");
  const chosen = ref<string[]>([]);

  const data = computed(() => currentCatalog(book.value));
  const pets = computed(() => buildPetViews(data.value, book.value.settings.overrides));
  const all = computed<Asset[]>(() => [...pets.value, ...data.value.equipment]);
  const byId = computed(() => new Map(all.value.map((item) => [item.id, item])));
  const index = computed(() => new Map(all.value.map((item) => [item.id, searchFields(item)])));
  const shotOwners = computed(
    () => new Map(all.value.flatMap((item) => imagesOf(item).map((shot) => [shot.id, item] as const))),
  );

  const list = computed(() => category.value !== "技能" && category.value !== "原图");
  const petOrder = {
    天资: "talent",
    灵力: "spirit",
    攻击: "attack",
    速度: "speed",
    防御: "defense",
    气血: "hp",
    技能数: "skillCount",
  } as const;
  const sortKey = computed(() => petOrder[filter.value as keyof typeof petOrder]);
  const statColumns = computed(() => {
    const keys = Object.keys(petOrder) as (keyof typeof petOrder)[];
    if (sortKey.value) keys.sort((a, b) => +(b === filter.value) - +(a === filter.value));
    return keys.map((label) => ({ label, key: petOrder[label] }));
  });
  const options = computed(() => {
    if (category.value === "装备") return [...new Set(data.value.equipment.map((row) => row.slot))];
    if (category.value === "原图") return ["宠物", "装备", "宝石行情"];
    if (category.value === "技能") return [...new Set(skillList.value.rows.map((row) => row.type))];
    return Object.keys(petOrder);
  });
  const scopedPets = computed(() =>
    pets.value.filter((pet) => !account.value || pet.accountId === account.value),
  );
  const scopedGear = computed(() =>
    data.value.equipment.filter((item) => !account.value || item.accountId === account.value),
  );
  const visible = computed<Asset[]>(() => {
    const match = (row: Asset) => matches(query.value, index.value.get(row.id) ?? "");
    if (category.value === "装备")
      return scopedGear.value.filter((item) => (!filter.value || item.slot === filter.value) && match(item));
    const rows = scopedPets.value.filter((pet) => (category.value !== "神兽" || pet.beastType) && match(pet));
    const metric = sortKey.value;
    return metric ? rows.sort((a, b) => (b[metric] ?? 0) - (a[metric] ?? 0)) : rows;
  });
  const skillList = computed(() => skillLibrary(scopedPets.value));
  const usage = computed(() => skillList.value.usage);
  const skills = computed(() =>
    skillList.value.rows.filter(
      (row) =>
        (!filter.value || filter.value === row.type) &&
        (!account.value || usage.value.has(row.name)) &&
        matches(
          query.value,
          [
            row.name,
            row.type,
            row.note,
            row.certainty,
            ...(usage.value.get(row.name) ?? []).map(identifier),
          ].join(" "),
        ),
    ),
  );
  const kinds = { pet: "宠物", equipment: "装备", market: "宝石行情" };
  function caption(shot: EvidenceSource) {
    const item = shotOwners.value.get(shot.id);
    return item ? identifier(item) : kinds[shot.kind];
  }
  const photos = computed(() =>
    catalog.evidence
      .filter(
        (row) =>
          (!account.value || row.accountId === account.value) &&
          (!filter.value || kinds[row.kind] === filter.value) &&
          matches(
            query.value,
            [caption(row), kinds[row.kind], row.capturedAt, row.file, oldGem(row)].join(" "),
          ),
      )
      .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)),
  );

  const count = computed(() =>
    category.value === "技能"
      ? skills.value.length
      : category.value === "原图"
        ? photos.value.length
        : visible.value.length,
  );

  function fromIds(ids: string[]) {
    return ids.flatMap((id) => byId.value.get(id) ?? []);
  }
  function switchTo(next: Category) {
    if (category.value === next) return;
    if ((category.value === "装备") !== (next === "装备") || !list.value) chosen.value = [];
    category.value = next;
    query.value = "";
    filter.value = "";
  }
  function reset() {
    account.value = "";
    query.value = "";
    filter.value = "";
  }

  return {
    category,
    account,
    query,
    filter,
    chosen,
    byId,
    all,
    shotOwners,
    list,
    statColumns,
    options,
    visible,
    skillList,
    usage,
    skills,
    caption,
    photos,
    count,
    fromIds,
    switchTo,
    reset,
  };
}
