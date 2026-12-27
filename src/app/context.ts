import { inject, type Ref, type ComputedRef, type InjectionKey } from "vue";
import type { AccountId } from "../domain/types";
import type { Book } from "./model";

export type Page = "home" | "ledger" | "goals" | "assets";
interface Context {
  today: ComputedRef<string>;
  book: ComputedRef<Book>;
  focus: Ref<string>;
  go: (page: Page, focus?: string) => void;
  commit: (label: string, edit: (draft: Book) => void) => Promise<boolean>;
  record: (account?: AccountId, date?: string) => void;
  inventory: (date?: string, account?: AccountId) => void;
  voidEntry: (id: string) => void;
  toast: (message: string) => void;
}
export const contextKey: InjectionKey<Context> = Symbol("日常台账");
export function useBook() {
  const context = inject(contextKey);
  if (!context) throw new Error("未打开账本");
  return context;
}
