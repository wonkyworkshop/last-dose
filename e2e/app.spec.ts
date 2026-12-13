import { expect, test, type Page } from "@playwright/test";

async function addMedicine(page: Page) {
  await page.getByRole("button", { name: "Add your first medicine" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Medicine name").fill("Fictional test medicine");
  await dialog.getByLabel("Minimum gap (hours)").fill("4");
  await dialog.getByLabel("I checked these rules against my label.").check();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
}
const read = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("last-dose:v1")!));
const navigate = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).click();

test("taken, edited, undone and reloaded with a per-medicine next-dose estimate", async ({ page }, info) => {
  const external: string[] = [], errors: string[] = [];
  page.on("request", r => { if (!r.url().startsWith("http://127.0.0.1:4173")) external.push(r.url()); });
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("/");
  await addMedicine(page);
  await page.getByRole("button", { name: "Taken now" }).click();
  await page.getByRole("button", { name: "Save taken dose" }).click();
  await expect(page.getByText(/4 hour minimum gap/)).toBeVisible();
  const original = await read(page);
  expect(original.entries).toHaveLength(1);
  expect(original.sharedLimits).toBeUndefined();
  await page.reload();
  await expect(page.getByText(/4 hour minimum gap/)).toBeVisible();
  await navigate(page, "Timeline");
  await page.getByRole("button", { name: /^Edit entry/ }).click();
  await page.getByRole("dialog").getByLabel("Quantity", { exact: true }).fill("2");
  await page.getByRole("button", { name: "Save entry" }).click();
  expect((await read(page)).entries[0].quantity).toBe(2);
  expect((await read(page)).entries[0].time).toEqual(original.entries[0].time);
  await page.getByRole("button", { name: "Undo" }).click();
  expect((await read(page)).entries[0].quantity).toBe(1);
  await navigate(page, "Today");
  await page.screenshot({ path: info.outputPath("today.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test("approximate intake is kept without inventing a next-dose time", async ({ page }) => {
  await page.goto("/");
  await addMedicine(page);
  await page.getByRole("button", { name: "Log earlier" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("I do not know the exact time").check();
  await dialog.getByLabel("Time as you remember it").fill("yesterday morning");
  await dialog.getByRole("button", { name: "Save taken dose" }).click();
  await expect(page.getByText("Check the data")).toBeVisible();
  expect((await read(page)).entries[0].time).toEqual({ kind: "approximate", label: "yesterday morning" });
});

test("missed course slots extend the checklist until the target number is taken", async ({ page }) => {
  await page.goto("/");
  await addMedicine(page);
  await navigate(page, "Medicines");
  await page.getByRole("button", { name: "Add course" }).click();
  const start = await page.evaluate(() => {
    const day = new Date();
    day.setDate(day.getDate() - 4);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
  });
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Start date").fill(start);
  await dialog.getByLabel("Daily times").fill("08:00");
  await dialog.getByLabel("Number of doses to complete").fill("2");
  await dialog.getByRole("button", { name: "Create course" }).click();
  await page.getByRole("button", { name: "Edit course" }).click();
  await page.getByRole("dialog").getByLabel("Number of doses to complete").fill("2");
  await page.getByRole("button", { name: "Save course" }).click();
  expect((await read(page)).entries).toHaveLength(0);
  await navigate(page, "Today");
  await expect(page.getByText("0 / 2 taken")).toBeVisible();
  await page.getByRole("button", { name: "Mark missed" }).first().click();
  expect((await read(page)).courses[0].missed).toHaveLength(1);
  await expect(page.getByText("0 / 2 taken")).toBeVisible();
  await page.getByRole("button", { name: "Record taken" }).first().click();
  await page.getByRole("button", { name: "Save taken dose" }).click();
  expect((await read(page)).entries).toHaveLength(1);
  await expect(page.getByText("1 / 2 taken")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Record taken" }).first().click();
  await page.getByRole("button", { name: "Save taken dose" }).click();
  await expect(page.getByText("2 / 2 taken")).not.toBeVisible(); // completed courses move to Medicines
  await navigate(page, "Medicines");
  await expect(page.getByText("2 / 2 taken")).toBeVisible();
  await expect(page.getByText(/Course complete.*1 missed time/)).toBeVisible();
  expect((await read(page)).entries).toHaveLength(2);
});

test("a normal Taken now entry can explicitly count toward a course", async ({ page }) => {
  await page.goto("/");
  await addMedicine(page);
  await navigate(page, "Medicines");
  await page.getByRole("button", { name: "Add course" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Daily times").fill("08:00");
  await dialog.getByLabel("Number of doses to complete").fill("1");
  await dialog.getByRole("button", { name: "Create course" }).click();
  await navigate(page, "Today");
  await page.getByRole("button", { name: "Taken now" }).click();
  await page.getByLabel("Count toward course").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Save taken dose" }).click();
  expect((await read(page)).entries[0].courseId).toBe((await read(page)).courses[0].id);
  await navigate(page, "Medicines");
  await expect(page.getByText("1 / 1 taken")).toBeVisible();
});

test("incompatible old data is protected from overwrite", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("last-dose:v1", JSON.stringify({
    version: 1, medicines: [{ id: "a", name: "Old medicine", strength: "", ingredient: "old", quantity: 1, unit: "tablet", rules: { confirmed: true, minGapHours: 4 } }],
    sharedLimits: [], courses: [], entries: [
      { id: "taken", medicineId: "a", status: "taken", time: { kind: "exact", at: "2026-01-01T10:00:00Z" }, quantity: 1, unit: "tablet", note: "" },
      { id: "plan", medicineId: "a", status: "planned", time: { kind: "exact", at: "2026-01-02T10:00:00Z" }, quantity: 1, unit: "tablet", note: "" },
    ],
  })));
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("did not replace");
  await navigate(page, /^(Settings|Settings \/ About)$/);
  await expect(page.getByRole("button", { name: "Export raw stored data" })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("last-dose:v1")!).entries.length)).toBe(2);
});

test("Help and legal notices stay in the app", async ({ page }) => {
  await page.goto("/");
  await navigate(page, "Help");
  await expect(page.getByRole("heading", { name: "Record a dose" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Use a course" })).toBeVisible();
  await navigate(page, /^(Settings|Settings \/ About)$/);
  await expect(page.getByText(/^v\d+\.\d+\.\d+$/)).toBeVisible();
  await expect(page.getByText("Source commit")).toBeVisible();
  await expect(page.getByText("Build hash")).toBeVisible();
  await expect(page.getByText("Built", { exact: true })).toBeVisible();
  const button = page.getByRole("button", { name: "View notices" });
  await button.click();
  const dialog = page.getByRole("dialog", { name: "Third-party notices" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".license-text")).toContainText("SIL OPEN FONT LICENSE Version 1.1");
  await expect(dialog.locator(".license-text")).toContainText("THE SOFTWARE IS PROVIDED");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(button).toBeFocused();
});
