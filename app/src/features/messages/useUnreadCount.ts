import { useCallback, useEffect, useRef, useState } from "react";
import { getUnreadCount } from "@/lib/api";

/** How often the home page checks for unread messages while it's open. */
export const BADGE_POLL_MS = 10_000;

/**
 * How many conversations have unread messages, for the badge on the Messages link. The screen calls
 * `refresh` when it comes into view and every [BADGE_POLL_MS] while it's open. A failed check keeps the
 * last count, because a badge isn't worth an error message.
 *
 * @param load - How to fetch the count. Tests pass their own.
 */
export function useUnreadCount(load: () => Promise<number> = getUnreadCount) {
  const [count, setCount] = useState(0);
  const latest = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    const request = ++latest.current;
    try {
      const loaded = await load();
      if (mounted.current && request === latest.current) setCount(loaded);
    } catch {
      // Keep the last count. The next check tries again.
    }
  }, [load]);

  return { count, refresh };
}
