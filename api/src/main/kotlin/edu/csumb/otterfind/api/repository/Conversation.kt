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

/** How many unread messages one conversation has for a user. Only conversations with some appear. */
data class UnreadCountRow(
    val conversationId: Long,
    val unread: Long,
)

/**
 * Joins conversation `c` to the messages that are unread for `:userId`: sent by the other person, with an ID
 * above the user's read point in `conversation_reads` (made by `V8__conversation_reads.sql`), or any such
 * message if the user has no read point yet. Ends with a WHERE, so callers add conditions with AND.
 */
private const val UNREAD_MESSAGES = """
    JOIN messages m ON m.conversation_id = c.id AND m.sender_id <> :userId
    LEFT JOIN conversation_reads cr ON cr.conversation_id = c.id AND cr.user_id = :userId
    WHERE m.id > COALESCE(cr.last_read_message_id, 0)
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

    /** Unread counts for every conversation [userId] is in that has unread messages. */
    @Query(
        """SELECT c.id AS conversation_id, COUNT(*) AS unread
           FROM conversations c
           JOIN item_listings l ON l.id = c.item_listing_id
           $UNREAD_MESSAGES
             AND (c.requester_id = :userId OR l.owner_id = :userId)
           GROUP BY c.id""",
    )
    fun unreadCountsFor(userId: Long): List<UnreadCountRow>

    /** How many messages in one conversation are unread for [userId]. Callers check that the user is in it. */
    @Query("SELECT COUNT(*) FROM conversations c $UNREAD_MESSAGES AND c.id = :conversationId")
    fun unreadCountIn(conversationId: Long, userId: Long): Long

    /** How many of [userId]'s conversations have at least one unread message, for the badge. */
    @Query(
        """SELECT COUNT(DISTINCT c.id)
           FROM conversations c
           JOIN item_listings l ON l.id = c.item_listing_id
           $UNREAD_MESSAGES
             AND (c.requester_id = :userId OR l.owner_id = :userId)""",
    )
    fun countConversationsWithUnread(userId: Long): Long

    /**
     * Moves [userId]'s read point in a conversation up to [messageId]. It never moves back, so an older ID
     * changes nothing. Returns the read point after the change.
     */
    @Query(
        """INSERT INTO conversation_reads (conversation_id, user_id, last_read_message_id)
           VALUES (:conversationId, :userId, :messageId)
           ON CONFLICT (conversation_id, user_id) DO UPDATE
           SET last_read_message_id = GREATEST(conversation_reads.last_read_message_id, EXCLUDED.last_read_message_id)
           RETURNING last_read_message_id""",
    )
    fun markReadUpTo(conversationId: Long, userId: Long, messageId: Long): Long
}

/** Reads and writes messages in Postgres. */
interface MessageRepository : ListCrudRepository<Message, Long> {
    /** A conversation's messages, oldest first. The ID breaks ties between messages sent in the same instant. */
    fun findByConversationIdOrderBySentAtAscIdAsc(conversationId: Long): List<Message>

    /** Whether a message with this ID belongs to this conversation. */
    fun existsByIdAndConversationId(id: Long, conversationId: Long): Boolean
}
