import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Database, House, Leaf, NotebookText } from "lucide-vue-next";
import type { Page } from "../context";

export const pages = {
  home: { title: "总览", icon: House },
  ledger: { title: "收支明细", icon: NotebookText },
  goals: { title: "养成计划", icon: Leaf },
  assets: { title: "资产档案", icon: Database },
} as const;

export function link(page: Page, focus = "") {
  const path = page === "home" ? "" : page;
  return "#/" + path + (focus ? "?view=" + encodeURIComponent(focus) : "");
}

export function useNavigation() {
  const page = ref<Page>("home");
  const focus = ref("");
  function read() {
    const [path, query] = location.hash.slice(2).split("?");
    const target = Object.hasOwn(pages, path) ? (path as Page) : "home";
    focus.value = new URLSearchParams(query).get("view") || "";
    page.value = target;
  }
  function go(target: Page, key = "") {
    const url = link(target, key);
    if (location.hash !== url) history.pushState(null, "", url);
    read();
    window.scrollTo({ top: 0 });
  }
  read();
  watch(
    page,
    (key) => {
      document.title = pages[key].title + " · 日常台账";
    },
    { immediate: true },
  );
  onMounted(() => window.addEventListener("hashchange", read));
  onBeforeUnmount(() => window.removeEventListener("hashchange", read));
  return { page, focus, go };
}
