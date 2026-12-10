import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "./errors";
import { listConversations } from "@/lib/api";
import type { Conversation } from "./types";

type Status = "loading" | "ready" | "error";

/** How often an open inbox checks for new conversations and messages. */
export const INBOX_POLL_MS = 15_000;

/**
 * Loads the inbox. The screen calls `load` when it opens and each time it comes back into view,
 * `refresh` for pull-to-refresh, and `poll` every few seconds while it's open. Conversations already
 * on screen stay there while any of them runs, and only the newest request's result is kept.
 *
 * @param list - How to fetch the conversations. Tests pass their own.
 */
export function useConversations(list: () => Promise<Conversation[]> = listConversations) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);
  const mounted = useRef(true);
  const hasLoaded = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(
    async (asRefresh: boolean) => {
      const request = ++latest.current;
      const current = () => mounted.current && request === latest.current;
      if (asRefresh) setRefreshing(true);
      try {
        const loaded = await list();
        if (!current()) return;
        hasLoaded.current = true;
        setConversations(loaded);
        setErrorMessage(null);
        setStatus("ready");
      } catch (error) {
        if (!current()) return;
        setErrorMessage(errorText(error, "Something went wrong loading your messages."));
        setStatus("error");
      } finally {
        if (current()) setRefreshing(false);
      }
    },
    [list],
  );

  const load = useCallback(() => run(false), [run]);
  const refresh = useCallback(() => run(true), [run]);

  /**
   * Checks for changes without showing anything while it runs. Does nothing until the first load has
   * worked. A failed check leaves the inbox as it is, and a load that started meanwhile wins.
   */
  const poll = useCallback(async () => {
    if (!hasLoaded.current) return;
    const startedAt = latest.current;
    let loaded: Conversation[];
    try {
      loaded = await list();
    } catch {
      return;
    }
    if (!mounted.current || latest.current !== startedAt) return;
    setConversations((current) => (sameInbox(current, loaded) ? current : loaded));
    setErrorMessage(null);
    setStatus("ready");
  }, [list]);

  return { conversations, status, errorMessage, refreshing, load, refresh, poll };
}

/** Whether two inboxes show the same thing: the same conversations, in order, with the same newest message and unread count. */
function sameInbox(a: Conversation[], b: Conversation[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (conversation, index) =>
        conversation.id === b[index].id &&
        conversation.lastActivityAt === b[index].lastActivityAt &&
        conversation.lastMessage?.id === b[index].lastMessage?.id &&
        conversation.unreadCount === b[index].unreadCount,
    )
  );
}
