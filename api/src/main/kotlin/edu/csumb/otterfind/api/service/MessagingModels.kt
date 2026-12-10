package edu.csumb.otterfind.api.service

import edu.csumb.otterfind.api.repository.ConversationRow
import edu.csumb.otterfind.api.repository.ListingType
import edu.csumb.otterfind.api.repository.Message
import java.time.Instant

/** The body of `POST /api/conversations/{conversationId}/messages`. Nullable, so a missing text is a 400 beside its field. */
data class SendMessageRequest(val text: String? = null)

/** The body of `PUT /api/conversations/{conversationId}/read`. Nullable, so a missing ID is a 400 beside its field. */
data class MarkReadRequest(val lastReadMessageId: Long? = null)

/** The body of `GET /api/conversations/unread-count`: how many conversations have unread messages. */
data class UnreadCountResponse(val count: Int)

/** A conversation as `Conversation` in docs/openapi.yaml: seen from one person's side. */
data class ConversationResponse(
    val id: Long,
    val item: ConversationItemResponse,
    val otherParticipant: ParticipantResponse,
    val lastMessage: MessageResponse?,
    val createdAt: Instant,
    val lastActivityAt: Instant,
    val unreadCount: Int,
)

/** The listing a conversation is about, with the same field names as `Listing`. */
data class ConversationItemResponse(val id: Long, val title: String, val listingType: ListingType, val building: BuildingSummary)

/** A person in a conversation: only what the other person needs to see. */
data class ParticipantResponse(val id: Long, val displayName: String)

/** One message as `Message` in docs/openapi.yaml. [sentByMe] lets a client place it without knowing its own user ID. */
data class MessageResponse(
    val id: Long,
    val conversationId: Long,
    val senderId: Long,
    val sentByMe: Boolean,
    val text: String,
    val sentAt: Instant,
)

/** A started conversation, and whether this call created it (201) or found an existing one (200). */
data class StartedConversation(val conversation: ConversationResponse, val created: Boolean)

/** Whether [userId] is one of this conversation's two people. */
fun ConversationRow.includes(userId: Long): Boolean = userId == requesterId || userId == ownerId

/**
 * Builds the response for a conversation, as seen by [viewerId], who must be one of its two people, with
 * [unreadCount] messages they haven't read.
 */
fun ConversationRow.toResponse(viewerId: Long, unreadCount: Int): ConversationResponse {
    val other = if (viewerId == requesterId) ParticipantResponse(ownerId, ownerName) else ParticipantResponse(requesterId, requesterName)
    return ConversationResponse(
        id = id,
        item = ConversationItemResponse(itemId, itemTitle, listingType, BuildingSummary(buildingId, buildingName)),
        otherParticipant = other,
        lastMessage = lastMessage(viewerId),
        createdAt = createdAt,
        lastActivityAt = lastSentAt ?: createdAt,
        unreadCount = unreadCount,
    )
}

/** The newest message, or null when nobody has written yet (the join leaves all four columns empty). */
private fun ConversationRow.lastMessage(viewerId: Long): MessageResponse? {
    if (lastMessageId == null || lastSenderId == null) return null
    if (lastText == null || lastSentAt == null) return null
    return MessageResponse(lastMessageId, id, lastSenderId, lastSenderId == viewerId, lastText, lastSentAt)
}

/** Builds the response for a message, as seen by [viewerId]. */
fun Message.toResponse(viewerId: Long) = MessageResponse(
    id = checkNotNull(id),
    conversationId = conversationId,
    senderId = senderId,
    sentByMe = senderId == viewerId,
    text = text,
    sentAt = sentAt,
)
