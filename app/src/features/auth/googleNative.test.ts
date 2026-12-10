import { GoogleSignin, isErrorWithCode, statusCodes } from "@react-native-google-signin/google-signin";
import { signInWithGoogleNative } from "./googleNative";

jest.mock("@react-native-google-signin/google-signin", () => ({
  GoogleSignin: { configure: jest.fn(), hasPlayServices: jest.fn(), signIn: jest.fn(), signOut: jest.fn() },
  isErrorWithCode: jest.fn((error) => typeof error?.code === "string"),
  statusCodes: { SIGN_IN_CANCELLED: "cancelled", IN_PROGRESS: "in_progress", PLAY_SERVICES_NOT_AVAILABLE: "no_play_services" },
}));
const originalId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = "web-client";
  jest.mocked(GoogleSignin.hasPlayServices).mockResolvedValue(true);
  jest.mocked(GoogleSignin.signOut).mockReset().mockResolvedValue(null);
  jest.mocked(GoogleSignin.signIn).mockResolvedValue({ type: "success", data: { idToken: "google-id-token" } } as Awaited<ReturnType<typeof GoogleSignin.signIn>>);
});
afterEach(() => {
  if (originalId === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  else process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = originalId;
});
it("configures once with the Web audience, checks Play Services and returns the ID token", async () => {
  expect(await signInWithGoogleNative()).toBe("google-id-token");
  expect(GoogleSignin.configure).toHaveBeenCalledWith({ webClientId: "web-client", offlineAccess: false });
  expect(GoogleSignin.hasPlayServices).toHaveBeenCalledWith({ showPlayServicesUpdateDialog: true });
  await signInWithGoogleNative();
  expect(GoogleSignin.configure).toHaveBeenCalledTimes(1);
});
it("does not sign in without a configured audience", async () => {
  delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  await expect(signInWithGoogleNative()).rejects.toThrow("unavailable");
  expect(GoogleSignin.signIn).not.toHaveBeenCalled();
});
it("returns null when the account chooser is cancelled", async () => {
  jest.mocked(GoogleSignin.signIn).mockResolvedValue({ type: "cancelled", data: null });
  expect(await signInWithGoogleNative()).toBeNull();
});
it("rejects missing ID tokens", async () => {
  jest.mocked(GoogleSignin.signIn).mockResolvedValue({ type: "success", data: { idToken: null } } as Awaited<ReturnType<typeof GoogleSignin.signIn>>);
  await expect(signInWithGoogleNative()).rejects.toThrow("did not return an ID token");
});
it("does not open sign-in when Play Services returns false", async () => {
  jest.mocked(GoogleSignin.hasPlayServices).mockResolvedValue(false);
  await expect(signInWithGoogleNative()).rejects.toThrow("Google Play Services");
  expect(GoogleSignin.signIn).not.toHaveBeenCalled();
});
it.each([
  [statusCodes.PLAY_SERVICES_NOT_AVAILABLE, "Google Play Services"],
  [statusCodes.IN_PROGRESS, "already in progress"],
  ["developer_error", "signing fingerprint"],
])("maps native error %s to a safe message", async (code, message) => {
  jest.mocked(GoogleSignin.signIn).mockRejectedValue({ code, privateToken: "do-not-expose" });
  await expect(signInWithGoogleNative()).rejects.toThrow(message);
});
it("handles older native cancellation errors", async () => {
  jest.mocked(GoogleSignin.signIn).mockRejectedValue({ code: statusCodes.SIGN_IN_CANCELLED });
  expect(await signInWithGoogleNative()).toBeNull();
});
it("hides unstructured native errors", async () => {
  jest.mocked(GoogleSignin.signIn).mockRejectedValue(new Error("private-details"));
  await expect(signInWithGoogleNative()).rejects.toThrow("Couldn't start Google sign-in");
  expect(isErrorWithCode).toHaveBeenCalled();
});

it("clears the previous Google selection before each explicit sign-in attempt", async () => {
  await signInWithGoogleNative();
  await signInWithGoogleNative();
  expect(GoogleSignin.signOut).toHaveBeenCalledTimes(2);
  const resets = jest.mocked(GoogleSignin.signOut).mock.invocationCallOrder;
  const prompts = jest.mocked(GoogleSignin.signIn).mock.invocationCallOrder;
  expect(resets[0]).toBeLessThan(prompts[0]);
  expect(prompts[0]).toBeLessThan(resets[1]);
  expect(resets[1]).toBeLessThan(prompts[1]);
});
it("does not reuse the previous account if clearing the SDK selection fails", async () => {
  jest.mocked(GoogleSignin.signOut).mockRejectedValue(new Error("internal"));
  await expect(signInWithGoogleNative()).rejects.toThrow("Couldn't start Google sign-in");
  expect(GoogleSignin.signIn).not.toHaveBeenCalled();
});
