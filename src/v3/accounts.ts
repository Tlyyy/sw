import { catalog } from "../data/catalog";
import { buildPetViews } from "../domain/pets";
import type { AccountId } from "../domain/types";

const pets = buildPetViews(catalog);
const icons: Record<AccountId, string> = { FC: "祸斗", LG1: "雷司", PT: "云萝仙子", LG2: "寒翎", MYT: "沧海公主" };
export const accounts = catalog.accounts.map(({ id }) => {
  const group = pets.filter((p) => p.accountId === id);
  return { id, count: group.length, avatar: group.find((p) => p.name === icons[id]) ?? group[0] };
});
