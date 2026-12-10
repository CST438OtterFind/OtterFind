import { act, renderHook } from "@testing-library/react-native";
import { ApiError, type Profile } from "@/lib/api";
import { useProfile } from "./useProfile";

const mockGetProfile = jest.fn();
let mockSessionStatus = "signedIn";
let mockFocus: (() => void) | null = null;

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getProfile: (...args: unknown[]) => mockGetProfile(...args),
}));
jest.mock("@/lib/session", () => ({ useSession: () => ({ status: mockSessionStatus }) }));
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useFocusEffect: (callback: () => void) => {
      mockFocus = callback;
      useEffect(callback, [callback]);
    },
  };
});

const profile: Profile = { id: 1, email: null, displayName: "Test Otter", role: "USER" };

beforeEach(() => {
  mockSessionStatus = "signedIn";
  mockGetProfile.mockReset().mockResolvedValue(profile);
});

describe("useProfile", () => {
  it("loads the account when signed in", async () => {
    const { result } = await renderHook(() => useProfile());
    expect(result.current.profile).toEqual(profile);
  });

  it("doesn't call the API when signed out", async () => {
    mockSessionStatus = "signedOut";
    const { result } = await renderHook(() => useProfile());
    expect(mockGetProfile).not.toHaveBeenCalled();
    expect(result.current.profile).toBeNull();
  });

  it("reloads when the screen comes back into view, so a new name shows", async () => {
    await renderHook(() => useProfile());
    await act(async () => mockFocus?.());
    expect(mockGetProfile).toHaveBeenCalledTimes(2);
  });

  it("shows the API's message when loading fails", async () => {
    mockGetProfile.mockRejectedValue(new ApiError("The database is unreachable.", 503));
    const { result } = await renderHook(() => useProfile());
    expect(result.current.errorMessage).toBe("The database is unreachable.");
  });
});
