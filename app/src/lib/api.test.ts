import {
  ApiError,
  apiBaseUrl,
  createListing,
  deleteAccount,
  deleteListing,
  exchangeGitHubCode,
  exchangeGoogleCode,
  exchangeGoogleIdToken,
  getBuildings,
  getConversation,
  getListing,
  getListings,
  getProfile,
  getTestAccountToken,
  listConversations,
  getUnreadCount,
  listMessages,
  markConversationRead,
  type NewListing,
  sendMessage,
  setSessionExpiredHandler,
  startConversation,
  updateDisplayName,
} from "./api";
import { tokenStore } from "./tokenStore";

jest.mock("./tokenStore", () => ({ tokenStore: { get: jest.fn() } }));

const storedToken = tokenStore.get as jest.Mock;

type FakeResponse = { ok: boolean; status: number; json: () => Promise<unknown> };

const respondWith = (status: number, body: unknown): FakeResponse => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

const fetchMock = jest.fn();

beforeEach(() => {
  fetchMock.mockReset();
  storedToken.mockReset().mockResolvedValue("the-token");
  setSessionExpiredHandler(() => {});
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe("apiBaseUrl", () => {
  it("uses the configured URL when there is one", () => {
    expect(apiBaseUrl("https://otterfind-api.example.test", "web")).toBe("https://otterfind-api.example.test");
  });

  it("drops a trailing slash so paths don't get a double slash", () => {
    expect(apiBaseUrl("https://otterfind-api.example.test/", "android")).toBe("https://otterfind-api.example.test");
  });

  it("defaults to localhost on web", () => {
    expect(apiBaseUrl(undefined, "web")).toBe("http://localhost:8080");
  });

  it("defaults to the host machine's address on Android, because localhost there is the emulator itself", () => {
    expect(apiBaseUrl(undefined, "android")).toBe("http://10.0.2.2:8080");
  });

  it("treats a blank value as not configured", () => {
    expect(apiBaseUrl("  ", "web")).toBe("http://localhost:8080");
  });
});

describe("exchangeGitHubCode", () => {
  const body = { code: "code", codeVerifier: "verifier", redirectUri: "http://localhost:8081/auth" };

  it("posts the exchange without attaching a previous app token", async () => {
    fetchMock.mockResolvedValue(respondWith(200, { token: "new-app-token", user: { id: 1 } }));
    await expect(exchangeGitHubCode(body)).resolves.toMatchObject({ token: "new-app-token" });
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/auth\/github$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
    expect(storedToken).not.toHaveBeenCalled();
  });

  it.each([null, {}, { token: "" }, { token: " " }])("rejects a malformed sign-in response", async (response) => {
    fetchMock.mockResolvedValue(respondWith(200, response));
    await expect(exchangeGitHubCode(body)).rejects.toMatchObject({ message: expect.stringContaining("invalid sign-in response") });
  });
});

describe("getBuildings", () => {
  it("returns the buildings from the API", async () => {
    const buildings = [{ id: 25, name: "Library", latitude: 36.65231, longitude: -121.79614 }];
    fetchMock.mockResolvedValue(respondWith(200, buildings));

    await expect(getBuildings()).resolves.toEqual(buildings);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/buildings$/);
  });

  it("uses the Problem Details message when the API reports an error", async () => {
    fetchMock.mockResolvedValue(respondWith(500, { title: "Internal Server Error", status: 500, detail: "Database is down" }));

    const error = await getBuildings().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 500, message: "Database is down" });
  });

  it("falls back to the title when a problem has no detail", async () => {
    fetchMock.mockResolvedValue(respondWith(503, { title: "Service Unavailable", status: 503 }));

    await expect(getBuildings()).rejects.toMatchObject({ status: 503, message: "Service Unavailable" });
  });

  it("has a readable message when an error response isn't JSON", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError("Unexpected token <");
      },
    });

    await expect(getBuildings()).rejects.toMatchObject({ status: 502, message: "The server returned an error (502)." });
  });

  it("explains a network failure instead of exposing the raw error", async () => {
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));

    await expect(getBuildings()).rejects.toMatchObject({ status: null, message: "Can't reach the server. Check your connection and try again." });
  });

  it("gives up after the timeout", async () => {
    fetchMock.mockImplementation(
      (_url: string, { signal }: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(Object.assign(new Error("Aborted"), { name: "AbortError" })));
        }),
    );

    await expect(getBuildings({ timeoutMs: 5 })).rejects.toMatchObject({
      status: null,
      message: "The server took too long to respond. Try again.",
    });
  });

  it("stays quiet about a request the caller cancelled", async () => {
    const controller = new AbortController();
    fetchMock.mockImplementation(
      (_url: string, { signal }: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(Object.assign(new Error("Aborted"), { name: "AbortError" })));
        }),
    );

    const request = getBuildings({ signal: controller.signal });
    controller.abort();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("listing requests", () => {
  const request = () => fetchMock.mock.calls[0] as [string, RequestInit];
  const headers = () => request()[1].headers as Record<string, string>;
  const newListing: NewListing = { title: "Grey tabby cat", listingType: "LOST", category: "PET", buildingId: 25 };

  it("sends the access token with every listing request", async () => {
    fetchMock.mockResolvedValue(respondWith(200, []));

    await getListings();

    expect(request()[0]).toMatch(/\/api\/items$/);
    expect(headers().Authorization).toBe("Bearer the-token");
  });

  it("doesn't send a token for public buildings", async () => {
    fetchMock.mockResolvedValue(respondWith(200, []));

    await getBuildings();

    expect(storedToken).not.toHaveBeenCalled();
    expect(headers().Authorization).toBeUndefined();
  });

  it("sends no header at all when no token is saved", async () => {
    storedToken.mockResolvedValue(null);
    fetchMock.mockResolvedValue(respondWith(200, []));

    await getListings();

    expect(headers().Authorization).toBeUndefined();
  });

  it("requests one listing by its ID", async () => {
    fetchMock.mockResolvedValue(respondWith(200, { id: 42 }));

    await expect(getListing(42)).resolves.toEqual({ id: 42 });
    expect(request()[0]).toMatch(/\/api\/items\/42$/);
  });

  it("posts a new listing as JSON", async () => {
    fetchMock.mockResolvedValue(respondWith(201, { id: 42 }));

    await expect(createListing(newListing)).resolves.toEqual({ id: 42 });

    expect(request()[1].method).toBe("POST");
    expect(JSON.parse(request()[1].body as string)).toEqual(newListing);
    expect(headers()["Content-Type"]).toBe("application/json");
  });

  it("keeps the field errors, so the form can show each one beside its field", async () => {
    const errors = [{ field: "title", message: "Title must be at least 4 characters" }];
    fetchMock.mockResolvedValue(respondWith(400, { title: "Bad Request", status: 400, detail: "Some fields are invalid.", errors }));

    await expect(createListing(newListing)).rejects.toMatchObject({ status: 400, fieldErrors: errors });
  });

  it("has no field errors on other failures", async () => {
    fetchMock.mockResolvedValue(respondWith(500, { title: "Internal Server Error", status: 500 }));

    await expect(createListing(newListing)).rejects.toMatchObject({ status: 500, fieldErrors: [] });
  });

  it("deletes a listing and expects no body back", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 204, json: async () => { throw new Error("No body"); } });

    await expect(deleteListing(42)).resolves.toBeUndefined();
    expect(request()[1].method).toBe("DELETE");
  });

  it("reports an expired session when the API rejects the token", async () => {
    const expired = jest.fn();
    setSessionExpiredHandler(expired);
    fetchMock.mockResolvedValue(respondWith(401, { title: "Unauthorized", status: 401 }));

    await expect(getListings()).rejects.toMatchObject({ status: 401 });
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it("doesn't end the session on other errors", async () => {
    const expired = jest.fn();
    setSessionExpiredHandler(expired);
    fetchMock.mockResolvedValue(respondWith(403, { title: "Forbidden", status: 403 }));

    await expect(deleteListing(42)).rejects.toMatchObject({ status: 403 });
    expect(expired).not.toHaveBeenCalled();
  });

  it("asks for a test account's token without sending one", async () => {
    fetchMock.mockResolvedValue(respondWith(200, { token: "minted" }));

    await expect(getTestAccountToken("e2e-user@example.test")).resolves.toBe("minted");

    expect(request()[0]).toMatch(/\/test\/token\?email=e2e-user%40example\.test$/);
    expect(headers().Authorization).toBeUndefined();
  });
});

describe("exchangeGoogleCode", () => {
  const body = { code: "google-code", codeVerifier: "verifier", redirectUri: "http://localhost:8081/auth" };
  it("posts the code and verifier without a prior app token", async () => {
    fetchMock.mockResolvedValue(respondWith(200, { token: "google-app-token", user: { id: 2 } }));
    await expect(exchangeGoogleCode(body)).resolves.toMatchObject({ token: "google-app-token" });
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/auth\/google$/);
    expect(fetchMock.mock.calls[0][1].body).toBe(JSON.stringify(body));
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });
  it("preserves a provider conflict message", async () => {
    fetchMock.mockResolvedValue(respondWith(409, { detail: "Sign in with GitHub." }));
    await expect(exchangeGoogleCode(body)).rejects.toMatchObject({ status: 409, message: "Sign in with GitHub." });
  });
});

describe("messaging requests", () => {
  const request = () => fetchMock.mock.calls[0] as [string, RequestInit];
  const headers = () => request()[1].headers as Record<string, string>;

  it("starts a conversation about a listing with a POST and no body", async () => {
    fetchMock.mockResolvedValue(respondWith(201, { id: 7 }));

    await expect(startConversation(12)).resolves.toEqual({ id: 7 });

    expect(request()[0]).toMatch(/\/api\/items\/12\/conversations$/);
    expect(request()[1].method).toBe("POST");
    expect(request()[1].body).toBeUndefined();
    expect(headers().Authorization).toBe("Bearer the-token");
  });

  it("lists the signed-in user's conversations with their token", async () => {
    fetchMock.mockResolvedValue(respondWith(200, []));

    await expect(listConversations()).resolves.toEqual([]);

    expect(request()[0]).toMatch(/\/api\/conversations$/);
    expect(headers().Authorization).toBe("Bearer the-token");
  });

  it("loads one conversation and its messages by ID", async () => {
    fetchMock.mockResolvedValueOnce(respondWith(200, { id: 7 })).mockResolvedValueOnce(respondWith(200, []));

    await expect(getConversation(7)).resolves.toEqual({ id: 7 });
    await expect(listMessages(7)).resolves.toEqual([]);

    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/conversations\/7$/);
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/api\/conversations\/7\/messages$/);
  });

  it("sends a message as JSON with only its text", async () => {
    fetchMock.mockResolvedValue(respondWith(201, { id: 31, text: "Is this yours?" }));

    await expect(sendMessage(7, "Is this yours?")).resolves.toMatchObject({ id: 31 });

    expect(request()[0]).toMatch(/\/api\/conversations\/7\/messages$/);
    expect(request()[1].method).toBe("POST");
    expect(JSON.parse(request()[1].body as string)).toEqual({ text: "Is this yours?" });
    expect(headers().Authorization).toBe("Bearer the-token");
  });

  it("keeps the API's message for a conversation that isn't yours", async () => {
    fetchMock.mockResolvedValue(respondWith(404, { title: "Not Found", status: 404, detail: "This conversation doesn't exist, or it isn't yours." }));

    await expect(listMessages(99)).rejects.toMatchObject({ status: 404, message: "This conversation doesn't exist, or it isn't yours." });
  });

  it("keeps the field error when the API refuses a message's text", async () => {
    const errors = [{ field: "text", message: "Write a message first." }];
    fetchMock.mockResolvedValue(respondWith(400, { title: "Bad Request", status: 400, detail: "Some fields are invalid.", errors }));

    await expect(sendMessage(7, " ")).rejects.toMatchObject({ status: 400, fieldErrors: errors });
  });

  it("marks a conversation read with a PUT naming the newest message shown", async () => {
    fetchMock.mockResolvedValue(respondWith(204, null));

    await expect(markConversationRead(7, 31)).resolves.toBeUndefined();

    expect(request()[0]).toMatch(/\/api\/conversations\/7\/read$/);
    expect(request()[1].method).toBe("PUT");
    expect(JSON.parse(request()[1].body as string)).toEqual({ lastReadMessageId: 31 });
    expect(headers().Authorization).toBe("Bearer the-token");
  });

  it("gets the number of conversations with unread messages", async () => {
    fetchMock.mockResolvedValue(respondWith(200, { count: 2 }));

    await expect(getUnreadCount()).resolves.toBe(2);

    expect(request()[0]).toMatch(/\/api\/conversations\/unread-count$/);
    expect(headers().Authorization).toBe("Bearer the-token");
  });
});

it("native Google verification sends only the ID token and no previous app JWT", async () => {
  const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(respondWith(200, { token: "app-jwt" }) as Response);
  expect((await exchangeGoogleIdToken("google-id-token")).token).toBe("app-jwt");
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/auth/google"), expect.objectContaining({
    method: "POST", body: JSON.stringify({ idToken: "google-id-token" }), headers: { "Content-Type": "application/json" },
  }));
});

describe("the account routes", () => {
  const sent = () => fetchMock.mock.calls[0] as [string, { method: string; headers: Record<string, string>; body?: string }];

  it("reads the signed-in user's account with the token", async () => {
    fetchMock.mockResolvedValue(respondWith(200, { id: 1, email: null, displayName: "Test Otter", role: "USER" }));

    await expect(getProfile()).resolves.toMatchObject({ displayName: "Test Otter" });

    const [url, options] = sent();
    expect(url).toMatch(/\/api\/users\/me$/);
    expect(options.headers.Authorization).toBe("Bearer the-token");
  });

  it("changes the name with a PATCH", async () => {
    fetchMock.mockResolvedValue(respondWith(200, { displayName: "New name" }));

    await updateDisplayName("New name");

    const [, options] = sent();
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body!)).toEqual({ displayName: "New name" });
  });

  it("deletes the account, which answers with no body", async () => {
    fetchMock.mockResolvedValue(respondWith(204, null));

    await expect(deleteAccount()).resolves.toBeUndefined();

    expect(sent()[1].method).toBe("DELETE");
  });
});
