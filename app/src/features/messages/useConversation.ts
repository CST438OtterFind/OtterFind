import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "./errors";
import { checkMessage } from "./format";
import { getConversation, listMessages, markConversationRead, sendMessage } from "@/lib/api";
import type { Conversation, Message } from "./types";

type Status = "loading" | "ready" | "error";

/** How often an open conversation checks for new messages. */
export const THREAD_POLL_MS = 4_000;

/** Where a conversation's data comes from. Tests pass their own. */
export type ConversationApi = {
  get: (conversationId: number) => Promise<Conversation>;
  list: (conversationId: number) => Promise<Message[]>;
  send: (conversationId: number, text: string) => Promise<Message>;
  markRead: (conversationId: number, lastReadMessageId: number) => Promise<void>;
};

const API: ConversationApi = {
  get: (id) => getConversation(id),
  list: (id) => listMessages(id),
  send: (id, text) => sendMessage(id, text),
  markRead: (id, messageId) => markConversationRead(id, messageId),
};

/**
 * Loads one conversation and its messages, and sends new ones. The screen calls `load` when it opens
 * and each time it comes back into view, and `poll` every few seconds while it's open, so the other
 * person's replies show up without a refresh. Messages already on screen stay there while it reloads.
 * Whenever a newer message from the other person is on screen, it marks the conversation read up to it.
 *
 * @param conversationId - From the page's address. A bad link gives NaN, which loads as not found.
 * @param api - Where to load from and send to. Tests pass their own.
 */
export function useConversation(conversationId: number, api: ConversationApi = API) {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const latest = useRef(0);
  const mounted = useRef(true);
  const sendingNow = useRef(false);
  const hasLoaded = useRef(false);
  const markedUpTo = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Marks read up to the newest message on screen, once per message. Sending already marks your own side
  // read on the API, so a newest message of your own needs nothing. A failed call is tried again the next
  // time the messages change.
  useEffect(() => {
    const newest = messages.at(-1);
    if (!newest || newest.sentByMe || newest.id <= markedUpTo.current) return;
    const before = markedUpTo.current;
    markedUpTo.current = newest.id;
    api.markRead(conversationId, newest.id).catch(() => {
      if (markedUpTo.current === newest.id) markedUpTo.current = before;
    });
  }, [api, conversationId, messages]);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const current = () => mounted.current && request === latest.current;
    try {
      const [loadedConversation, loadedMessages] = await Promise.all([
        api.get(conversationId),
        api.list(conversationId),
      ]);
      if (!current()) return;
      hasLoaded.current = true;
      setConversation(loadedConversation);
      setMessages(loadedMessages);
      setErrorMessage(null);
      setStatus("ready");
    } catch (error) {
      if (!current()) return;
      setErrorMessage(errorText(error, "Something went wrong loading this conversation."));
      setStatus("error");
    }
  }, [api, conversationId]);

  /**
   * Checks for new messages without showing anything while it runs. Does nothing until the first load
   * has worked. A failed check leaves the screen as it is, and the next check tries again. If a load or
   * a send happened while it ran, its result is out of date and is thrown away.
   */
  const poll = useCallback(async () => {
    if (!hasLoaded.current) return;
    const startedAt = latest.current;
    let loadedMessages: Message[];
    try {
      loadedMessages = await api.list(conversationId);
    } catch {
      return;
    }
    if (!mounted.current || latest.current !== startedAt) return;
    setMessages((current) => (sameMessages(current, loadedMessages) ? current : loadedMessages));
    setErrorMessage(null);
    setStatus("ready");
  }, [api, conversationId]);

  /**
   * Checks a message and sends it. A second tap while one is sending is ignored.
   *
   * @returns True once it's sent, so the screen can clear the text box. False with `sendError` set if
   *   the message was refused or didn't send.
   */
  const send = useCallback(
    async (draft: string): Promise<boolean> => {
      if (sendingNow.current) return false;
      const check = checkMessage(draft);
      if (!check.ok) {
        setSendError(check.message);
        return false;
      }
      sendingNow.current = true;
      setSending(true);
      setSendError(null);
      try {
        const sent = await api.send(conversationId, check.text);
        // Any load or check still running started before this message existed.
        latest.current += 1;
        if (mounted.current) setMessages((current) => [...current, sent]);
        return true;
      } catch (error) {
        if (mounted.current) setSendError(errorText(error, "Your message didn't send. Try again."));
        return false;
      } finally {
        sendingNow.current = false;
        if (mounted.current) setSending(false);
      }
    },
    [api, conversationId],
  );

  const clearSendError = useCallback(() => setSendError(null), []);

  return { conversation, messages, status, errorMessage, load, poll, send, sending, sendError, clearSendError };
}

/** Whether two lists hold the same messages. Messages are only ever added at the end, never edited. */
function sameMessages(a: Message[], b: Message[]): boolean {
  return a.length === b.length && a.at(-1)?.id === b.at(-1)?.id;
}
