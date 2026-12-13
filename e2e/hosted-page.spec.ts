import { expect, test } from "@playwright/test";

test("the public page is a single local file with no tracker or external assets", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", request => requests.push(request.url()));
  await page.goto(new URL("../hosted-pages/index.html", import.meta.url).href);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Record what you took. Know when.");
  await expect(page.getByText("This page does not collect or save medicine data.")).toBeVisible();
  await page.getByRole("link", { name: "See how it works", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Keep a clear record of each dose." })).toBeVisible();
  await expect(page.getByRole("link", { name: "View repository", exact: true }))
    .toHaveAttribute("href", "https://github.com/wonkyworkshop/last-dose");
  expect(requests).toHaveLength(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
