import { render } from "@testing-library/react-native";
import { Platform } from "react-native";
import { Redirect } from "expo-router";
import { useSession } from "@/lib/session";
import { useGitHubLoginSession } from "./GitHubLoginProvider";
import AuthCallback from "@/app/auth";

jest.mock("expo-router", () => ({ Link: require("react-native").Text, Redirect: jest.fn(() => null) }));
jest.mock("./GitHubLoginProvider", () => ({ useGitHubLoginSession: jest.fn() }));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useGitHubLoginSession).mockReturnValue({ ready: true, busy: false, error: null, signInWithGitHub: jest.fn() });
  jest.replaceProperty(Platform, "OS", "android");
  jest.mocked(useSession).mockReturnValue({ status: "signedOut", signIn: jest.fn(), signOut: jest.fn() });
});
afterEach(() => jest.restoreAllMocks());

it("a direct Android callback without a session offers a return path without signing in", async () => {
  const screen = await render(<AuthCallback />);
  expect(screen.getByText("Return to OtterFind")).toBeTruthy();
  expect(Redirect).not.toHaveBeenCalled();
  expect(useSession().signIn).not.toHaveBeenCalled();
});

it("returns Android to the feed only after the pending exchange establishes a session", async () => {
  const screen = await render(<AuthCallback />);
  expect(Redirect).not.toHaveBeenCalled();
  jest.mocked(useSession).mockReturnValue({ status: "signedIn", signIn: jest.fn(), signOut: jest.fn() });
  await screen.rerender(<AuthCallback />);
  expect(Redirect).toHaveBeenCalledWith(expect.objectContaining({ href: "/" }), undefined);
});

it("keeps the web callback popup behavior", async () => {
  jest.replaceProperty(Platform, "OS", "web");
  const screen = await render(<AuthCallback />);
  expect(screen.getByText(/This window should close automatically/)).toBeTruthy();
  expect(Redirect).not.toHaveBeenCalled();
});

it("shows exchange errors on the native callback instead of an indefinite completion message", async () => {
  jest.mocked(useGitHubLoginSession).mockReturnValue({ ready: true, busy: false, error: "Can't reach the server.", signInWithGitHub: jest.fn() });
  const screen = await render(<AuthCallback />);
  expect(screen.getByRole("alert").props.children).toBe("Can't reach the server.");
  expect(screen.getByText("Sign-in not completed")).toBeTruthy();
});

it("shows progress only while a native sign-in is pending", async () => {
  jest.mocked(useGitHubLoginSession).mockReturnValue({ ready: true, busy: true, error: null, signInWithGitHub: jest.fn() });
  const screen = await render(<AuthCallback />);
  expect(screen.getByText("Completing sign-in…")).toBeTruthy();
  expect(screen.getByText("Finishing GitHub sign-in. Please wait…")).toBeTruthy();
});
