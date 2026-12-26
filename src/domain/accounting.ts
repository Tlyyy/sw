import type { AccountId } from "./types";

/**
 * Quantities are kept in their native units. Silver is measured in 万; eggs
 * and inner shards are counts. `innerShards` is null only when an inventory
 * observation cannot provide that balance.
 */
export interface AccountingResources {
  silverWan: number;
  dedicatedEggs: number;
  regularEggs: number;
  innerShards: number | null;
}

type AccountingLegKind =
  | "expense"
  | "transfer-out"
  | "transfer-in"
  | "adjustment-increase"
  | "adjustment-decrease";

type AccountingEntryStatus = "confirmed" | "draft" | "void";

interface AccountingLeg {
  kind: AccountingLegKind;
  resources: AccountingResources;
  note?: string;
}

/**
 * An entry belongs to one account and may contain several resource legs. A
 * transfer is represented by paired entries (transfer-out and transfer-in)
 * so each account remains independently auditable.
 */
export interface AccountingEntry {
  id: string;
  accountId: AccountId;
  effectiveDate: string;
  /** When the spend/transfer actually occurred; used at same-day cut-offs. */
  occurredAt: string;
  /** Audit timestamp for creation or the latest replacement of this entry. */
  recordedAt: string;
  legs: AccountingLeg[];
  taskId?: string;
  /** Links paired transfer entries or related records created in one action. */
  groupId?: string;
  source?: string;
  status?: AccountingEntryStatus;
  note?: string;
}
