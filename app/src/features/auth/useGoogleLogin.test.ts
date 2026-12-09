import { act, renderHook } from "@testing-library/react-native";
import { Platform } from "react-native";
import { fetchDiscoveryAsync, makeRedirectUri, useAuthRequest } from "expo-auth-session";
import * as Crypto from "expo-crypto";
import { ApiError, exchangeGoogleCode, exchangeGoogleIdToken } from "@/lib/api";
import { useSession } from "@/lib/session";
import { signInWithGoogleNative } from "./googleNative";
import { useGoogleLogin } from "./useGoogleLogin";

jest.mock("./googleNative", () => ({ signInWithGoogleNative: jest.fn() }));
jest.mock("expo-auth-session", () => ({
  useAuthRequest: jest.fn(),
  fetchDiscoveryAsync: jest.fn(),
  makeRedirectUri: jest.fn(() => "http://localhost:8081/auth"),
  CodeChallengeMethod: { S256: "S256" },
  ResponseType: { Code: "code" },
}));
jest.mock("expo-crypto", () => ({ randomUUID: jest.fn() }));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  exchangeGoogleCode: jest.fn(),
  exchangeGoogleIdToken: jest.fn(),
}));

const STATE = "00000000-0000-4000-8000-000000000001";
const NEXT_STATE = "00000000-0000-4000-8000-000000000002";
const VERIFIER = "a".repeat(43);
const prompt = jest.fn();
const signIn = jest.fn();
const exchange = jest.mocked(exchangeGoogleCode);
const originalClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(fetchDiscoveryAsync).mockResolvedValue({
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth", tokenEndpoint: "https://oauth2.googleapis.com/token",
  });
  jest.replaceProperty(Platform, "OS", "web");
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = "test-client";
  jest.mocked(Crypto.randomUUID).mockReset().mockReturnValue(NEXT_STATE).mockReturnValueOnce(STATE);
  jest.mocked(useSession).mockReturnValue({ status: "signedOut", signIn, signOut: jest.fn() });
  jest.mocked(useAuthRequest).mockImplementation((config) => [
    { state: config.state, codeVerifier: VERIFIER } as NonNullable<ReturnType<typeof useAuthRequest>[0]>,
    null,
    prompt,
  ]);
  prompt.mockReset().mockResolvedValue({ type: "success", params: { code: "test-code", state: STATE } });
  exchange.mockReset().mockResolvedValue({ token: "app-token", user: { id: 1, email: "otter@example.test", displayName: "Otter", role: "USER" } });
  signIn.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
  if (originalClientId === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  else process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = originalClientId;
});

it("requests a code with S256 PKCE and exchanges the original verifier and callback before saving the app token", async () => {
  const { result } = await renderHook(() => useGoogleLogin());
  expect(useAuthRequest).toHaveBeenCalledWith(expect.objectContaining({
    clientId: "test-client", scopes: ["openid", "email", "profile"], usePKCE: true,
    codeChallengeMethod: "S256", responseType: "code", state: STATE,
  }), expect.objectContaining({ authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth" }));
  expect(makeRedirectUri).toHaveBeenCalledWith({ scheme: "otterfind", path: "auth" });
  await act(() => result.current.signInWithGoogle());
  expect(exchange).toHaveBeenCalledWith({ code: "test-code", codeVerifier: VERIFIER, redirectUri: "http://localhost:8081/auth" });
  expect(signIn).toHaveBeenCalledWith("app-token");
  expect(result.current.error).toBeNull();
  expect(useAuthRequest).toHaveBeenLastCalledWith(expect.objectContaining({ state: NEXT_STATE }), expect.anything());
});

it.each(["cancel", "dismiss"])("handles %s without exchanging a code", async (type) => {
  prompt.mockResolvedValue({ type });
  const { result } = await renderHook(() => useGoogleLogin());
  await act(() => result.current.signInWithGoogle());
  expect(result.current.error).toContain("cancelled");
  expect(exchange).not.toHaveBeenCalled();
  expect(signIn).not.toHaveBeenCalled();
  expect(result.current.busy).toBe(false);
});

it.each([
  { type: "error", error: { code: "state_mismatch" } },
  { type: "success", params: { code: "code", state: "wrong-state" } },
  { type: "success", params: { state: STATE } },
])("rejects failed state validation or incomplete provider responses", async (response) => {
  prompt.mockResolvedValue(response);
  const { result } = await renderHook(() => useGoogleLogin());
  await act(() => result.current.signInWithGoogle());
  expect(exchange).not.toHaveBeenCalled();
  expect(signIn).not.toHaveBeenCalled();
  expect(result.current.error).toContain("could not be verified");
});

it("shows the API email-conflict message without establishing a session", async () => {
  exchange.mockRejectedValue(new ApiError("Sign in with your original GitHub account.", 409));
  const { result } = await renderHook(() => useGoogleLogin());
  await act(() => result.current.signInWithGoogle());
  expect(result.current.error).toBe("Sign in with your original GitHub account.");
  expect(signIn).not.toHaveBeenCalled();
});

it("explains a blocked popup without exposing raw provider errors", async () => {
  prompt.mockRejectedValue(new Error("raw-provider-error"));
  const { result } = await renderHook(() => useGoogleLogin());
  await act(() => result.current.signInWithGoogle());
  expect(result.current.error).toContain("Allow popups");
  expect(exchange).not.toHaveBeenCalled();
});

it("does not prompt without a configured public client ID", async () => {
  delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const { result } = await renderHook(() => useGoogleLogin());
  expect(result.current.ready).toBe(false);
  await act(() => result.current.signInWithGoogle());
  expect(prompt).not.toHaveBeenCalled();
  expect(result.current.error).toContain("unavailable");
});

it("waits for PKCE request preparation", async () => {
  jest.mocked(useAuthRequest).mockReturnValue([null, null, prompt]);
  const { result } = await renderHook(() => useGoogleLogin());
  expect(result.current.ready).toBe(false);
  await act(() => result.current.signInWithGoogle());
  expect(prompt).not.toHaveBeenCalled();
});

it("prevents a second click from opening another popup while sign-in is pending", async () => {
  let finish!: (value: unknown) => void;
  prompt.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const { result } = await renderHook(() => useGoogleLogin());
  let pending!: Promise<void>;
  await act(async () => { pending = result.current.signInWithGoogle(); });
  expect(result.current.busy).toBe(true);
  await act(() => result.current.signInWithGoogle());
  expect(prompt).toHaveBeenCalledTimes(1);
  await act(async () => { finish({ type: "cancel" }); await pending; });
});

it("handles discovery failure without crashing or opening a popup", async () => {
  jest.mocked(fetchDiscoveryAsync).mockRejectedValue(new Error("offline"));
  const { result } = await renderHook(() => useGoogleLogin());
  expect(result.current.ready).toBe(false);
  expect(result.current.error).toContain("Reload the page");
  await act(() => result.current.signInWithGoogle());
  expect(prompt).not.toHaveBeenCalled();
});

function android() {
  jest.replaceProperty(Platform, "OS", "android");
  jest.mocked(useAuthRequest).mockReturnValue([null, null, prompt]);
  jest.mocked(signInWithGoogleNative).mockReset().mockResolvedValue("google-id-token");
  jest.mocked(exchangeGoogleIdToken).mockReset().mockResolvedValue({ token: "native-app-jwt", user: { id: 1, email: null, displayName: "Otter", role: "USER" } });
}
it("Android uses native sign-in without discovery or PKCE and saves only the returned app JWT", async () => {
  android();
  const { result } = await renderHook(() => useGoogleLogin());
  expect(result.current.ready).toBe(true);
  await act(() => result.current.signInWithGoogle());
  expect(fetchDiscoveryAsync).not.toHaveBeenCalled();
  expect(prompt).not.toHaveBeenCalled();
  expect(exchange).not.toHaveBeenCalled();
  expect(exchangeGoogleIdToken).toHaveBeenCalledWith("google-id-token");
  expect(signIn).toHaveBeenCalledWith("native-app-jwt");
  expect(result.current.busy).toBe(false);
});
it("Android cancellation never calls the API or establishes a session", async () => {
  android();
  jest.mocked(signInWithGoogleNative).mockResolvedValue(null);
  const { result } = await renderHook(() => useGoogleLogin());
  await act(() => result.current.signInWithGoogle());
  expect(result.current.error).toContain("cancelled");
  expect(exchangeGoogleIdToken).not.toHaveBeenCalled();
  expect(signIn).not.toHaveBeenCalled();
});
it("Android preserves the API's original-provider conflict message", async () => {
  android();
  jest.mocked(exchangeGoogleIdToken).mockRejectedValue(new ApiError("Sign in with your original GitHub account.", 409));
  const { result } = await renderHook(() => useGoogleLogin());
  await act(() => result.current.signInWithGoogle());
  expect(result.current.error).toContain("original GitHub");
  expect(signIn).not.toHaveBeenCalled();
});
it("Android blocks duplicate account choosers", async () => {
  android();
  let finish!: (token: string | null) => void;
  jest.mocked(signInWithGoogleNative).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const { result } = await renderHook(() => useGoogleLogin());
  let pending!: Promise<void>;
  await act(async () => { pending = result.current.signInWithGoogle(); });
  expect(result.current.busy).toBe(true);
  await act(() => result.current.signInWithGoogle());
  expect(signInWithGoogleNative).toHaveBeenCalledTimes(1);
  await act(async () => { finish(null); await pending; });
});
it("Android stays disabled without the Web client ID", async () => {
  android();
  delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const { result } = await renderHook(() => useGoogleLogin());
  expect(result.current.ready).toBe(false);
  await act(() => result.current.signInWithGoogle());
  expect(signInWithGoogleNative).not.toHaveBeenCalled();
});
it("Android shows safe native failures without web popup instructions", async () => {
  android();
  jest.mocked(signInWithGoogleNative).mockRejectedValue(new Error("internal"));
  const { result } = await renderHook(() => useGoogleLogin());
  await act(() => result.current.signInWithGoogle());
  expect(result.current.error).toBe("Couldn't finish Google sign-in. Please try again.");
  expect(signIn).not.toHaveBeenCalled();
});

it("Android can retry with a different Google account after an API email conflict", async () => {
  android();
  jest.mocked(signInWithGoogleNative).mockResolvedValueOnce("github-email-token").mockResolvedValueOnce("other-google-token");
  jest.mocked(exchangeGoogleIdToken).mockRejectedValueOnce(new ApiError("Sign in with your original GitHub account.", 409));
  const { result } = await renderHook(() => useGoogleLogin());
  await act(() => result.current.signInWithGoogle());
  expect(result.current.error).toContain("original GitHub");
  expect(result.current.ready).toBe(true);
  expect(result.current.busy).toBe(false);
  expect(signIn).not.toHaveBeenCalled();
  await act(() => result.current.signInWithGoogle());
  expect(exchangeGoogleIdToken).toHaveBeenNthCalledWith(1, "github-email-token");
  expect(exchangeGoogleIdToken).toHaveBeenNthCalledWith(2, "other-google-token");
  expect(signIn).toHaveBeenCalledWith("native-app-jwt");
  expect(result.current.error).toBeNull();
  expect(result.current.busy).toBe(false);
});
