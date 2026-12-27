import type { InventoryBalance } from "../../domain/types";
import { round } from "./figures";

export interface Resources {
  beasts: number;
  gems: number;
  eggs: number;
  shards: number;
}
interface Rates {
  silver: number | null;
  eggs: number;
  shards: number;
  eggPrice: number;
}

// One balance and one weekly budget per account. Naturally earned eggs
// replace purchases. A milestone includes every preceding milestone's cost.
export function forecast(need: Resources, balance: InventoryBalance | undefined, weekly: Rates) {
  const unknown =
    !balance ||
    balance.silverWan < 0 ||
    balance.dedicatedEggs < 0 ||
    balance.regularEggs < 0 ||
    (balance.innerShardCount ?? 0) < 0;
  const eggs = unknown ? null : Math.max(0, need.eggs - balance.dedicatedEggs - balance.regularEggs);
  const shards =
    unknown || balance.innerShardCount === null ? null : Math.max(0, need.shards - balance.innerShardCount);
  // Price today's shortfall once, after applying this account's egg inventory.
  // Future weekly drops only affect the time estimate, not today's purchase.
  const beastCost =
    eggs === null || (eggs && !weekly.eggPrice) ? null : round(need.beasts + eggs * weekly.eggPrice);
  const beastGap = beastCost === null || unknown ? null : round(Math.max(0, beastCost - balance.silverWan));
  const total = beastCost === null ? null : round(beastCost + need.gems);
  const gap = total === null || unknown ? null : round(Math.max(0, total - balance.silverWan));
  const silver = Math.max(0, weekly.silver ?? 0);
  const toBuy = (n: number) => Math.max(0, (eggs ?? 0) - Math.floor(n * weekly.eggs));
  function beastDuration() {
    if (!need.beasts && !need.eggs && !need.shards) return 0;
    if (unknown || eggs === null || (shards === null && need.shards)) return null;
    const enough = (n: number) => {
      if (Math.floor(n * weekly.shards) < (shards ?? 0)) return false;
      const buy = toBuy(n);
      if (buy && !weekly.eggPrice) return false;
      return balance.silverWan + n * silver + 1e-7 >= need.beasts + buy * weekly.eggPrice;
    };
    if (enough(0)) return 0;
    if (
      (shards && !weekly.shards) ||
      (eggs && !weekly.eggs && !weekly.eggPrice) ||
      (!silver && balance.silverWan < need.beasts + (weekly.eggs ? 0 : eggs * weekly.eggPrice))
    )
      return null;
    let hi = 1,
      lo = 0;
    while (!enough(hi)) {
      hi *= 2;
      if (!Number.isSafeInteger(hi)) return null;
    }
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (enough(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  }
  const beastWeeks = beastDuration();
  // Once the beast goal is met, later egg drops cannot refund eggs already
  // bought. Only the unspent balance rolls forward to the equipment target.
  let weeks = beastWeeks;
  if (need.gems) {
    if (unknown || beastWeeks === null) weeks = null;
    else {
      const spent = need.beasts + toBuy(beastWeeks) * weekly.eggPrice;
      const remaining = round(need.gems + spent - balance.silverWan - silver * beastWeeks);
      weeks = remaining <= 0 ? beastWeeks : silver ? beastWeeks + Math.ceil(remaining / silver - 1e-9) : null;
    }
  }
  return { eggs, shards, beastCost, beastGap, total, gap, beastWeeks, weeks, unknown };
}
