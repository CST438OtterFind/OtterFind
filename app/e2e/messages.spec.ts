import { type APIRequestContext, expect, test } from "@playwright/test";
import { signInAs } from "./support";

/** Messaging (PRD-6) through the real web client, API and Postgres, with the seeded test accounts. */
const API = "http://localhost:8080";
const OTHER = "e2e-other@example.test";
const KEYS = "Car keys on lanyard";

/** Sends a message as Other Otter, the poster of the seeded car keys, straight through the API. */
async function replyAsOtherOtter(request: APIRequestContext, text: string) {
  const tokenResponse = await request.post(`${API}/test/token?email=${OTHER}`);
  expect(tokenResponse.ok()).toBe(true);
  const { token } = (await tokenResponse.json()) as { token: string };
  const headers = { Authorization: `Bearer ${token}` };

  const inbox = (await (await request.get(`${API}/api/conversations`, { headers })).json()) as {
    id: number;
    item: { title: string };
  }[];
  const keys = inbox.find((conversation) => conversation.item.title === KEYS);
  expect(keys).toBeDefined();

  const sent = await request.post(`${API}/api/conversations/${keys!.id}/messages`, { headers, data: { text } });
  expect(sent.status()).toBe(201);
}

const uniqueText = (words: string) => `${words} ${Date.now()}-${Math.floor(Math.random() * 1000)}`;

// Both tests write to the same seeded conversation, and the inbox previews only its newest message, so
// running them at once would let one test's reply hide the other's.
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page, request }) => {
  await signInAs(page, request);
});

test("a reply shows up in an open conversation without a reload", async ({ page, request }) => {
  await page.goto("/messages");
  await page.getByRole("button", { name: new RegExp(KEYS) }).click();
  // The inbox stays mounted behind the conversation, so take the newest match.
  await expect(page.getByText(/Yes, a blue tag/).last()).toBeVisible();

  const text = uniqueText("Still at the front desk");
  await replyAsOtherOtter(request, text);

  // The open conversation checks every 4 seconds.
  await expect(page.getByText(text).last()).toBeVisible({ timeout: 10_000 });
});

test("a reply shows up in the open inbox without a reload", async ({ page, request }) => {
  test.slow();
  await page.goto("/messages");
  await expect(page.getByRole("button", { name: new RegExp(KEYS) })).toBeVisible();

  const text = uniqueText("Come by before 5");
  await replyAsOtherOtter(request, text);

  // The inbox checks every 15 seconds.
  await expect(page.getByRole("button", { name: new RegExp(text) })).toBeVisible({ timeout: 25_000 });
});

test("the home page shows unread messages until the conversation is opened", async ({ page, request }) => {
  const text = uniqueText("Are you still around");
  await replyAsOtherOtter(request, text);

  await page.goto("/");
  await expect(page.getByRole("link", { name: /^Messages, \d+ unread$/ })).toBeVisible();

  await page.getByRole("link", { name: /^Messages/ }).click();
  const inboxRow = page.getByRole("button", { name: new RegExp(KEYS) });
  await expect(inboxRow).toHaveAccessibleName(/\d+ unread/);

  const markedRead = page.waitForResponse((response) => response.url().endsWith("/read") && response.request().method() === "PUT");
  await inboxRow.click();
  await expect(page.getByText(text).last()).toBeVisible();
  expect((await markedRead).status()).toBe(204);

  await page.goto("/");
  await expect(page.getByRole("link", { name: "Messages", exact: true })).toBeVisible();
});
