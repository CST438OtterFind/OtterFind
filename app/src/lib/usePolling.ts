import { useEffect, useRef } from "react";
import { AppState } from "react-native";

/**
 * Runs `task` every `intervalMs` while `active` is true and the app is in view, so a screen can pick up
 * changes without a refresh. It waits while the app is in the background (on web, while the tab is
 * hidden), and checks once straight away when it comes back. A check never starts while the last one
 * is still running, and the task is expected to handle its own errors.
 *
 * @param task - The check to run, such as loading new messages.
 * @param intervalMs - How long to wait between checks.
 * @param active - Whether to check at all, for example only while the screen is focused.
 */
export function usePolling(task: () => Promise<unknown>, intervalMs: number, active: boolean) {
  const latestTask = useRef(task);

  useEffect(() => {
    latestTask.current = task;
  }, [task]);

  useEffect(() => {
    if (!active) return;
    let running = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const check = async () => {
      if (running) return;
      running = true;
      try {
        await latestTask.current();
      } catch {
        // The task shows its own errors. Polling carries on either way.
      } finally {
        running = false;
      }
    };
    const start = () => {
      if (timer === null) timer = setInterval(() => void check(), intervalMs);
    };
    const stop = () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
    };

    if (AppState.currentState !== "background") start();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        stop();
      } else if (timer === null) {
        void check();
        start();
      }
    });

    return () => {
      stop();
      subscription.remove();
    };
  }, [active, intervalMs]);
}
