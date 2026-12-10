import { act, renderHook } from "@testing-library/react-native";
import { ApiError } from "@/lib/api";
import type { Conversation } from "./types";
import { useConversations } from "./useConversations";

const conversation: Conversation = {
  id: 7,
  item: { id: 12, title: "Grey tabby cat", listingType: "LOST", building: { id: 25, name: "Library" } },
  otherParticipant: { id: 4, displayName: "Maya R." },
  lastMessage: null,
  createdAt: "2026-11-12T20:04:00Z",
  lastActivityAt: "2026-11-12T20:04:00Z",
  unreadCount: 0,
};

/** A list function the test finishes by hand, so each state can be checked on the way through. */
function controlledList() {
  const requests: { resolve: (conversations: Conversation[]) => void; reject: (error: unknown) => void }[] = [];
  const list = jest.fn(
    () =>
      new Promise<Conversation[]>((resolve, reject) => {
        requests.push({ resolve, reject });
      }),
  );
  return { list, requests };
}

describe("useConversations", () => {
  it("starts out loading, and waits for the screen to ask", async () => {
    const { list } = controlledList();
    const { result } = await renderHook(() => useConversations(list));
    expect(result.current.status).toBe("loading");
    expect(result.current.conversations).toEqual([]);
    expect(list).not.toHaveBeenCalled();
  });

  it("is ready once the conversations arrive", async () => {
    const { list, requests } = controlledList();
    const { result } = await renderHook(() => useConversations(list));

    await act(async () => {
      void result.current.load();
    });
    await act(async () => requests[0].resolve([conversation]));

    expect(result.current.status).toBe("ready");
    expect(result.current.conversations).toEqual([conversation]);
  });

  it("shows the API's message when loading fails", async () => {
    const { list, requests } = controlledList();
    const { result } = await renderHook(() => useConversations(list));

    await act(async () => {
      void result.current.load();
    });
    await act(async () => requests[0].reject(new ApiError("Can't reach the server.", null)));

    expect(result.current.status).toBe("error");
    expect(result.current.errorMessage).toBe("Can't reach the server.");
  });

  it("shows a general message for any other failure", async () => {
    const { list, requests } = controlledList();
    const { result } = await renderHook(() => useConversations(list));

    await act(async () => {
      void result.current.load();
    });
    await act(async () => requests[0].reject(new Error("TypeError")));

    expect(result.current.errorMessage).toBe("Something went wrong loading your messages.");
  });

  it("keeps the conversations on screen while it loads again", async () => {
    const { list, requests } = controlledList();
    const { result } = await renderHook(() => useConversations(list));

    await act(async () => {
      void result.current.load();
    });
    await act(async () => requests[0].resolve([conversation]));
    await act(async () => {
      void result.current.load();
    });

    expect(result.current.status).toBe("ready");
    expect(result.current.conversations).toEqual([conversation]);
  });

  it("clears an old error once a load works", async () => {
    const { list, requests } = controlledList();
    const { result } = await renderHook(() => useConversations(list));

    await act(async () => {
      void result.current.load();
    });
    await act(async () => requests[0].reject(new Error("Offline")));
    await act(async () => {
      void result.current.load();
    });
    await act(async () => requests[1].resolve([conversation]));

    expect(result.current.status).toBe("ready");
    expect(result.current.errorMessage).toBeNull();
  });

  it("shows pull-to-refresh as refreshing until it finishes", async () => {
    const { list, requests } = controlledList();
    const { result } = await renderHook(() => useConversations(list));

    await act(async () => {
      void result.current.refresh();
    });
    expect(result.current.refreshing).toBe(true);

    await act(async () => requests[0].resolve([conversation]));
    expect(result.current.refreshing).toBe(false);
  });

  it("keeps the newest result when an older request finishes last", async () => {
    const { list, requests } = controlledList();
    const { result } = await renderHook(() => useConversations(list));

    await act(async () => {
      void result.current.load();
      void result.current.load();
    });
    await act(async () => requests[1].resolve([conversation]));
    await act(async () => requests[0].resolve([]));

    expect(result.current.conversations).toEqual([conversation]);
  });

  it("ignores a result that arrives after the screen closes", async () => {
    const { list, requests } = controlledList();
    const { result, unmount } = await renderHook(() => useConversations(list));

    await act(async () => {
      void result.current.load();
    });
    await act(async () => unmount());
    await act(async () => requests[0].resolve([conversation]));

    expect(result.current.conversations).toEqual([]);
  });

  describe("poll", () => {
    const later: Conversation = {
      ...conversation,
      lastMessage: {
        id: 9,
        conversationId: 7,
        senderId: 4,
        sentByMe: false,
        text: "Still have it?",
        sentAt: "2026-11-12T21:00:00Z",
      },
      lastActivityAt: "2026-11-12T21:00:00Z",
    };

    async function loadedInbox() {
      const { list, requests } = controlledList();
      const hook = await renderHook(() => useConversations(list));
      await act(async () => {
        void hook.result.current.load();
      });
      await act(async () => requests[0].resolve([conversation]));
      return { ...hook, list, requests };
    }

    it("does nothing until the first load has worked", async () => {
      const { list } = controlledList();
      const { result } = await renderHook(() => useConversations(list));

      await act(async () => {
        await result.current.poll();
      });

      expect(list).not.toHaveBeenCalled();
    });

    it("shows a conversation's new message", async () => {
      const { result, requests } = await loadedInbox();

      await act(async () => {
        void result.current.poll();
      });
      await act(async () => requests[1].resolve([later]));

      expect(result.current.conversations).toEqual([later]);
      expect(result.current.refreshing).toBe(false);
    });

    it("leaves the inbox alone when nothing changed, so the list doesn't redraw", async () => {
      const { result, requests } = await loadedInbox();
      const before = result.current.conversations;

      await act(async () => {
        void result.current.poll();
      });
      await act(async () => requests[1].resolve([{ ...conversation }]));

      expect(result.current.conversations).toBe(before);
    });

    it("treats a change in the unread count as a change", async () => {
      const { result, requests } = await loadedInbox();

      await act(async () => {
        void result.current.poll();
      });
      await act(async () => requests[1].resolve([{ ...conversation, unreadCount: 2 }]));

      expect(result.current.conversations[0].unreadCount).toBe(2);
    });

    it("treats a new conversation as a change", async () => {
      const { result, requests } = await loadedInbox();

      await act(async () => {
        void result.current.poll();
      });
      await act(async () => requests[1].resolve([{ ...later, id: 8 }, conversation]));

      expect(result.current.conversations.map((item) => item.id)).toEqual([8, 7]);
    });

    it("keeps the inbox as it is when a check fails", async () => {
      const { result, requests } = await loadedInbox();

      await act(async () => {
        void result.current.poll();
      });
      await act(async () => requests[1].reject(new ApiError("Can't reach the server.", null)));

      expect(result.current.status).toBe("ready");
      expect(result.current.errorMessage).toBeNull();
      expect(result.current.conversations).toEqual([conversation]);
    });

    it("lets a load that started meanwhile win", async () => {
      const { result, requests } = await loadedInbox();

      await act(async () => {
        void result.current.poll();
        void result.current.refresh();
      });
      await act(async () => requests[2].resolve([later]));
      await act(async () => requests[1].resolve([conversation]));

      expect(result.current.conversations).toEqual([later]);
    });

    it("recovers from an earlier failed load once a check works", async () => {
      const { result, requests } = await loadedInbox();
      await act(async () => {
        void result.current.load();
      });
      await act(async () => requests[1].reject(new Error("TypeError")));
      expect(result.current.status).toBe("error");

      await act(async () => {
        void result.current.poll();
      });
      await act(async () => requests[2].resolve([later]));

      expect(result.current.status).toBe("ready");
      expect(result.current.errorMessage).toBeNull();
    });
  });
});
