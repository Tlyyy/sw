import type { PetView } from "./types";

export interface TaskOverride {
  done?: boolean;
  priceWan?: number;
}

const taskDisplayTypeMap = {
  swordSnake: { key: "swordSnake", label: "剑气蛇" },
  magicSnake: { key: "magicSnake", label: "法蛇" },
  stealthSnake: { key: "stealthSnake", label: "隐攻蛇" },
  pendingSnake: { key: "pendingSnake", label: "待打书蛇" },
  otherSnake: { key: "otherSnake", label: "神兽青蛇" },
  horse: { key: "horse", label: "小马" },
} as const;

export function taskDisplayType(row: PetView) {
  if (row.beastType === "horse") return taskDisplayTypeMap.horse;
  if (row.role.primary === "隐攻") return taskDisplayTypeMap.stealthSnake;
  if (row.role.primary === "普通法") return taskDisplayTypeMap.magicSnake;
  if (row.role.primary === "剑气" || row.role.tags.includes("剑气")) return taskDisplayTypeMap.swordSnake;
  if (row.role.primary === "待打书") return taskDisplayTypeMap.pendingSnake;
  return taskDisplayTypeMap.otherSnake;
}
