import { createHash } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";
import { stubGoogleDiscovery } from "./support";

test.beforeEach(async ({ context }) => {
  await stubGoogleDiscovery(context);
});

async function mockGoogle(context: BrowserContext, conflict = false) {
  let challenge = "";
  await context.route("https://accounts.google.com/o/oauth2/v2/auth**", async (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("scope")?.split(" ")).toEqual(["openid", "email", "profile"]);
    challenge = url.searchParams.get("code_challenge")!;
    const callback = new URL(url.searchParams.get("redirect_uri")!);
    expect(callback.href).toBe("http://localhost:8081/auth");
    callback.searchParams.set("code", "test-google-code");
    callback.searchParams.set("state", url.searchParams.get("state")!);
    await route.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(callback.href)})</script>` });
  });
  await context.route("**/auth/google", async (route) => {
    const headers = {
      "Access-Control-Allow-Origin": "http://localhost:8081", "Access-Control-Allow-Headers": "content-type",
      "Access-Control-Allow-Methods": "POST",
    };
    if (route.request().method() === "OPTIONS") { await route.fulfill({ status: 204, headers }); return; }
    const body = route.request().postDataJSON();
    expect(body.code).toBe("test-google-code");
    expect(body.redirectUri).toBe("http://localhost:8081/auth");
    expect(createHash("sha256").update(body.codeVerifier).digest("base64url")).toBe(challenge);
    expect(route.request().headers().authorization).toBeUndefined();
    await route.fulfill({ status: conflict ? 409 : 200, headers, json: conflict
      ? { detail: "This email is already registered. Sign in with your original GitHub account." }
      : { token: "google-app-token", user: { id: 2, email: "student@example.test", displayName: "Student", role: "USER" } },
    });
  });
  await context.route("**/api/users/me", (route) => route.fulfill({
    headers: { "Access-Control-Allow-Origin": "http://localhost:8081", "Access-Control-Allow-Headers": "authorization" },
    json: { id: 2, email: "student@example.test", displayName: "Student", role: "USER" },
  }));
  // The home page's Messages badge. The fake token would get a 401 from the real API and sign the user out.
  await context.route("**/api/conversations/unread-count", (route) => route.fulfill({
    headers: { "Access-Control-Allow-Origin": "http://localhost:8081", "Access-Control-Allow-Headers": "authorization" },
    json: { count: 0 },
  }));
  await context.route("**/api/items", async (route) => route.fulfill({
    headers: { "Access-Control-Allow-Origin": "http://localhost:8081", "Access-Control-Allow-Headers": "authorization" }, json: [],
  }));
}

test("Google popup completes PKCE, saves the app JWT, survives reload and signs out", async ({ page, context }) => {
  await mockGoogle(context);
  await page.goto("/");
  const button = page.getByRole("button", { name: "Continue with Google" });
  await expect(button).toBeEnabled();
  const popupPromise = page.waitForEvent("popup");
  await button.click();
  const popup = await popupPromise;
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect.poll(() => popup.isClosed()).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("app_jwt"))).toBe("google-app-token");
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("app_jwt"))).toBeNull();
});

test("Google email conflict stays signed out and names the original provider", async ({ page, context }) => {
  await mockGoogle(context, true);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page.getByRole("alert")).toContainText("original GitHub account");
  expect(await page.evaluate(() => localStorage.getItem("app_jwt"))).toBeNull();
});

test("closing the Google popup leaves the user signed out", async ({ page, context }) => {
  await context.route("https://accounts.google.com/o/oauth2/v2/auth**", (route) => route.fulfill({
    contentType: "text/html", body: "<h1>Simulated Google sign-in</h1>",
  }));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
  const popupPromise = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  const popup = await popupPromise;
  await popup.waitForLoadState();
  await popup.close();
  await expect(page.getByRole("alert")).toContainText("cancelled");
  expect(await page.evaluate(() => localStorage.getItem("app_jwt"))).toBeNull();
});
