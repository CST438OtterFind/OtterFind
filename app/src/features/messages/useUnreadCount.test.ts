import { act, renderHook } from "@testing-library/react-native";
import { useUnreadCount } from "./useUnreadCount";

describe("useUnreadCount", () => {
  it("starts at zero and waits for the screen to ask", async () => {
    const load = jest.fn(async () => 2);
    const { result } = await renderHook(() => useUnreadCount(load));

    expect(result.current.count).toBe(0);
    expect(load).not.toHaveBeenCalled();
  });

  it("shows the count once it loads, and follows it as it changes", async () => {
    const load = jest.fn(async () => 2);
    const { result } = await renderHook(() => useUnreadCount(load));

    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.count).toBe(2);

    load.mockResolvedValueOnce(0);
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.count).toBe(0);
  });

  it("keeps the last count when a check fails", async () => {
    const load = jest.fn(async () => 3);
    const { result } = await renderHook(() => useUnreadCount(load));
    await act(async () => {
      await result.current.refresh();
    });

    load.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.count).toBe(3);
  });

  it("keeps the newest answer when an older check finishes last", async () => {
    const answers: ((count: number) => void)[] = [];
    const load = jest.fn(() => new Promise<number>((resolve) => answers.push(resolve)));
    const { result } = await renderHook(() => useUnreadCount(load));

    await act(async () => {
      void result.current.refresh();
      void result.current.refresh();
    });
    await act(async () => answers[1](1));
    await act(async () => answers[0](5));

    expect(result.current.count).toBe(1);
  });

  it("ignores a check that finishes after the screen closed", async () => {
    let finish: (count: number) => void = () => {};
    const load = jest.fn(() => new Promise<number>((resolve) => (finish = resolve)));
    const { result, unmount } = await renderHook(() => useUnreadCount(load));

    await act(async () => {
      void result.current.refresh();
    });
    await unmount();
    await act(async () => finish(4));

    expect(result.current.count).toBe(0);
  });
});
