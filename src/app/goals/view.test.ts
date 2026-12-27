import { describe, expect, it } from "vitest";
import { computed, createSSRApp, h, ref, type Component } from "vue";
import { renderToString } from "vue/server-renderer";
import { contextKey } from "../context";
import { blankBook } from "../model";
import { plan } from "./engine";
import Index from "./Index.vue";
import Budget from "./Budget.vue";
import Market from "./Market.vue";
import Settlement from "./Settlement.vue";

const book = blankBook();
const today = "2026-08-30";
const page = plan(book, today);

async function render(view: Component, props: Record<string, unknown>, focus = "") {
  const app = createSSRApp({ render: () => h(view, props) });
  const noop = () => {};
  app.provide(contextKey, {
    book: computed(() => book),
    today: computed(() => today),
    focus: ref(focus),
    go: noop,
    commit: async () => false,
    toast: noop,
    record: noop,
    inventory: noop,
    voidEntry: noop,
  });
  const context = { teleports: {} as Record<string, string> };
  const html = await renderToString(app, context);
  return html + Object.values(context.teleports).join("");
}

describe("养成入口", () => {
  it("计划、行情、预算与记录表单均不默认渲染游戏图片", async () => {
    const current = page.accounts[0];
    const views = await Promise.all([
      render(Index, {}),
      render(Index, {}, current.items[1].item.id),
      render(Index, {}, "upgrade|" + current.items[1].item.id),
      render(Budget, { page }),
      render(Market, { market: page.market }),
      render(Settlement, { goal: current.beasts[0].pending[0] }),
    ]);
    expect(views.join("")).not.toMatch(/<img[^>]*(?:ScreenShot_|source-skills|source-screenshots)/i);
    expect(views[0]).toContain("神兽毕业明细");
    expect(views[1]).toContain("宝石镶嵌明细");
    expect(views[1]).not.toContain("记录宝石镶嵌");
    expect(views[2]).toContain("记录宝石镶嵌");
    expect(views[4]).toContain("查看基准截图");
  });
  it("从首页进入指定账号或宝石目标时展示对应明细", async () => {
    const beasts = await render(Index, {}, "LG2");
    expect(beasts).toContain("LG2 · 神兽毕业");
    expect(beasts).not.toContain("操作记录");
    const accountGems = await render(Index, {}, "gem|PT");
    expect(accountGems).toContain("PT · 13 段目标");
    expect(accountGems).not.toContain("操作记录");
    expect(accountGems).toContain("宝石镶嵌明细");
    expect(accountGems).not.toContain("神兽毕业明细");
    const html = await render(Index, {}, "14");
    expect(html).toContain("录入库存");
    expect(html).toContain("宝石 14 段");
    expect(html).toContain("记镶嵌");
  });
  it("行情、预算及两种记账弹窗显示不同的录入单位", async () => {
    expect(await render(Market, { market: page.market })).toContain("银币 / 颗");
    expect(await render(Budget, { page })).toContain("周预算");
    expect(await render(Settlement, { goal: page.accounts[0].items[0] })).toContain("本次镶嵌");
    expect(await render(Settlement, { goal: page.accounts[0].beasts[0].pending[0] })).toContain(
      "记录神兽养成",
    );
  });
});
