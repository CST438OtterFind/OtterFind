package edu.csumb.otterfind.api.repository

import org.springframework.data.annotation.Id
import org.springframework.data.jdbc.repository.query.Query
import org.springframework.data.relational.core.mapping.Table
import org.springframework.data.repository.ListCrudRepository
import java.time.Instant

/**
 * One person asking about one listing, made by `V7__messaging.sql`. The other person is always the
 * listing's owner, so the two people are [requesterId] and the listing's `ownerId`.
 */
@Table("conversations")
data class Conversation(
    @Id val id: Long? = null,
    val itemListingId: Long,
    val requesterId: Long,
    val createdAt: Instant,
)

/** One message in a conversation. */
@Table("messages")
data class Message(
    @Id val id: Long? = null,
    val conversationId: Long,
    val senderId: Long,
    val text: String,
    val sentAt: Instant,
)

/** A conversation joined to its listing, both people and its newest message, so the inbox is one query. */
data class ConversationRow(
    val id: Long,
    val createdAt: Instant,
    val itemId: Long,
    val itemTitle: String,
    val listingType: ListingType,
    val buildingId: Long,
    val buildingName: String,
    val requesterId: Long,
    val requesterName: String,
    val ownerId: Long,
    val ownerName: String,
    val lastMessageId: Long?,
    val lastSenderId: Long?,
    val lastText: String?,
    val lastSentAt: Instant?,
)

private const val SELECT_ROWS = """
    SELECT c.id, c.created_at,
           l.id AS item_id, l.item_name AS item_title, l.listing_type, b.id AS building_id, b.name AS building_name,
           c.requester_id, r.display_name AS requester_name, l.owner_id, o.display_name AS owner_name,
           m.id AS last_message_id, m.sender_id AS last_sender_id, m.text AS last_text, m.sent_at AS last_sent_at
    FROM conversations c
    JOIN item_listings l ON l.id = c.item_listing_id
    JOIN buildings b ON b.id = l.building_id
    JOIN users r ON r.id = c.requester_id
    JOIN users o ON o.id = l.owner_id
    LEFT JOIN messages m ON m.id = (
        SELECT newest.id FROM messages newest
        WHERE newest.conversation_id = c.id
        ORDER BY newest.sent_at DESC, newest.id DESC
        LIMIT 1
    )
"""

/** Reads and writes conversations in Postgres. */
interface ConversationRepository : ListCrudRepository<Conversation, Long> {
    /** Every conversation [userId] is in, as the person asking or as the poster, most recent activity first. */
    @Query(
        """$SELECT_ROWS
           WHERE c.requester_id = :userId OR l.owner_id = :userId
           ORDER BY COALESCE(m.sent_at, c.created_at) DESC, c.id DESC""",
    )
    fun findRowsFor(userId: Long): List<ConversationRow>

    /** One conversation, or null if none has this ID. Callers check that the viewer is in it. */
    @Query("$SELECT_ROWS WHERE c.id = :id")
    fun findRowById(id: Long): ConversationRow?

    /** The conversation [requesterId] already has about a listing, if any. */
    fun findByItemListingIdAndRequesterId(itemListingId: Long, requesterId: Long): Conversation?

    /**
     * An atomic insert, so two taps that start the same conversation at once can't make two. Null means
     * the conversation already exists.
     */
    @Query(
        """INSERT INTO conversations (item_listing_id, requester_id, created_at)
           VALUES (:itemListingId, :requesterId, :createdAt)
           ON CONFLICT DO NOTHING RETURNING id""",
    )
    fun insertIfAbsent(itemListingId: Long, requesterId: Long, createdAt: Instant): Long?
}

/** Reads and writes messages in Postgres. */
interface MessageRepository : ListCrudRepository<Message, Long> {
    /** A conversation's messages, oldest first. The ID breaks ties between messages sent in the same instant. */
    fun findByConversationIdOrderBySentAtAscIdAsc(conversationId: Long): List<Message>
}
