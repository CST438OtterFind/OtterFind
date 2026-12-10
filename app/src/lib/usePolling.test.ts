import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus, type NativeEventSubscription } from "react-native";
import { usePolling } from "./usePolling";

let changeListener: ((state: AppStateStatus) => void) | undefined;
const remove = jest.fn();

function setAppState(state: AppStateStatus) {
  Object.defineProperty(AppState, "currentState", { value: state, configurable: true, writable: true });
}

/** Moves the clock on, letting any checks that start finish. */
async function wait(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function appGoes(state: AppStateStatus) {
  setAppState(state);
  await act(async () => {
    changeListener?.(state);
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  changeListener = undefined;
  remove.mockClear();
  setAppState("active");
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    changeListener = listener as (state: AppStateStatus) => void;
    return { remove } as unknown as NativeEventSubscription;
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("usePolling", () => {
  it("checks once per interval while active, not straight away", async () => {
    const task = jest.fn(async () => undefined);
    await renderHook(() => usePolling(task, 4_000, true));

    expect(task).not.toHaveBeenCalled();
    await wait(3_999);
    expect(task).not.toHaveBeenCalled();
    await wait(1);
    expect(task).toHaveBeenCalledTimes(1);
    await wait(8_000);
    expect(task).toHaveBeenCalledTimes(3);
  });

  it("does nothing while inactive, and starts and stops when that changes", async () => {
    const task = jest.fn(async () => undefined);
    const hook = await renderHook(({ active }: { active: boolean }) => usePolling(task, 1_000, active), {
      initialProps: { active: false },
    });

    await wait(5_000);
    expect(task).not.toHaveBeenCalled();

    await hook.rerender({ active: true });
    await wait(2_000);
    expect(task).toHaveBeenCalledTimes(2);

    await hook.rerender({ active: false });
    await wait(5_000);
    expect(task).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalled();
  });

  it("skips a check while the last one is still running", async () => {
    let finish: () => void = () => undefined;
    const task = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    await renderHook(() => usePolling(task, 1_000, true));

    await wait(3_000);
    expect(task).toHaveBeenCalledTimes(1);

    await act(async () => finish());
    await wait(1_000);
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("keeps checking after a check fails", async () => {
    const task = jest.fn(async () => {
      throw new Error("offline");
    });
    await renderHook(() => usePolling(task, 1_000, true));

    await wait(3_000);
    expect(task).toHaveBeenCalledTimes(3);
  });

  it("waits while the app is in the background, and checks straight away when it comes back", async () => {
    const task = jest.fn(async () => undefined);
    await renderHook(() => usePolling(task, 1_000, true));

    await appGoes("background");
    await wait(5_000);
    expect(task).not.toHaveBeenCalled();

    await appGoes("active");
    await wait(0);
    expect(task).toHaveBeenCalledTimes(1);
    await wait(1_000);
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("ignores a change between two states that are both in view", async () => {
    const task = jest.fn(async () => undefined);
    await renderHook(() => usePolling(task, 1_000, true));

    await appGoes("inactive");
    await wait(0);
    expect(task).not.toHaveBeenCalled();
    await wait(1_000);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("starts waiting if the app opens in the background", async () => {
    setAppState("background");
    const task = jest.fn(async () => undefined);
    await renderHook(() => usePolling(task, 1_000, true));

    await wait(5_000);
    expect(task).not.toHaveBeenCalled();

    await appGoes("active");
    await wait(0);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("uses the newest task without restarting the timer", async () => {
    const first = jest.fn(async () => undefined);
    const second = jest.fn(async () => undefined);
    const hook = await renderHook(({ task }: { task: () => Promise<undefined> }) => usePolling(task, 1_000, true), {
      initialProps: { task: first },
    });

    await wait(500);
    await hook.rerender({ task: second });
    await wait(500);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("stops when the screen goes away", async () => {
    const task = jest.fn(async () => undefined);
    const hook = await renderHook(() => usePolling(task, 1_000, true));

    await hook.unmount();
    await wait(5_000);
    expect(task).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
