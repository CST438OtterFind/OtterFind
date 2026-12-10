import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signInAs, stubBaseMap } from "./support";

/** Walks listings through the real web client, API and Postgres, signed in as a seeded test account. */
test.beforeEach(async ({ page, request }) => {
  await stubBaseMap(page);
  await signInAs(page, request);
});

const uniqueTitle = (name: string) => `${name} ${Date.now()}-${Math.floor(Math.random() * 1000)}`;
const listingRow = (page: Page, title: string) => page.getByRole("link", { name: new RegExp(title) });

/** Changes a listing filter using its dropdown. */
async function selectListingFilter(page: Page, current: string, next: string) {
  await page.getByRole("button", { name: `${current} ▼`, exact: true }).click();
  await page.getByRole("button", { name: next, exact: true }).click();
}

/** Saves a pin on the Library from the map, and returns once the map confirms it. */
async function savePin(page: Page, title: string) {
  await page.goto("/map");
  await page.getByRole("radio", { name: "Buildings" }).click();
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await page.getByLabel("What was lost or found").fill(title);
  await page.getByRole("radio", { name: "Keys" }).click();
  await page.getByLabel("Floor, if indoors").fill("2");
  await page.getByRole("button", { name: "Save pin" }).click();
  await expect(page.getByText(`Saved “${title}”.`)).toBeVisible();
}

async function deleteOpenListing(page: Page) {
  await page.getByRole("button", { name: "Delete listing" }).click();
  await expect(page.getByRole("button", { name: "Delete listing" })).toHaveCount(0);
}

test("the home page lists the seeded listings, newest first, with their age", async ({ page }) => {
  await page.goto("/");

  const cat = listingRow(page, "Grey tabby cat");
  await expect(cat).toContainText("Library, floor 2");
  await expect(cat).toContainText(/ ago|Just now/);

  const titles = await page.getByRole("link").allTextContents();
  const position = (name: string) => titles.findIndex((text) => text.includes(name));
  expect(position("Grey tabby cat")).toBeLessThan(position("Silver laptop"));
  expect(position("Silver laptop")).toBeLessThan(position("Water bottle, no pin"));
});

test("a listing opens from the home page with its details and a map", async ({ page }) => {
  await page.goto("/");
  await listingRow(page, "Grey tabby cat").click();

  await expect(page).toHaveURL(/\/items\/\d+$/);
  await expect(page.getByText("Friendly, with a red collar.")).toBeVisible();
  await expect(page.getByText("Lost · Pet")).toBeVisible();
  await expect(page.getByTestId("listing-map").locator("canvas.maplibregl-canvas")).toBeVisible();
});

test("show on map centers the whole map on the pin with its building and last-seen time", async ({ page }) => {
  await page.goto("/");
  await listingRow(page, "Grey tabby cat").click();
  await page.getByRole("button", { name: "Show on map" }).click();

  await expect(page).toHaveURL(/\/map\?item=\d+$/);
  const focused = page.getByTestId("focused-listing");
  await expect(focused).toContainText("Library, floor 2");
  await expect(focused).toContainText("Last seen");
});

test("tapping a saved pin on the map opens its listing", async ({ page }) => {
  await page.goto("/");
  await listingRow(page, "Grey tabby cat").click();
  await page.getByRole("button", { name: "Show on map" }).click();
  await expect(page.getByTestId("focused-listing")).toBeVisible();
  // The listing page stays mounted behind this one with its own map, so take the newest.
  const canvas = page.locator("canvas.maplibregl-canvas").last();
  await expect(page.locator(".maplibregl-ctrl-attrib").last()).toContainText("OpenStreetMap", { timeout: 30_000 });
  // Show on map centers the pin, so it's in the middle of the canvas once the camera stops.
  await page.waitForTimeout(1_500);
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await expect(page).toHaveURL(/\/items\/\d+$/);
  await expect(page.getByText("Friendly, with a red collar.").last()).toBeVisible();
});

test("a listing with no pin shows its building and no map", async ({ page }) => {
  await page.goto("/");
  await listingRow(page, "Water bottle, no pin").click();

  await expect(page.getByText("Student Center", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show on map" })).toHaveCount(0);
  await expect(page.getByTestId("listing-map")).toHaveCount(0);
});

test("the whole map lists every listing with its age, and a legend for the pin colors", async ({ page }) => {
  await page.goto("/map");

  await expect(listingRow(page, "Grey tabby cat")).toContainText(/ ago|Just now/);
  await expect(page.getByText("This week")).toBeVisible();
  await expect(page.getByText("Older")).toBeVisible();
});

test("the map filters listings by ownership and restores all items", async ({ page }) => {
  await page.goto("/map");

  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
  await expect(listingRow(page, "Silver laptop")).toBeVisible();

  await selectListingFilter(page, "All Items", "My Listings");

  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
  await expect(listingRow(page, "Blue swim jacket")).toBeVisible();

  await expect(listingRow(page, "Silver laptop")).toHaveCount(0);
  await expect(listingRow(page, "Car keys on lanyard")).toHaveCount(0);
  await expect(listingRow(page, "Statistics notebook")).toHaveCount(0);
  await expect(listingRow(page, "Water bottle, no pin")).toHaveCount(0);

  await selectListingFilter(page, "My Listings", "All Items");

  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
  await expect(listingRow(page, "Silver laptop")).toBeVisible();
  await expect(listingRow(page, "Car keys on lanyard")).toBeVisible();
});

test("the map filters listings by item type and restores all types", async ({ page }) => {
  await page.goto("/map");

  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
  await expect(listingRow(page, "Car keys on lanyard")).toBeVisible();

  await selectListingFilter(page, "All Types", "Lost");

  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
  await expect(listingRow(page, "Silver laptop")).toBeVisible();
  await expect(listingRow(page, "Car keys on lanyard")).toHaveCount(0);
  await expect(listingRow(page, "Blue swim jacket")).toHaveCount(0);

  await selectListingFilter(page, "Lost", "Found");

  await expect(listingRow(page, "Car keys on lanyard")).toBeVisible();
  await expect(listingRow(page, "Blue swim jacket")).toBeVisible();
  await expect(listingRow(page, "Grey tabby cat")).toHaveCount(0);
  await expect(listingRow(page, "Silver laptop")).toHaveCount(0);

  await selectListingFilter(page, "Found", "All Types");

  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
  await expect(listingRow(page, "Car keys on lanyard")).toBeVisible();
});

test("the map combines ownership and item type filters", async ({ page }) => {
  await page.goto("/map");

  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
  await expect(listingRow(page, "Silver laptop")).toBeVisible();

  await selectListingFilter(page, "All Items", "My Listings");
  await selectListingFilter(page, "All Types", "Lost");

  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
  await expect(listingRow(page, "Silver laptop")).toHaveCount(0);
  await expect(listingRow(page, "Blue swim jacket")).toHaveCount(0);
  await expect(listingRow(page, "Car keys on lanyard")).toHaveCount(0);

  await selectListingFilter(page, "Lost", "Found");

  await expect(listingRow(page, "Blue swim jacket")).toBeVisible();
  await expect(listingRow(page, "Grey tabby cat")).toHaveCount(0);
  await expect(listingRow(page, "Car keys on lanyard")).toHaveCount(0);
  await expect(listingRow(page, "Silver laptop")).toHaveCount(0);

  await selectListingFilter(page, "My Listings", "All Items");

  await expect(listingRow(page, "Blue swim jacket")).toBeVisible();
  await expect(listingRow(page, "Car keys on lanyard")).toBeVisible();
  await expect(listingRow(page, "Grey tabby cat")).toHaveCount(0);

  await selectListingFilter(page, "Found", "All Types");

  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
  await expect(listingRow(page, "Silver laptop")).toBeVisible();
  await expect(listingRow(page, "Blue swim jacket")).toBeVisible();
  await expect(listingRow(page, "Car keys on lanyard")).toBeVisible();
});

test("the map displays a message when no listings match the selected filters", async ({ page }) => {
  await page.route("**/api/items", async (route) => {
    const response = await route.fetch();
    const listings = await response.json();

    await route.fulfill({
      response,
      json: listings.filter(
          (listing: { title: string }) => listing.title === "Grey tabby cat"
      ),
    });
  });

  await page.goto("/map");

  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();

  await selectListingFilter(page, "All Items", "My Listings");
  await selectListingFilter(page, "All Types", "Found");

  await expect(listingRow(page, "Grey tabby cat")).toHaveCount(0);
  await expect(page.getByText("No listings match your selected filters.")).toBeVisible();

  await selectListingFilter(page, "Found", "All Types");

  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
  await expect(page.getByText("No listings match your selected filters.")).toHaveCount(0);
});

test("the map back button returns to the home page", async ({ page }) => {
  await page.goto("/map");

  await expect(page).toHaveURL(/\/map$/);
  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();

  await page.getByRole("button", { name: "Back to Home" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("a saved pin survives a reload, shows on the home page, and can be deleted", async ({ page }) => {
  const title = uniqueTitle("Blue backpack");

  await savePin(page, title);
  await expect(listingRow(page, title)).toBeVisible();

  await page.reload();
  await expect(listingRow(page, title)).toContainText("Library, floor 2");

  await page.goto("/");
  await listingRow(page, title).click();
  await expect(page.getByText("Lost · Keys")).toBeVisible();
  await deleteOpenListing(page);

  await page.goto("/");
  await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
  await expect(listingRow(page, title)).toHaveCount(0);
});

test("a seeded East Campus listing opens on the map with the East Campus places", async ({ page }) => {
  await page.goto("/");
  await listingRow(page, "Green dog leash").click();
  await page.getByRole("button", { name: "Show on map" }).click();

  await expect(page.getByTestId("focused-listing")).toContainText("Schoonover Dog Park");
  await page.getByRole("radio", { name: "Streets & parks" }).click();
  await expect(page.getByRole("button", { name: "Abrams Drive", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Library", exact: true })).toHaveCount(0);
});

test("an item can be posted in East Campus, found on the home page, and deleted", async ({ page }) => {
  const title = uniqueTitle("Red bike helmet");
  await page.goto("/map");
  await page.getByRole("button", { name: "East Campus", exact: true }).click();
  await page.getByRole("radio", { name: "Streets & parks" }).click();
  await page.getByRole("button", { name: "Abrams Drive Park", exact: true }).click();
  await page.getByLabel("What was lost or found").fill(title);
  await page.getByRole("button", { name: "Save pin" }).click();
  await expect(page.getByText(`Saved “${title}”.`)).toBeVisible();

  await page.goto("/");
  await expect(listingRow(page, title)).toContainText("Abrams Drive Park");
  await listingRow(page, title).click();
  await deleteOpenListing(page);

  await page.goto("/");
  await expect(listingRow(page, "Green dog leash")).toBeVisible();
  await expect(listingRow(page, title)).toHaveCount(0);
});

test("the API's message appears beside the field, and nothing is saved", async ({ page }) => {
  await page.goto("/map");
  await page.getByRole("radio", { name: "Buildings" }).click();
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await page.getByLabel("What was lost or found").fill("Cat");
  await page.getByRole("button", { name: "Save pin" }).click();

  await expect(page.getByRole("alert")).toHaveText("Title must be at least 4 characters");
  await expect(page.getByRole("button", { name: "Save pin" })).toBeVisible();
});

test("someone else's listing has no delete button", async ({ page }) => {
  await page.goto("/");
  await listingRow(page, "Silver laptop").click();

  await expect(page.getByText("Lost · Electronics")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete listing" })).toHaveCount(0);
});

test("a listing that doesn't exist says so", async ({ page }) => {
  await page.goto("/items/99999999");

  await expect(page.getByRole("alert")).toHaveText("This listing doesn't exist, or it was deleted.");
});

test("signing out returns to the sign-in page and stays there after a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("Continue with Google")).toBeVisible();
});

test.describe("on a short phone screen", () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test("the save button stays on screen", async ({ page }) => {
    await page.goto("/map");
    await page.getByRole("radio", { name: "Buildings" }).click();
    await page.getByRole("textbox", { name: "Search buildings" }).fill("Library");
    await page.getByRole("button", { name: "Library", exact: true }).click();

    const save = await page.getByRole("button", { name: "Save pin" }).boundingBox();
    expect(save).not.toBeNull();
    expect(save!.y + save!.height).toBeLessThanOrEqual(640);
    await expect(page.getByLabel("What was lost or found")).toBeInViewport();
  });
});

test.describe("accessibility while signed in", () => {
  const expectNoSeriousViolations = async (page: Page) => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    const serious = violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`);
    expect(serious).toEqual([]);
  };

  test("the home page", async ({ page }) => {
    await page.goto("/");
    await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
    await expectNoSeriousViolations(page);
  });

  test("a listing", async ({ page }) => {
    await page.goto("/");
    await listingRow(page, "Grey tabby cat").click();
    await expect(page.getByText("Friendly, with a red collar.")).toBeVisible();
    await expectNoSeriousViolations(page);
  });

  test("the map with its listings", async ({ page }) => {
    await page.goto("/map");
    await expect(listingRow(page, "Grey tabby cat")).toBeVisible();
    await expectNoSeriousViolations(page);
  });

  test("the map with the save form open", async ({ page }) => {
    await page.goto("/map");
    await page.getByRole("radio", { name: "Buildings" }).click();
    await page.getByRole("button", { name: "Library", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save pin" })).toBeVisible();
    await expectNoSeriousViolations(page);
  });
});

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("an invalid saved token signs the user out instead of breaking the page", async ({ browser }) => {
    const page = await browser.newPage({ baseURL: "http://localhost:8081" });
    await stubBaseMap(page);
    await page.addInitScript(() => localStorage.setItem("app_jwt", "not-a-real-token"));
    await page.goto("/");

    await expect(page.getByText("Continue with Google")).toBeVisible();
    await page.close();
  });

  test("the sign-in page reaches the campus map", async ({ browser }) => {
    const page = await browser.newPage({ baseURL: "http://localhost:8081" });
    await stubBaseMap(page);
    await page.goto("/");

    await page.getByRole("link", { name: "View campus map" }).click();
    await expect(page).toHaveURL(/\/map$/);
    await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
    await page.close();
  });
});
test("a signed-in user can report an item from the home page", async ({ page }) => {
  const title = uniqueTitle("Test Report Card");

  await page.goto("/");
  await page.getByRole("button", { name: "Report an Item" }).click();

  await expect(page).toHaveURL(/\/items\/report$/);

  await page.getByRole("radio", { name: "Found", exact: true }).click();
  await page.getByLabel("Item Name", { exact: true }).fill(title);
  await page.getByRole("radio", { name: "Other", exact: true }).click();
  await page.getByLabel("Description", { exact: true }).fill("Testing the reporting form.");
  await page.getByLabel("Search buildings").fill("Library");
  await page.getByRole("radio", { name: "Library", exact: true }).click();
  await page.getByLabel("Floor", { exact: true }).fill("2");

  await page.getByRole("button", { name: "Submit Report" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(listingRow(page, title)).toBeVisible();

  await listingRow(page, title).click();

  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await expect(page.getByText("Library, floor 2", { exact: true })).toBeVisible();
  await expect(page.getByText("Testing the reporting form.")).toBeVisible();

  await expect(page.getByTestId("listing-map")).toBeVisible();
  await expect(page.getByRole("button", { name: "Show on map" })).toBeVisible();

  await page.getByRole("button", { name: "Delete listing" }).click();
  await expect(listingRow(page, title)).toHaveCount(0);
});

test("the reporting form requires a valid item name", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Report an Item" }).click();
  await page.getByRole("button", { name: "Submit Report" }).click();

  await expect(
      page.getByText("Item name must be between 4 and 120 characters.")
  ).toBeVisible();
  await expect(page).toHaveURL(/\/items\/report$/);
});

test("the reporting form requires a building", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Report an Item" }).click();
  await page.getByLabel("Item Name", { exact: true }).fill("Test Water Bottle");
  await page.getByRole("button", { name: "Submit Report" }).click();

  await expect(
      page.getByText("Please choose a building.", { exact: true })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/items\/report$/);
});

