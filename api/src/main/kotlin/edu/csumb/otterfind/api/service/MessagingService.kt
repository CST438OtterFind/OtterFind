package edu.csumb.otterfind.api.service

import edu.csumb.otterfind.api.repository.ConversationRepository
import edu.csumb.otterfind.api.repository.ConversationRow
import edu.csumb.otterfind.api.repository.ItemListingRepository
import edu.csumb.otterfind.api.repository.Message
import edu.csumb.otterfind.api.repository.MessageRepository
import edu.csumb.otterfind.api.repository.UserRepository
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.web.server.ResponseStatusException
import java.time.Clock
import java.time.Instant
import java.time.temporal.ChronoUnit

/** The longest message, after trimming. Matches `SendMessageRequest` in docs/openapi.yaml and the app's limit. */
const val MAX_MESSAGE_LENGTH = 1000

/**
 * Conversations between someone asking about a listing and the person who posted it (PRD-6). Anyone who isn't
 * one of a conversation's two people gets a 404, the same as for a conversation that doesn't exist, so
 * conversation IDs can't be probed.
 */
@Service
class MessagingService(
    private val conversations: ConversationRepository,
    private val messageStore: MessageRepository,
    private val listings: ItemListingRepository,
    private val users: UserRepository,
    private val clock: Clock,
) {
    /**
     * Starts a conversation about a listing with its poster, or returns the one [callerId] already has.
     * Fails with a 404 for an unknown listing, or a 400 for the caller's own listing.
     */
    fun start(itemId: Long, callerId: Long): StartedConversation {
        requireAccount(callerId)
        val listing = listings.findById(itemId).orElseThrow { ResponseStatusException(HttpStatus.NOT_FOUND, "That listing doesn't exist.") }
        if (listing.ownerId == callerId) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "You can't start a conversation about your own post.")
        }
        val createdId = conversations.insertIfAbsent(itemId, callerId, now())
        val id = createdId ?: checkNotNull(conversations.findByItemListingIdAndRequesterId(itemId, callerId)?.id)
        return StartedConversation(get(id, callerId), created = createdId != null)
    }

    /** Every conversation [callerId] is in, most recent activity first, each with its unread count. */
    fun list(callerId: Long): List<ConversationResponse> {
        val unread = conversations.unreadCountsFor(callerId).associate { it.conversationId to it.unread.toInt() }
        return conversations.findRowsFor(callerId).map { it.toResponse(callerId, unread[it.id] ?: 0) }
    }

    /** One conversation [callerId] is in, with its unread count, or a 404. */
    fun get(conversationId: Long, callerId: Long): ConversationResponse {
        val row = rowFor(conversationId, callerId)
        return row.toResponse(callerId, conversations.unreadCountIn(conversationId, callerId).toInt())
    }

    /**
     * Marks a conversation read for [callerId] up to a message, which must be in this conversation (otherwise
     * a 400 naming `lastReadMessageId`). The read point never moves back. A 404 if the caller isn't in it.
     */
    fun markRead(conversationId: Long, callerId: Long, request: MarkReadRequest) {
        requireAccount(callerId)
        rowFor(conversationId, callerId)
        val messageId = request.lastReadMessageId
        val problem = when {
            messageId == null -> "Say which message was read."
            !messageStore.existsByIdAndConversationId(messageId, conversationId) -> "That message isn't in this conversation."
            else -> null
        }
        if (messageId == null || problem != null) {
            throw FieldValidationException(listOf(FieldProblem("lastReadMessageId", problem ?: "Say which message was read.")))
        }
        conversations.markReadUpTo(conversationId, callerId, messageId)
    }

    /** How many of [callerId]'s conversations have unread messages, for the badge on the Messages link. */
    fun unreadCount(callerId: Long): UnreadCountResponse =
        UnreadCountResponse(conversations.countConversationsWithUnread(callerId).toInt())

    /** A conversation's messages, oldest first, or a 404 if [callerId] isn't in it. */
    fun messages(conversationId: Long, callerId: Long): List<MessageResponse> {
        rowFor(conversationId, callerId)
        return messageStore.findByConversationIdOrderBySentAtAscIdAsc(conversationId).map { it.toResponse(callerId) }
    }

    /**
     * Sends a message as [callerId], who must be in the conversation (otherwise a 404). The text is trimmed,
     * then must have 1 to [MAX_MESSAGE_LENGTH] characters (otherwise a 400 naming the `text` field).
     */
    fun send(conversationId: Long, callerId: Long, request: SendMessageRequest): MessageResponse {
        requireAccount(callerId)
        rowFor(conversationId, callerId)
        val text = checkedText(request.text)
        val saved = messageStore.save(Message(conversationId = conversationId, senderId = callerId, text = text, sentAt = now()))
        // The sender has obviously seen everything up to their own message.
        conversations.markReadUpTo(conversationId, callerId, checkNotNull(saved.id))
        return saved.toResponse(callerId)
    }

    private fun checkedText(raw: String?): String {
        val text = raw?.trim().orEmpty()
        val problem = when {
            text.isEmpty() -> "Write a message first."
            text.length > MAX_MESSAGE_LENGTH -> "Messages can be up to 1,000 characters."
            else -> null
        }
        if (problem != null) throw FieldValidationException(listOf(FieldProblem("text", problem)))
        return text
    }

    /** The conversation, if [callerId] is in it. A stranger gets the same 404 as for a missing conversation. */
    private fun rowFor(conversationId: Long, callerId: Long): ConversationRow =
        conversations.findRowById(conversationId)?.takeIf { it.includes(callerId) }
            ?: throw ResponseStatusException(HttpStatus.NOT_FOUND, "This conversation doesn't exist, or it isn't yours.")

    /** A token stays valid for up to an hour after its account is deleted, so writes check the account first. */
    private fun requireAccount(callerId: Long) {
        if (!users.existsById(callerId)) throw ResponseStatusException(HttpStatus.UNAUTHORIZED, "This account no longer exists.")
    }

    private fun now(): Instant = Instant.now(clock).truncatedTo(ChronoUnit.MILLIS)
}
