import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test.use({
  channel: "chrome",
  baseURL: process.env.TEST_URL || "http://127.0.0.1:5173",
  viewport: { width: 1440, height: 1000 },
});
test("project lifecycle and persistent report", async ({ page }) => {
  test.setTimeout(60000);
  page.setDefaultTimeout(6000);
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && !msg.text().includes("401 (Unauthorized)"))
      errors.push(msg.location().url.split("?")[0] + " " + msg.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const link = (name: string) =>
    page.getByRole("link", { name, exact: true }).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const save = async () => {
    await button("Save").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  let resume!: () => void;
  const pending = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route(
    "**/api/v1/auth/session",
    async (route) => {
      await pending;
      await route.continue();
    },
    { times: 1 },
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Loading workspace…")).toBeVisible();
  resume();
  await button("Create account").click();
  await expect(field("Name")).toBeVisible();
  await button("Back to sign in").click();
  await field("Email").fill("alex@example.com");
  await field("Password").fill("incorrect123");
  await button("Sign in").click();
  await expect(page.getByText("Incorrect email or password")).toBeVisible();
  await field("Password").fill("DemoFlow!27");
  await button("Sign in").click();
  await expect(
    page.getByText("Active projects", { exact: true }).first(),
  ).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(page.getByText("Incorrect email or password")).toHaveCount(0);
  await page.waitForTimeout(1600);
  await page.screenshot({ path: "test-results/dashboard.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(button("Menu")).toBeVisible();
  await page.waitForTimeout(1800);
  await page.screenshot({ path: "test-results/mobile.png" });
  await button("Menu").click();
  await link("My Tasks");
  await field("Search tasks").fill("NoMatchingTask98765");
  await expect(page.getByText("No matching tasks")).toBeVisible();
  await field("Search tasks").fill("");
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await button("Collapse sidebar").click();
  await button("Collapse sidebar").click();
  await button("Toggle theme").click();
  await link("Kanban Board");
  await expect(page.locator(".lane")).toHaveCount(4);
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/board.png" });
  await button("Toggle theme").click();
  await link("Reports");
  await expect(button("Generate report")).toBeVisible();
  await link("Team");
  await page
    .locator("button")
    .filter({ hasText: "Priya Shah" })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toContainText("priya@example.com");
  await page.keyboard.press("Escape");
  await link("Settings");
  await button("Edit profile").click();
  await save();
  await button("Search workspace").click();
  await field("Projects, stories and tasks").fill("Customer Portal");
  await page.getByText("Open Customer Portal Modernization").click();
  await page.locator("nav").getByText("Activity").click();
  await expect(page.getByText("Recent activity")).toBeVisible();
  await button("Create").click();
  await button("Close").click();
  await page.locator("aside").getByRole("link", { name: "Projects" }).click();
  await button("New project").click();
  const key = "Q" + Date.now().toString().slice(-7);
  await field("Project name").fill("QA " + key);
  await page.getByLabel("Key (").fill(key);
  await save();
  await field("Search projects").fill(key);
  await page.getByText("QA " + key, { exact: true }).click();
  await button("Edit project").click();
  await field("Description").fill("Payment review");
  await save();
  await expect(page.getByText("Payment review")).toBeVisible();
  await button("Add member").click();
  await field("Registered email").fill("priya@example.com");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Add member" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await link("Backlog");
  await button("New story").click();
  await field("Title").fill("Checkout flow");
  await save();
  await page.locator("summary").filter({ hasText: "Checkout flow" }).click();
  await button("Edit story").click();
  await field("Story points").fill("8");
  await save();
  await expect(page.locator("details.panel")).toContainText("8 pts");
  for (const name of ["Validate order", "Confirm receipt"]) {
    await button("Add task").click();
    await field("Title").fill(name);
    await page
      .locator("select[name=assignee_id]")
      .selectOption({ label: "Priya Shah" });
    await save();
  }
  await page.getByRole("button", { name: /Validate order/ }).click();
  await page.locator("select[name=priority]").selectOption("High");
  await field("Due date").fill("2027-02-01");
  await save();
  await link("Kanban");
  await field("All priorities").selectOption("High");
  await expect(page.getByText("Confirm receipt")).toHaveCount(0);
  const status = page.locator(".task select").first();
  await status.selectOption("In Progress");
  await expect(page.locator(".lane").nth(1)).toContainText("Validate order");
  const handle = page.locator(".grip").first();
  const dest = page.locator(".lane").last();
  await handle.hover();
  await page.mouse.down();
  const box = (await dest.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 110, { steps: 25 });
  const moved = page.waitForResponse((r) => r.url().endsWith("/move"), {
    timeout: 6000,
  });
  await page.mouse.up();
  expect((await moved).ok()).toBeTruthy();
  await page.reload();
  await expect(dest).toContainText("Validate order");
  await page.locator("nav").getByText("Overview").click();
  await expect(page.getByText("50%", { exact: true })).toBeVisible();
  await page.locator("nav").getByText("Reports").click();
  const response = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith("/reports"),
  );
  await button("Generate report").click();
  const queued = await response;
  expect(queued.status()).toBe(202);
  expect(await queued.json()).toMatchObject({
    id: expect.any(Number),
    status: "QUEUED",
  });
  await expect(page.locator(".badge.COMPLETED")).toBeVisible({
    timeout: 15000,
  });
  const download = page.waitForEvent("download");
  await page.getByText("Download CSV").click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv).toContain("50.0%");
  expect(csv).toContain("Validate order");
  expect(csv).toContain("QA " + key);
  await page.getByLabel("Notifications", { exact: true }).click();
  await page
    .locator(".pop[open] button:not(.link):enabled")
    .first()
    .click({ timeout: 18000 });
  await button("Mark all as read").click();
  await expect(page.locator("sup")).toHaveCount(0);
  await page.locator("nav").getByText("Team").click();
  page.once("dialog", (d) => d.accept());
  await button("Remove").click();
  await expect(button("Remove")).toHaveCount(0);
  await button("Edit project").click();
  page.once("dialog", (d) => d.accept());
  await button("Delete").click();
  await expect(page.getByText("Return to projects")).toBeVisible();
  await link("Settings");
  await button("Sign out").click();
  await expect(button("Sign in")).toBeVisible();
  await page.goto((process.env.TEST_API || "http://127.0.0.1:8000") + "/docs");
  await expect(
    page.getByText("AgileFlow", { exact: false }).first(),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
