package edu.csumb.otterfind.api.controller

import io.restassured.RestAssured.given
import io.restassured.response.Response
import io.restassured.specification.RequestSpecification
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.postgresql.PostgreSQLContainer
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Runs the conversation routes (PRD-6) against real Postgres. Bob posts a listing, Alice asks about it, and Carol
 * is a stranger who must never see their conversation.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Testcontainers
class MessagingApiTest {
    companion object {
        @Container
        @JvmStatic
        val postgres = PostgreSQLContainer("postgres:17-alpine")

        @DynamicPropertySource
        @JvmStatic
        fun useContainerDatabase(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url", postgres::getJdbcUrl)
            registry.add("spring.datasource.username", postgres::getUsername)
            registry.add("spring.datasource.password", postgres::getPassword)
        }
    }

    @LocalServerPort
    private var port = 0

    @Value("\${app.jwt.secret-base64}")
    private lateinit var secretBase64: String

    @Value("\${app.jwt.issuer}")
    private lateinit var issuer: String

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private var alice = 0L
    private var bob = 0L
    private var carol = 0L
    private var itemId = 0L

    private fun addUser(email: String): Long =
        jdbc.queryForObject(
            "INSERT INTO users (email, display_name, oauth_provider, oauth_provider_user_id) VALUES (?, ?, 'GITHUB', ?) RETURNING id",
            Long::class.java,
            email,
            email.substringBefore('@').replaceFirstChar { it.uppercase() },
            email,
        )!!

    private fun signedInAs(user: Long): RequestSpecification =
        given().port(port).header("Authorization", "Bearer ${signedToken(user.toString(), secretBase64, issuer)}")

    private fun postListing(owner: Long, title: String = "Car keys on lanyard"): Long {
        val libraryId = jdbc.queryForObject("SELECT id FROM buildings WHERE name = 'Library'", Long::class.java)!!
        val body = mapOf("title" to title, "listingType" to "FOUND", "category" to "KEYS", "buildingId" to libraryId)
        return signedInAs(owner).contentType("application/json").body(body).post("/api/items")
            .then().statusCode(201).extract().jsonPath().getLong("id")
    }

    @BeforeEach
    fun resetData() {
        jdbc.update("DELETE FROM users")
        alice = addUser("alice@example.test")
        bob = addUser("bob@example.test")
        carol = addUser("carol@example.test")
        itemId = postListing(bob)
    }

    private fun start(user: Long, item: Long = itemId): Response = signedInAs(user).post("/api/items/$item/conversations")

    private fun startedId(user: Long = alice): Long = start(user).then().statusCode(201).extract().jsonPath().getLong("id")

    private fun send(user: Long, conversationId: Long, text: Any?): Response =
        signedInAs(user).contentType("application/json").body(mapOf("text" to text)).post("/api/conversations/$conversationId/messages")

    private fun sentId(user: Long, conversationId: Long, text: String): Long =
        send(user, conversationId, text).then().statusCode(201).extract().jsonPath().getLong("id")

    private fun markRead(user: Long, conversationId: Long, messageId: Any?): Response =
        signedInAs(user).contentType("application/json").body(mapOf("lastReadMessageId" to messageId))
            .put("/api/conversations/$conversationId/read")

    private fun unreadBadge(user: Long): Int =
        signedInAs(user).get("/api/conversations/unread-count").then().statusCode(200).extract().jsonPath().getInt("count")

    private fun inboxUnread(user: Long): Int =
        signedInAs(user).get("/api/conversations").then().statusCode(200).extract().jsonPath().getInt("[0].unreadCount")

    private fun readCount(): Int = jdbc.queryForObject("SELECT COUNT(*) FROM conversation_reads", Int::class.java)!!

    private fun messageCount(): Int = jdbc.queryForObject("SELECT COUNT(*) FROM messages", Int::class.java)!!

    private fun conversationCount(): Int = jdbc.queryForObject("SELECT COUNT(*) FROM conversations", Int::class.java)!!

    private fun assertProblem(response: Response, status: Int) {
        assertEquals(status, response.statusCode())
        assertTrue(response.contentType().startsWith("application/problem+json"), "Content type was ${response.contentType()}")
    }

    @Test
    fun `every messaging route needs a token`() {
        val anonymous = { given().port(port).contentType("application/json") }
        assertEquals(401, anonymous().post("/api/items/$itemId/conversations").statusCode())
        assertEquals(401, anonymous().get("/api/conversations").statusCode())
        assertEquals(401, anonymous().get("/api/conversations/1").statusCode())
        assertEquals(401, anonymous().get("/api/conversations/1/messages").statusCode())
        assertEquals(401, anonymous().body(mapOf("text" to "Hi")).post("/api/conversations/1/messages").statusCode())
        assertEquals(401, anonymous().get("/api/conversations/unread-count").statusCode())
        assertEquals(401, anonymous().body(mapOf("lastReadMessageId" to 1)).put("/api/conversations/1/read").statusCode())
    }

    @Test
    fun `starting a conversation returns it with the listing and the poster`() {
        val response = start(alice)

        assertEquals(201, response.statusCode())
        val id = response.jsonPath().getLong("id")
        assertEquals("/api/conversations/$id", response.header("Location"))
        assertEquals("Car keys on lanyard", response.jsonPath().getString("item.title"))
        assertEquals("FOUND", response.jsonPath().getString("item.listingType"))
        assertEquals("Library", response.jsonPath().getString("item.building.name"))
        assertEquals(bob, response.jsonPath().getLong("otherParticipant.id"))
        assertEquals("Bob", response.jsonPath().getString("otherParticipant.displayName"))
        assertEquals(null, response.jsonPath().get<Any?>("lastMessage"))
    }

    @Test
    fun `starting again returns the same conversation with 200`() {
        val id = startedId()

        val again = start(alice)

        assertEquals(200, again.statusCode())
        assertEquals(id, again.jsonPath().getLong("id"))
        assertEquals(1, conversationCount())
    }

    @Test
    fun `you can't start a conversation about your own post`() {
        assertProblem(start(bob), 400)
        assertEquals(0, conversationCount())
    }

    @Test
    fun `an unknown listing is a 404`() {
        assertProblem(start(alice, item = 999_999), 404)
    }

    @Test
    fun `both people see the conversation in their inbox, each with the other person`() {
        val id = startedId()

        val aliceInbox = signedInAs(alice).get("/api/conversations").then().statusCode(200).extract().jsonPath()
        val bobInbox = signedInAs(bob).get("/api/conversations").then().statusCode(200).extract().jsonPath()

        assertEquals(listOf(id.toInt()), aliceInbox.getList<Int>("id"))
        assertEquals(listOf(id.toInt()), bobInbox.getList<Int>("id"))
        assertEquals("Bob", aliceInbox.getString("[0].otherParticipant.displayName"))
        assertEquals("Alice", bobInbox.getString("[0].otherParticipant.displayName"))
    }

    @Test
    fun `sending a message stores it trimmed, from the token's user`() {
        val id = startedId()

        val response = send(alice, id, "  Are these my keys?  ")

        assertEquals(201, response.statusCode())
        assertEquals("Are these my keys?", response.jsonPath().getString("text"))
        assertEquals(alice, response.jsonPath().getLong("senderId"))
        assertEquals(true, response.jsonPath().getBoolean("sentByMe"))
    }

    @Test
    fun `the sender comes from the token, even if the request names someone else`() {
        val id = startedId()

        val body = mapOf("text" to "Hello", "senderId" to bob)
        signedInAs(alice).contentType("application/json").body(body).post("/api/conversations/$id/messages").then().statusCode(201)

        assertEquals(alice, jdbc.queryForObject("SELECT sender_id FROM messages", Long::class.java))
    }

    @Test
    fun `both people read the messages oldest first, each marked with whose it is`() {
        val id = startedId()
        send(alice, id, "Are these my keys?").then().statusCode(201)
        send(bob, id, "Is there a blue tag?").then().statusCode(201)

        val forAlice = signedInAs(alice).get("/api/conversations/$id/messages").then().statusCode(200).extract().jsonPath()
        val forBob = signedInAs(bob).get("/api/conversations/$id/messages").then().statusCode(200).extract().jsonPath()

        assertEquals(listOf("Are these my keys?", "Is there a blue tag?"), forAlice.getList<String>("text"))
        assertEquals(listOf(true, false), forAlice.getList<Boolean>("sentByMe"))
        assertEquals(listOf(false, true), forBob.getList<Boolean>("sentByMe"))
    }

    @Test
    fun `the inbox shows each conversation's newest message, most recent activity first`() {
        val keys = startedId()
        val laptop = start(alice, item = postListing(bob, "Silver laptop")).then().statusCode(201).extract().jsonPath().getLong("id")
        // The laptop conversation has no messages, so its start is its latest activity. Moving it an hour earlier means
        // the order can't depend on two writes landing in the same millisecond.
        jdbc.update("UPDATE conversations SET created_at = created_at - INTERVAL '1 hour' WHERE id = ?", laptop)
        send(alice, keys, "Are these my keys?").then().statusCode(201)

        val inbox = signedInAs(alice).get("/api/conversations").then().statusCode(200).extract().jsonPath()

        assertEquals(listOf(keys.toInt(), laptop.toInt()), inbox.getList<Int>("id"))
        assertEquals("Are these my keys?", inbox.getString("[0].lastMessage.text"))
        assertEquals(inbox.getString("[0].lastMessage.sentAt"), inbox.getString("[0].lastActivityAt"))
        assertEquals(null, inbox.get<Any?>("[1].lastMessage"))
    }

    @Test
    fun `an empty or too long message is a 400 beside the text field, and nothing is saved`() {
        val id = startedId()

        for (text in listOf("   ", null, "a".repeat(1001))) {
            val response = send(alice, id, text)
            assertProblem(response, 400)
            assertEquals(listOf("text"), response.jsonPath().getList<String>("errors.field"))
        }
        assertEquals(0, messageCount())
        assertEquals(201, send(alice, id, "a".repeat(1000)).statusCode())
    }

    @Test
    fun `ownership - a stranger gets 404 on someone else's conversation and can't send to it`() {
        val id = startedId()
        send(alice, id, "Are these my keys?").then().statusCode(201)

        assertProblem(signedInAs(carol).get("/api/conversations/$id"), 404)
        assertProblem(signedInAs(carol).get("/api/conversations/$id/messages"), 404)
        assertProblem(send(carol, id, "Let me in"), 404)
        assertEquals(0, signedInAs(carol).get("/api/conversations").jsonPath().getList<Any>("$").size)
        assertEquals(1, messageCount())
    }

    @Test
    fun `an unknown conversation is a 404`() {
        assertProblem(signedInAs(alice).get("/api/conversations/999999"), 404)
        assertProblem(signedInAs(alice).get("/api/conversations/999999/messages"), 404)
        assertProblem(send(alice, 999_999, "Hello"), 404)
    }

    @Test
    fun `deleting the listing deletes its conversations and messages`() {
        val id = startedId()
        send(alice, id, "Are these my keys?").then().statusCode(201)

        signedInAs(bob).delete("/api/items/$itemId").then().statusCode(204)

        assertEquals(0, conversationCount())
        assertEquals(0, messageCount())
    }

    @Test
    fun `deleting either account deletes the conversation for both people`() {
        startedId()
        jdbc.update("DELETE FROM users WHERE id = ?", alice)
        assertEquals(0, conversationCount())

        startedId(carol)
        jdbc.update("DELETE FROM users WHERE id = ?", bob)
        assertEquals(0, conversationCount())
    }

    @Test
    fun `the other person's messages are unread until marked read, and the badge counts conversations`() {
        val id = startedId()
        sentId(bob, id, "Is there a blue tag?")
        val newest = sentId(bob, id, "They're at the front desk.")
        val other = startedId(carol)
        sentId(bob, other, "Hi Carol")

        assertEquals(2, inboxUnread(alice))
        assertEquals(2, signedInAs(alice).get("/api/conversations/$id").jsonPath().getInt("unreadCount"))
        assertEquals(1, unreadBadge(alice))
        assertEquals(0, unreadBadge(bob))

        assertEquals(204, markRead(alice, id, newest).statusCode())

        assertEquals(0, inboxUnread(alice))
        assertEquals(0, unreadBadge(alice))
        assertEquals(1, unreadBadge(carol))
    }

    @Test
    fun `the read point never moves back, and replying marks your own side read`() {
        val id = startedId()
        val older = sentId(bob, id, "Is there a blue tag?")
        val newer = sentId(bob, id, "They're at the front desk.")

        markRead(alice, id, newer).then().statusCode(204)
        markRead(alice, id, older).then().statusCode(204)
        assertEquals(0, inboxUnread(alice))

        sentId(alice, id, "On my way.")
        assertEquals(0, inboxUnread(alice))
        assertEquals(1, inboxUnread(bob))
        assertEquals(1, unreadBadge(bob))
    }

    @Test
    fun `marking read needs a message from this conversation, beside its field`() {
        val id = startedId()
        val elsewhere = sentId(bob, startedId(carol), "Hi Carol")

        for (messageId in listOf(null, elsewhere, 999_999L)) {
            val response = markRead(alice, id, messageId)
            assertProblem(response, 400)
            assertEquals(listOf("lastReadMessageId"), response.jsonPath().getList<String>("errors.field"))
        }
        assertEquals(1, readCount())
    }

    @Test
    fun `ownership - a stranger can't mark someone else's conversation read`() {
        val id = startedId()
        val sent = sentId(bob, id, "Is there a blue tag?")

        assertProblem(markRead(carol, id, sent), 404)
        assertEquals(0, unreadBadge(carol))
        assertEquals(1, unreadBadge(alice))
    }

    @Test
    fun `deleting the conversation deletes its read points`() {
        val id = startedId()
        sentId(alice, id, "Are these my keys?")
        assertEquals(1, readCount())

        signedInAs(bob).delete("/api/items/$itemId").then().statusCode(204)

        assertEquals(0, readCount())
    }

    @Test
    fun `a token for a deleted account can't start a conversation`() {
        jdbc.update("DELETE FROM users WHERE id = ?", alice)
        assertEquals(401, start(alice).statusCode())
        assertEquals(0, conversationCount())
    }
}
