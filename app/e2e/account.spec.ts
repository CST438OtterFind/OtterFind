import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signInAs, stubBaseMap } from "./support";

/** PRD-1's account screen, and an accessibility scan of the pages the listing specs don't cover. */
async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`);
  expect(serious).toEqual([]);
}

test.beforeEach(async ({ page }) => stubBaseMap(page));

test("the feed shows your name, and changing it sticks", async ({ page, request }) => {
  // The other test account, so renaming it can't disturb tests running as the first one.
  await signInAs(page, request, "e2e-other@example.test");
  const name = `Otter ${Date.now()}`;

  await page.goto("/");
  await page.getByRole("link", { name: /Account$/ }).click();
  await page.getByLabel("Display name").fill(name);
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.goto("/");
  await expect(page.getByText(`Signed in as ${name} · Account`)).toBeVisible();

  await page.goto("/account");
  await page.getByLabel("Display name").fill("Other Otter");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
});

test("deleting your account asks first, and Cancel keeps it", async ({ page, request }) => {
  await signInAs(page, request);
  await page.goto("/account");

  await page.getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByText(/can't be undone/)).toBeVisible();
  await expectNoSeriousViolations(page);
  await page.getByRole("button", { name: "Cancel" }).click();

  await expect(page.getByRole("button", { name: "Delete account" })).toBeVisible();
});

test("the sign-in page has no serious violations", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Continue with Google")).toBeVisible();
  await expectNoSeriousViolations(page);
});
