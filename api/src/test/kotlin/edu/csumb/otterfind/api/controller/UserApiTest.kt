package edu.csumb.otterfind.api.controller

import io.restassured.RestAssured.given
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

/** Runs the account routes (PRD-1) against real Postgres, including what deleting an account takes with it. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Testcontainers
class UserApiTest {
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

    private fun addUser(name: String): Long =
        jdbc.queryForObject(
            "INSERT INTO users (email, display_name, oauth_provider, oauth_provider_user_id) VALUES (?, ?, 'GITHUB', ?) RETURNING id",
            Long::class.java,
            "$name@example.test",
            name,
            name,
        )!!

    @BeforeEach
    fun resetData() {
        jdbc.update("DELETE FROM users")
        alice = addUser("alice")
        bob = addUser("bob")
    }

    private fun signedInAs(user: Long): RequestSpecification =
        given().port(port).contentType("application/json").header("Authorization", "Bearer ${signedToken(user.toString(), secretBase64, issuer)}")

    private fun postListing(user: Long): Long {
        val library = jdbc.queryForObject("SELECT id FROM buildings WHERE name = 'Library'", Long::class.java)!!
        val body = mapOf("title" to "Grey tabby cat", "listingType" to "LOST", "category" to "PET", "buildingId" to library)
        return signedInAs(user).body(body).post("/api/items").then().statusCode(201).extract().jsonPath().getLong("id")
    }

    private fun converse(user: Long, listing: Long) {
        val id = signedInAs(user).post("/api/items/$listing/conversations").then().statusCode(201).extract().jsonPath().getLong("id")
        signedInAs(user).body(mapOf("text" to "I think I saw it")).post("/api/conversations/$id/messages").then().statusCode(201)
    }

    private fun count(table: String): Int = jdbc.queryForObject("SELECT COUNT(*) FROM $table", Int::class.java)!!

    private fun nameOf(user: Long): String = jdbc.queryForObject("SELECT display_name FROM users WHERE id = ?", String::class.java, user)!!

    @Test
    fun `every account route needs a token`() {
        val anonymous = given().port(port).contentType("application/json")
        assertEquals(401, anonymous.get("/api/users/me").statusCode())
        assertEquals(401, anonymous.body(mapOf("displayName" to "x")).patch("/api/users/me").statusCode())
        assertEquals(401, anonymous.delete("/api/users/me").statusCode())
        assertEquals(2, count("users"))
    }

    @Test
    fun `you can read your own account`() {
        val me = signedInAs(alice).get("/api/users/me").then().statusCode(200).extract().jsonPath()

        assertEquals(alice, me.getLong("id"))
        assertEquals("alice", me.getString("displayName"))
        assertEquals("USER", me.getString("role"))
    }

    @Test
    fun `a new name is trimmed, saved and shown on your posts`() {
        val listing = postListing(alice)

        val renamed = signedInAs(alice).body(mapOf("displayName" to "  Alice A.  ")).patch("/api/users/me")

        assertEquals(200, renamed.statusCode(), renamed.asString())
        assertEquals("Alice A.", renamed.jsonPath().getString("displayName"))
        assertEquals("Alice A.", signedInAs(bob).get("/api/items/$listing").jsonPath().getString("postedBy"))
    }

    @Test
    fun `the account comes from the token, even if the request names someone else`() {
        signedInAs(alice).body(mapOf("id" to bob, "displayName" to "Changed", "role" to "ADMIN")).patch("/api/users/me")
            .then().statusCode(200)

        assertEquals("Changed", nameOf(alice))
        assertEquals("bob", nameOf(bob))
        assertEquals("USER", signedInAs(alice).get("/api/users/me").jsonPath().getString("role"))
    }

    @Test
    fun `a blank or too long name is a 400 beside the field, and nothing changes`() {
        listOf("   ", "a".repeat(61), null).forEach { name ->
            val response = signedInAs(alice).body(mapOf("displayName" to name)).patch("/api/users/me")
            assertEquals(400, response.statusCode())
            assertEquals(listOf("displayName"), response.jsonPath().getList<String>("errors.field"))
        }
        assertEquals("alice", nameOf(alice))
    }

    @Test
    fun `deleting your account removes your posts, conversations and messages, and nobody else's`() {
        val aliceListing = postListing(alice)
        val bobListing = postListing(bob)
        converse(bob, aliceListing)
        converse(alice, bobListing)

        signedInAs(alice).delete("/api/users/me").then().statusCode(204)

        assertEquals(listOf(bob), jdbc.queryForList("SELECT id FROM users", Long::class.java))
        assertEquals(listOf(bobListing), jdbc.queryForList("SELECT id FROM item_listings", Long::class.java))
        assertEquals(0, count("conversations"))
        assertEquals(0, count("messages"))
    }

    @Test
    fun `a token for a deleted account gets a 401`() {
        signedInAs(alice).delete("/api/users/me").then().statusCode(204)

        assertEquals(401, signedInAs(alice).get("/api/users/me").statusCode())
        assertEquals(401, signedInAs(alice).delete("/api/users/me").statusCode())
        assertEquals(1, count("users"))
    }
}
