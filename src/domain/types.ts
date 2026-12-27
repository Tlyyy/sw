export const accountIds = ["FC", "LG1", "PT", "LG2", "MYT"] as const;
export type AccountId = (typeof accountIds)[number];
export type StatValue = [string, string];

export interface Account {
  id: AccountId;
  label: string;
}

export interface EvidenceSource {
  id: string;
  accountId: AccountId | "PUBLIC";
  kind: "pet" | "equipment" | "market";
  capturedAt: string;
  sourcePath: string;
  file: string;
}

export interface PetAsset {
  id: string;
  sourceRecordId: string;
  accountId: AccountId;
  name: string;
  beastType?: "snake1" | "snake2" | "horse";
  beastProgress?: Partial<Record<"ornament" | "advance1" | "advance2" | "skin" | "strengthen", boolean>>;
  level?: number;
  meta: string;
  talent?: number;
  bloodline?: string;
  heart?: string;
  panel: StatValue[];
  points: StatValue[];
  aptitudes: StatValue[];
  growth: StatValue[];
  skills: string[];
  evidenceIds: string[];
  recognitionStatus: "confirmed" | "pending";
}

interface GemProgressState {
  name: string;
  level: string;
  effect: string;
  progress?: { current?: number; required?: number; next?: string; gain?: string };
}

export interface EquipmentAsset {
  id: string;
  accountId: AccountId;
  slot: string;
  name: string;
  type: string;
  attributes: string[];
  effects: string[];
  durability?: number;
  gem: GemProgressState;
  evidenceIds?: string[];
  evidenceId: string;
}

interface SkillDefinition {
  name: string;
  type: "兽决" | "御兽" | "强化技能";
  certainty: string;
  icon: string;
  note: string;
}

interface GemUpgradeStep { from: string; to: string; cost: number; total: number }
export interface GemMarketItem { name: string; price: number }
export interface GemMarketSnapshot {
  sourceDate: string;
  sourceType: string;
  currency: string;
  unit: string;
  sourceImage: string;
  items: GemMarketItem[];
}

export interface GemPlanSettings {
  targetLevel: string;
  weeklyIncomeWan: number;
}

export type GemPriceHistorySource = "screenshot" | "manual";
export interface GemPriceHistoryEntry {
  id: string;
  capturedAt: string;
  source: GemPriceHistorySource;
  items: GemMarketItem[];
}

interface BeastCostRule {
  key: string;
  label: string;
  priceWan: number;
  eggCount: number;
  appliesTo?: "horse";
}
interface BeastTypeDef { key: "snake1" | "snake2" | "horse"; label: string; pet: string }
interface BeastTaskAction {
  key: string;
  label: string;
  kind: string;
  sourceKey: string;
  resourceType?: "innerShard";
}
export interface BeastTaskSettings {
  startDate: string;
  /** Legacy combined egg forecast, kept for saved-state compatibility. */
  thisWeekEggs: number;
  weeklyEggs: number;
  weeklyDedicatedEggs: number;
  weeklyRegularEggs: number;
  weeklySilverWan: number;
  thisWeekInnerShards: number;
  weeklyInnerShards: number;
  eggPriceWan: number;
}
export interface BeastResource {
  silverWan: number;
  eggCount: number;
  innerShardCount: number | null;
  /** False only when no inventory snapshot exists for this account. */
  inventoryRecorded?: boolean;
}

/** A point-in-time inventory balance entered for one account. */
export interface InventoryBalance {
  dedicatedEggs: number;
  regularEggs: number;
  silverWan: number;
  /** Null means no observation was recorded for this resource. */
  innerShardCount: number | null;
}

/** Only accounts actually counted on this business day are present.
 * recordedAt is the latest cut-off on the day, never a substitute for a
 * missing account. Older full batches have a single shared cut-off. */
export interface InventoryDay {
  effectiveDate: string;
  recordedAt: string;
  accounts: Partial<Record<AccountId, InventoryBalance>>;
  accountTimes?: Partial<Record<AccountId, string>>;
}

export interface InventorySnapshot extends InventoryDay {
  accounts: Record<AccountId, InventoryBalance>;
}

export interface BeastConfig {
  eggPriceWan: number;
  /** Fixed system recovery price when an ordinary egg is sold. */
  eggSellPriceWan: number;
  costRules: BeastCostRule[];
  typeDefs: BeastTypeDef[];
  estimateRules: Array<{ key: string; label: string; priceWan: number }>;
  talismanMissingByFolder: Partial<Record<AccountId, string[]>>;
  innerShardRequirement: number;
  taskDefaultSettings: BeastTaskSettings;
  taskDefaultResources: Record<AccountId, BeastResource>;
  taskActionOrder: BeastTaskAction[];
}

export interface Catalog {
  version: number;
  generatedAt: string;
  accounts: Account[];
  pets: PetAsset[];
  equipment: EquipmentAsset[];
  skills: SkillDefinition[];
  evidence: EvidenceSource[];
  gemUpgradeSteps: GemUpgradeStep[];
  gemMarketSnapshots: GemMarketSnapshot[];
  beastConfig: BeastConfig;
}

export interface PetAnalysis {
  primary: string;
  tone: "magic" | "physical" | "speed" | "pending" | "";
  tags: string[];
  advice: string;
}

interface BeastGapItem extends BeastCostRule { kind: "confirmed" | "estimate" }
export interface BeastCostSummary {
  missing: BeastGapItem[];
  estimates: BeastGapItem[];
  totalWan: number;
  estimatedWan: number;
  totalWithEstimate: number;
  eggCount: number;
}

export interface PetView extends PetAsset {
  hp: number;
  attack: number;
  defense: number;
  speed: number;
  spirit: number;
  skillCount: number;
  life: string;
  attackApt: string;
  defenseApt: string;
  staminaApt: string;
  magicApt: string;
  speedApt: string;
  role: PetAnalysis;
  beastStage: string;
  beastCost?: BeastCostSummary;
  searchText: string;
}
