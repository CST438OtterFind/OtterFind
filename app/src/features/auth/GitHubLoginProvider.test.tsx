import { act, fireEvent, render } from "@testing-library/react-native";
import { Platform, Pressable, Text } from "react-native";
import { useAuthRequest } from "expo-auth-session";
import { exchangeGitHubCode } from "@/lib/api";
import { useSession } from "@/lib/session";
import { GitHubLoginProvider, useGitHubLoginSession } from "./GitHubLoginProvider";

jest.mock("expo-auth-session", () => ({
  useAuthRequest: jest.fn(), makeRedirectUri: jest.fn(() => "otterfind://auth"),
  CodeChallengeMethod: { S256: "S256" }, ResponseType: { Code: "code" },
}));
jest.mock("expo-crypto", () => ({ randomUUID: () => "test-state" }));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/api", () => ({ exchangeGitHubCode: jest.fn() }));

function Home() {
  const login = useGitHubLoginSession();
  return <Pressable accessibilityRole="button" onPress={() => void login.signInWithGitHub()}><Text>GitHub</Text></Pressable>;
}
function Callback() {
  const login = useGitHubLoginSession();
  return <Text>{login.busy ? "Waiting for exchange" : login.error ?? "Completed"}</Text>;
}

it("retains the original PKCE attempt when the sign-in screen unmounts for the native callback", async () => {
  const originalId = process.env.EXPO_PUBLIC_GITHUB_ANDROID_CLIENT_ID;
  process.env.EXPO_PUBLIC_GITHUB_ANDROID_CLIENT_ID = "android-client";
  jest.replaceProperty(Platform, "OS", "android");
  const signIn = jest.fn().mockResolvedValue(undefined);
  jest.mocked(useSession).mockReturnValue({ status: "signedOut", signIn, signOut: jest.fn() });
  let finish!: (value: unknown) => void;
  const prompt = jest.fn(() => new Promise((resolve) => { finish = resolve; }));
  jest.mocked(useAuthRequest).mockImplementation((config) => [
    { state: config.state, codeVerifier: "a".repeat(43) } as NonNullable<ReturnType<typeof useAuthRequest>[0]>,
    null, prompt as ReturnType<typeof useAuthRequest>[2],
  ]);
  jest.mocked(exchangeGitHubCode).mockResolvedValue({ token: "app-jwt", user: { id: 1, displayName: "Otter", email: null, role: "USER" } });
  try {
    const screen = await render(<GitHubLoginProvider><Home /></GitHubLoginProvider>);
    await fireEvent.press(screen.getByRole("button"));
    await screen.rerender(<GitHubLoginProvider><Callback /></GitHubLoginProvider>);
    expect(screen.getByText("Waiting for exchange")).toBeTruthy();
    await act(async () => { finish({ type: "success", params: { code: "code", state: "test-state" } }); });
    expect(exchangeGitHubCode).toHaveBeenCalledWith({ code: "code", codeVerifier: "a".repeat(43), redirectUri: "otterfind://auth" });
    expect(signIn).toHaveBeenCalledWith("app-jwt");
    expect(screen.getByText("Completed")).toBeTruthy();
    expect(prompt).toHaveBeenCalledTimes(1);
  } finally {
    jest.restoreAllMocks();
    if (originalId === undefined) delete process.env.EXPO_PUBLIC_GITHUB_ANDROID_CLIENT_ID;
    else process.env.EXPO_PUBLIC_GITHUB_ANDROID_CLIENT_ID = originalId;
  }
});
