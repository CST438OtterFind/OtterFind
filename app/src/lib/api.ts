import { Platform } from "react-native";
import { tokenStore } from "./tokenStore";

/** The exact values used by Expo in one authorization-code sign-in attempt. */
export type OAuthCodeExchange = { code: string; codeVerifier: string; redirectUri: string };

/** Existing GitHub callers share the same exchange shape as Google. */
export type GitHubCodeExchange = OAuthCodeExchange;

/** The app session returned by the backend; it contains no provider access token. */
export type AuthSessionResponse = {
  token: string;
  user: { id: number; email: string | null; displayName: string; role: "USER" | "ADMIN" };
};

/** The signed-in user's own account, as described in docs/openapi.yaml. */
export type Profile = AuthSessionResponse["user"];

/** A campus building, as described in docs/openapi.yaml. */
export type Building = {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
};

/** One invalid field, and the message to show beside it. See docs/error-model.md. */
export type FieldError = {
  field: string;
  message: string;
};

/** Whether someone lost the item or found it. */
export type ListingType = "LOST" | "FOUND";

/** What kind of item a listing is about. */
export type ListingCategory = "PET" | "ELECTRONICS" | "KEYS" | "BOOKS" | "CLOTHING" | "OTHER";

/** A lost or found post, as described in docs/openapi.yaml. */
export type Listing = {
  id: number;
  title: string;
  listingType: ListingType;
  category: ListingCategory;
  status: "ACTIVE" | "RESOLVED";
  description: string | null;
  building: { id: number; name: string };
  floor: number | null;
  /** Null when the listing has no map pin. */
  latitude: number | null;
  longitude: number | null;
  lastSeenAt: string;
  createdAt: string;
  /** Whether the signed-in user posted it. */
  mine: boolean;
  /** The poster's display name. Optional, so a newer app still works against an older API. */
  postedBy?: string;
};

/** A person in a conversation, as described in docs/openapi.yaml. */
export type Participant = { id: number; displayName: string };

/** One message, as described in docs/openapi.yaml. */
export type Message = {
  id: number;
  conversationId: number;
  senderId: number;
  /** Whether the signed-in user sent it. */
  sentByMe: boolean;
  text: string;
  sentAt: string;
};

/** The listing a conversation is about, with the same field names as {@link Listing}. */
export type ConversationItem = {
  id: number;
  title: string;
  listingType: ListingType;
  building: { id: number; name: string };
};

/** One person asking about one listing, and its poster, seen from the signed-in user's side. */
export type Conversation = {
  id: number;
  item: ConversationItem;
  /** The person who isn't the signed-in user. */
  otherParticipant: Participant;
  /** The newest message, or null if nobody has written yet. */
  lastMessage: Message | null;
  createdAt: string;
  /** When the newest message was sent, or `createdAt` if there are none. */
  lastActivityAt: string;
  /** Messages from the other person the signed-in user hasn't read. Their own messages never count. */
  unreadCount: number;
};

/** What the app sends to post a listing. */
export type NewListing = {
  title: string;
  listingType: ListingType;
  category: ListingCategory;
  buildingId: number | null;
  floor?: number | null;
  description?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

/** An error with a message that is safe to show the user. */
export class ApiError extends Error {
  /** The HTTP status, or null if no response arrived. */
  readonly status: number | null;
  /** Which fields were invalid, on a 400 for invalid input. */
  readonly fieldErrors: FieldError[];

  constructor(message: string, status: number | null, fieldErrors: FieldError[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

/** Long enough for the free Render plan to wake up from sleep. See docs/runbook.md. */
const DEFAULT_TIMEOUT_MS = 180_000;

/**
 * Works out the API's address.
 *
 * @param configured - The value of `EXPO_PUBLIC_API_URL`, if set.
 * @param platform - The platform the app is running on.
 * @returns The base URL, with no trailing slash.
 */
export function apiBaseUrl(configured: string | undefined, platform: string): string {
  const trimmed = configured?.trim();
  if (trimmed) return trimmed.replace(/\/+$/, "");
  // On the Android emulator, localhost is the emulator itself. 10.0.2.2 reaches the host machine.
  return platform === "android" ? "http://10.0.2.2:8080" : "http://localhost:8080";
}

type RequestOptions = {
  /** Lets the caller cancel the request. */
  signal?: AbortSignal;
  /** How long to wait for a response. */
  timeoutMs?: number;
};

type SendOptions = RequestOptions & {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** Whether to send the signed-in user's access token. */
  signedIn?: boolean;
};

let onSessionExpired: () => void = () => {};

/** Sets what happens when the API rejects the access token. The session uses this to sign the user out. */
export function setSessionExpiredHandler(handler: () => void): void {
  onSessionExpired = handler;
}

/** Reads the error from an RFC 9457 response. See docs/error-model.md. */
async function problemError(response: Response): Promise<ApiError> {
  try {
    const problem = (await response.json()) as { detail?: string; title?: string; errors?: FieldError[] };
    const message = problem.detail || problem.title || `The server returned an error (${response.status}).`;
    return new ApiError(message, response.status, problem.errors ?? []);
  } catch {
    return new ApiError(`The server returned an error (${response.status}).`, response.status);
  }
}

/** Everything that talks to the API goes through here, so both platforms handle errors the same way. */
async function send<T>(path: string, { signal, timeoutMs = DEFAULT_TIMEOUT_MS, method = "GET", body, signedIn = false }: SendOptions = {}): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const cancel = () => controller.abort();
  signal?.addEventListener("abort", cancel);

  try {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (signedIn) {
      const token = await tokenStore.get();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const url = `${apiBaseUrl(process.env.EXPO_PUBLIC_API_URL, Platform.OS)}${path}`;
    const response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 401 && signedIn) onSessionExpired();
      throw await problemError(response);
    }
    return (response.status === 204 ? undefined : await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (timedOut) throw new ApiError("The server took too long to respond. Try again.", null);
    // The caller cancelled on purpose, so this isn't a failure to show anyone.
    if (signal?.aborted) throw error;
    throw new ApiError("Can't reach the server. Check your connection and try again.", null);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

/**
 * Loads every campus building.
 *
 * @throws {@link ApiError} with a message to show the user if the request fails.
 */
export function getBuildings(options?: RequestOptions): Promise<Building[]> {
  return send<Building[]>("/api/buildings", options);
}

/** Completes sign-in on the API. No existing app token is needed or sent. */
export function exchangeGitHubCode(body: GitHubCodeExchange): Promise<AuthSessionResponse> {
  return exchangeOAuthSession("/auth/github", body);
}

/** Exchanges Google's code on the API without sending an existing app token. */
export function exchangeGoogleCode(body: OAuthCodeExchange): Promise<AuthSessionResponse> {
  return exchangeOAuthSession("/auth/google", body);
}

/** Sends Google's native ID token for verification; never sends an existing app JWT. */
export function exchangeGoogleIdToken(idToken: string): Promise<AuthSessionResponse> {
  return exchangeOAuthSession("/auth/google", { idToken });
}

async function exchangeOAuthSession(path: string, body: OAuthCodeExchange | { idToken: string }): Promise<AuthSessionResponse> {
  const response = await send<AuthSessionResponse>(path, { method: "POST", body });
  if (!response || typeof response.token !== "string" || !response.token.trim()) {
    throw new ApiError("The server returned an invalid sign-in response. Please try again.", null);
  }
  return response;
}

/** Loads the signed-in user's account. */
export function getProfile(options?: RequestOptions): Promise<Profile> {
  return send<Profile>("/api/users/me", { ...options, signedIn: true });
}

/**
 * Changes the signed-in user's display name.
 *
 * @throws {@link ApiError} with `fieldErrors` if the name is blank or too long.
 */
export function updateDisplayName(displayName: string, options?: RequestOptions): Promise<Profile> {
  return send<Profile>("/api/users/me", { ...options, method: "PATCH", body: { displayName }, signedIn: true });
}

/** Deletes the signed-in user's account, listings and messages. This can't be undone. */
export function deleteAccount(options?: RequestOptions): Promise<void> {
  return send<void>("/api/users/me", { ...options, method: "DELETE", signedIn: true });
}

/**
 * Loads every active listing, newest first.
 *
 * @throws {@link ApiError} with a message to show the user if the request fails.
 */
export function getListings(options?: RequestOptions): Promise<Listing[]> {
  return send<Listing[]>("/api/items", { ...options, signedIn: true });
}

/**
 * Loads one listing.
 *
 * @throws {@link ApiError} with status 404 if it doesn't exist.
 */
export function getListing(id: number, options?: RequestOptions): Promise<Listing> {
  return send<Listing>(`/api/items/${id}`, { ...options, signedIn: true });
}

/**
 * Posts a listing owned by the signed-in user.
 *
 * @throws {@link ApiError} with `fieldErrors` if the API refuses any field.
 */
export function createListing(listing: NewListing, options?: RequestOptions): Promise<Listing> {
  return send<Listing>("/api/items", { ...options, method: "POST", body: listing, signedIn: true });
}

/**
 * Deletes the signed-in user's own listing.
 *
 * @throws {@link ApiError} with status 403 if it belongs to someone else.
 */
export function deleteListing(id: number, options?: RequestOptions): Promise<void> {
  return send<void>(`/api/items/${id}`, { ...options, method: "DELETE", signedIn: true });
}

/**
 * Starts a conversation with a listing's poster, or reopens the one the signed-in user already has.
 *
 * @throws {@link ApiError} with status 400 for your own listing, or 404 if the listing doesn't exist.
 */
export function startConversation(itemId: number, options?: RequestOptions): Promise<Conversation> {
  return send<Conversation>(`/api/items/${itemId}/conversations`, { ...options, method: "POST", signedIn: true });
}

/** Loads the signed-in user's conversations, most recent activity first. */
export function listConversations(options?: RequestOptions): Promise<Conversation[]> {
  return send<Conversation[]>("/api/conversations", { ...options, signedIn: true });
}

/**
 * Loads one conversation.
 *
 * @throws {@link ApiError} with status 404 if it doesn't exist or isn't the signed-in user's.
 */
export function getConversation(id: number, options?: RequestOptions): Promise<Conversation> {
  return send<Conversation>(`/api/conversations/${id}`, { ...options, signedIn: true });
}

/**
 * Loads a conversation's messages, oldest first.
 *
 * @throws {@link ApiError} with status 404 if it doesn't exist or isn't the signed-in user's.
 */
export function listMessages(conversationId: number, options?: RequestOptions): Promise<Message[]> {
  return send<Message[]>(`/api/conversations/${conversationId}/messages`, { ...options, signedIn: true });
}

/**
 * Sends a message as the signed-in user.
 *
 * @throws {@link ApiError} with `fieldErrors` for text that's empty or too long, or status 404 if the
 *   conversation isn't the signed-in user's.
 */
export function sendMessage(conversationId: number, text: string, options?: RequestOptions): Promise<Message> {
  return send<Message>(`/api/conversations/${conversationId}/messages`, { ...options, method: "POST", body: { text }, signedIn: true });
}

/**
 * Marks a conversation read up to a message, so it stops counting as unread. Pass the newest message
 * actually shown, so one that arrives a moment later stays unread. The read point never moves back.
 *
 * @throws {@link ApiError} with `fieldErrors` if the message isn't in this conversation, or status 404 if
 *   the conversation isn't the signed-in user's.
 */
export function markConversationRead(conversationId: number, lastReadMessageId: number, options?: RequestOptions): Promise<void> {
  return send<void>(`/api/conversations/${conversationId}/read`, {
    ...options,
    method: "PUT",
    body: { lastReadMessageId },
    signedIn: true,
  });
}

/** Counts the signed-in user's conversations that have unread messages, for the badge on Messages. */
export async function getUnreadCount(options?: RequestOptions): Promise<number> {
  const { count } = await send<{ count: number }>("/api/conversations/unread-count", { ...options, signedIn: true });
  return count;
}

/**
 * Gets a token for a seeded test account. Only works against compose.e2e.yml, because the route doesn't
 * exist anywhere else. Remove this once real sign-in is in place.
 */
export async function getTestAccountToken(email: string, options?: RequestOptions): Promise<string> {
  const { token } = await send<{ token: string }>(`/test/token?email=${encodeURIComponent(email)}`, { ...options, method: "POST" });
  return token;
}
