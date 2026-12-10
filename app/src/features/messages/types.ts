/**
 * Messaging data, as described in docs/openapi.yaml. The types live in `src/lib/api.ts` with the calls that
 * return them, and are re-exported here for the messaging screens. Everything is seen from the signed-in
 * user's side: `otherParticipant` is the other person, and `sentByMe` marks the user's own messages.
 */
export type { Conversation, ConversationItem, ListingType, Message, Participant } from "@/lib/api";
