import { expect, test } from "@playwright/test";

test("各页贴合窗口宽度，大屏空账本的标题行和内容底边对齐", async ({ page }, testInfo) => {
  const desktop = testInfo.project.name === "desktop";
  const sizes = desktop
    ? [
        [2552, 1298],
        [1920, 1080],
        [1440, 900],
        [1100, 1000],
      ]
    : [[page.viewportSize()!.width, page.viewportSize()!.height]];

  await page.goto("/#/");
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    let firstLayout: number[] | undefined;
    for (const title of ["总览", "收支明细", "养成计划", "资产档案"]) {
      await page.getByRole("navigation").getByText(title, { exact: true }).click();
      await expect(page.locator("main h1")).toHaveText(title === "总览" ? "库存总览" : title);
      const box = await page.locator("main > .page").evaluate((root) => {
        const page = root.getBoundingClientRect();
        const mast = document.querySelector(".bar")!.getBoundingClientRect();
        const heading = root.querySelector("h1")!.getBoundingClientRect();
        const bottom = Math.max(
          ...Array.from(root.querySelectorAll(".panel"), (panel) => panel.getBoundingClientRect().bottom),
        );
        return {
          width: page.width,
          edges: [page.left, page.right],
          mast: [mast.left, mast.right],
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          vertical: [heading.top, bottom].map(Math.round),
          scroll: document.documentElement.scrollHeight,
        };
      });
      expect(box.overflow).toBeLessThanOrEqual(0);
      expect(box.width).toBeGreaterThan(width * 0.92);
      expect(box.edges).toEqual(box.mast);
      if (!desktop) continue;
      expect(box.scroll).toBe(height);
      expect(height - box.vertical[1]).toBeLessThanOrEqual(24);
      firstLayout ??= box.vertical;
      expect(box.vertical).toEqual(firstLayout);
      if (title === "总览") {
        const offsets = await page.locator(".primary-row").evaluate((row) => {
          const centers = (selector: string) =>
            Array.from(row.querySelectorAll(selector), (node) => {
              const rect = node.getBoundingClientRect();
              return rect.top + rect.height / 2;
            });
          const goals = centers(".growth .goal");
          return centers(".sheet tbody tr").map((y, i) => Math.abs(y - goals[i]));
        });
        expect(offsets).toHaveLength(5);
        expect(Math.max(...offsets)).toBeLessThan(2);
      }
    }
  }
});

test("记一笔切换类型时弹窗和保存按钮保持固定，矮屏可滚动到备注", async ({ page }) => {
  const { width, height } = page.viewportSize()!;
  await page.goto("/#/");
  await page.getByRole("button", { name: "记一笔", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "记一笔" });
  for (const h of [height, 450]) {
    await page.setViewportSize({ width, height: h });
    let baseline: number[] | undefined;
    for (const name of ["支出", "收入", "转账", "调整"]) {
      await dialog.getByRole("button", { name, exact: true }).click();
      const save = dialog.getByRole("button", { name: "保存" + name });
      const layout = await save.evaluate((button) => {
        const frame = button.closest("dialog")!.getBoundingClientRect();
        const action = button.getBoundingClientRect();
        return [frame.top, frame.bottom, action.left, action.top].map(Math.round);
      });
      baseline ??= layout;
      expect(layout).toEqual(baseline);
      await expect(dialog).toBeInViewport({ ratio: 0.999 });
    }
  }
  const note = dialog.getByLabel("用途或备注");
  await note.scrollIntoViewIfNeeded();
  await expect(note).toBeInViewport({ ratio: 0.99 });
  expect(await dialog.locator(".body").evaluate((body) => body.scrollTop)).toBeGreaterThan(0);
});
