package edu.csumb.otterfind.api.service

import edu.csumb.otterfind.api.repository.Conversation
import edu.csumb.otterfind.api.repository.ConversationRepository
import edu.csumb.otterfind.api.repository.ConversationRow
import edu.csumb.otterfind.api.repository.ItemListing
import edu.csumb.otterfind.api.repository.ItemListingRepository
import edu.csumb.otterfind.api.repository.ListingCategory
import edu.csumb.otterfind.api.repository.ListingType
import edu.csumb.otterfind.api.repository.Message
import edu.csumb.otterfind.api.repository.MessageRepository
import edu.csumb.otterfind.api.repository.UserRepository
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import org.springframework.web.server.ResponseStatusException
import java.lang.reflect.Proxy
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Optional
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlin.test.assertTrue

class MessagingServiceTest {
    private val now = Instant.parse("2026-12-02T20:00:00Z")
    private val names = mapOf(POSTER to "Bob", ASKER to "Alice", STRANGER to "Carol")
    private val accounts = mutableSetOf(POSTER, ASKER, STRANGER)
    private val conversations = mutableListOf<Conversation>()
    private val messages = mutableListOf<Message>()

    private inline fun <reified T> fake(crossinline answer: (String, Array<out Any?>) -> Any?): T = Proxy.newProxyInstance(
        T::class.java.classLoader,
        arrayOf(T::class.java),
    ) { _, method, args -> answer(method.name, args ?: emptyArray()) } as T

    private val listing = ItemListing(
        id = ITEM,
        ownerId = POSTER,
        buildingId = 14,
        listingType = ListingType.FOUND,
        category = ListingCategory.KEYS,
        itemName = "Car keys on lanyard",
        description = null,
        floor = null,
        latitude = null,
        longitude = null,
        lastSeenAt = now,
        createdAt = now,
    )

    private fun row(conversation: Conversation): ConversationRow {
        val last = messages.filter { it.conversationId == conversation.id }.maxByOrNull { it.sentAt }
        return ConversationRow(
            id = checkNotNull(conversation.id),
            createdAt = conversation.createdAt,
            itemId = ITEM,
            itemTitle = listing.itemName,
            listingType = listing.listingType,
            buildingId = 14,
            buildingName = "Dining Commons",
            requesterId = conversation.requesterId,
            requesterName = names.getValue(conversation.requesterId),
            ownerId = POSTER,
            ownerName = names.getValue(POSTER),
            lastMessageId = last?.id,
            lastSenderId = last?.senderId,
            lastText = last?.text,
            lastSentAt = last?.sentAt,
        )
    }

    private val conversationRepository: ConversationRepository = fake { name, args ->
        when (name) {
            "insertIfAbsent" -> {
                val (itemId, requesterId) = args[0] as Long to args[1] as Long
                if (conversations.any { it.itemListingId == itemId && it.requesterId == requesterId }) {
                    null
                } else {
                    val id = conversations.size + 1L
                    conversations += Conversation(id, itemId, requesterId, args[2] as Instant)
                    id
                }
            }
            "findByItemListingIdAndRequesterId" -> conversations.find { it.itemListingId == args[0] && it.requesterId == args[1] }
            "findRowById" -> conversations.find { it.id == args[0] }?.let(::row)
            "findRowsFor" -> conversations.map(::row).filter { it.includes(args[0] as Long) }
            else -> error("Unexpected call: $name")
        }
    }

    private val messageRepository: MessageRepository = fake { name, args ->
        when (name) {
            "findByConversationIdOrderBySentAtAscIdAsc" -> messages.filter { it.conversationId == args[0] }
            "save" -> (args[0] as Message).copy(id = messages.size + 1L).also { messages += it }
            else -> error("Unexpected call: $name")
        }
    }

    private val listings: ItemListingRepository = fake { name, args ->
        when (name) {
            "findById" -> Optional.ofNullable(listing.takeIf { args[0] == ITEM })
            else -> error("Unexpected call: $name")
        }
    }

    private val users: UserRepository = fake { name, args ->
        when (name) {
            "existsById" -> (args[0] as Long) in accounts
            else -> error("Unexpected call: $name")
        }
    }

    private val service = MessagingService(conversationRepository, messageRepository, listings, users, Clock.fixed(now, ZoneOffset.UTC))

    private fun startedId(): Long = service.start(ITEM, ASKER).conversation.id

    private fun statusOf(block: () -> Unit): HttpStatus = HttpStatus.valueOf(assertFailsWith<ResponseStatusException> { block() }.statusCode.value())

    @Test
    fun `starting a conversation creates one with the poster`() {
        val started = service.start(ITEM, ASKER)

        assertTrue(started.created)
        assertEquals("Bob", started.conversation.otherParticipant.displayName)
        assertEquals("Car keys on lanyard", started.conversation.item.title)
        assertEquals("Dining Commons", started.conversation.item.building.name)
        assertEquals(1, conversations.size)
    }

    @Test
    fun `starting again returns the same conversation instead of a second one`() {
        val first = service.start(ITEM, ASKER)
        val again = service.start(ITEM, ASKER)

        assertEquals(false, again.created)
        assertEquals(first.conversation.id, again.conversation.id)
        assertEquals(1, conversations.size)
    }

    @Test
    fun `you can't start a conversation about your own post`() {
        assertEquals(HttpStatus.BAD_REQUEST, statusOf { service.start(ITEM, POSTER) })
        assertTrue(conversations.isEmpty())
    }

    @Test
    fun `an unknown listing is a 404`() {
        assertEquals(HttpStatus.NOT_FOUND, statusOf { service.start(MISSING, ASKER) })
    }

    @Test
    fun `a deleted account can't start a conversation or send a message`() {
        val id = startedId()
        accounts -= ASKER

        assertEquals(HttpStatus.UNAUTHORIZED, statusOf { service.start(ITEM, ASKER) })
        assertEquals(HttpStatus.UNAUTHORIZED, statusOf { service.send(id, ASKER, SendMessageRequest("Hello")) })
        assertTrue(messages.isEmpty())
    }

    @Test
    fun `each person sees the other one`() {
        val id = startedId()

        assertEquals(POSTER, service.get(id, ASKER).otherParticipant.id)
        assertEquals(ASKER, service.get(id, POSTER).otherParticipant.id)
    }

    @Test
    fun `a stranger gets the same 404 as for a conversation that doesn't exist`() {
        val id = startedId()
        val missing = assertFailsWith<ResponseStatusException> { service.get(MISSING, ASKER) }

        for (attempt in listOf<() -> Unit>(
            { service.get(id, STRANGER) },
            { service.messages(id, STRANGER) },
            { service.send(id, STRANGER, SendMessageRequest("Hello")) },
        )) {
            val refused = assertFailsWith<ResponseStatusException> { attempt() }
            assertEquals(HttpStatus.NOT_FOUND.value(), refused.statusCode.value())
            assertEquals(missing.reason, refused.reason)
        }
        assertTrue(messages.isEmpty())
        assertTrue(service.list(STRANGER).isEmpty())
    }

    @Test
    fun `sending trims the text and stores the caller as the sender`() {
        val id = startedId()

        val sent = service.send(id, ASKER, SendMessageRequest("  Are these my keys?  "))

        assertEquals("Are these my keys?", sent.text)
        assertEquals(ASKER, sent.senderId)
        assertTrue(sent.sentByMe)
        assertEquals(now, sent.sentAt)
    }

    @Test
    fun `messages say whose they are, for each viewer`() {
        val id = startedId()
        service.send(id, ASKER, SendMessageRequest("Are these my keys?"))
        service.send(id, POSTER, SendMessageRequest("Is there a blue tag?"))

        assertEquals(listOf(true, false), service.messages(id, ASKER).map { it.sentByMe })
        assertEquals(listOf(false, true), service.messages(id, POSTER).map { it.sentByMe })
    }

    @Test
    fun `the inbox shows the newest message, and whose it is`() {
        val id = startedId()
        service.send(id, ASKER, SendMessageRequest("Are these my keys?"))

        val asker = service.list(ASKER).single()
        val poster = service.list(POSTER).single()

        assertEquals("Are these my keys?", asker.lastMessage?.text)
        assertEquals(true, asker.lastMessage?.sentByMe)
        assertEquals(false, poster.lastMessage?.sentByMe)
        assertEquals(now, asker.lastActivityAt)
    }

    @Test
    fun `a conversation with no messages is dated by when it started`() {
        val conversation = service.start(ITEM, ASKER).conversation

        assertNull(conversation.lastMessage)
        assertEquals(conversation.createdAt, conversation.lastActivityAt)
    }

    @Test
    fun `an empty, blank or missing message is refused beside the text field`() {
        val id = startedId()

        for (text in listOf("", "   \n ", null)) {
            val refused = assertFailsWith<FieldValidationException> { service.send(id, ASKER, SendMessageRequest(text)) }
            assertEquals(listOf(FieldProblem("text", "Write a message first.")), refused.problems)
        }
        assertTrue(messages.isEmpty())
    }

    @Test
    fun `a message can be up to 1000 characters after trimming, and no longer`() {
        val id = startedId()

        assertEquals(MAX_MESSAGE_LENGTH, service.send(id, ASKER, SendMessageRequest(" ${"a".repeat(MAX_MESSAGE_LENGTH)} ")).text.length)
        val refused = assertFailsWith<FieldValidationException> { service.send(id, ASKER, SendMessageRequest("a".repeat(MAX_MESSAGE_LENGTH + 1))) }
        assertEquals("Messages can be up to 1,000 characters.", refused.problems.single().message)
        assertEquals(1, messages.size)
    }

    private companion object {
        const val POSTER = 7L
        const val ASKER = 8L
        const val STRANGER = 9L
        const val ITEM = 1L
        const val MISSING = 999L
    }
}
