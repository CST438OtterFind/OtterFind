package edu.csumb.otterfind.api.controller

import edu.csumb.otterfind.api.service.GoogleIdentityClient
import edu.csumb.otterfind.api.service.ProviderIdentity
import io.restassured.RestAssured.given
import io.restassured.response.Response
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.anyString
import org.mockito.Mockito.`when`
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.context.bean.override.mockito.MockitoBean
import org.springframework.web.server.ResponseStatusException
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.postgresql.PostgreSQLContainer
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** Real HTTP, Postgres and app JWTs with the separately tested Google exchange stubbed. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Testcontainers
class GoogleAuthApiTest {
    companion object {
        @Container
        @JvmStatic
        val postgres = PostgreSQLContainer("postgres:17-alpine")

        @DynamicPropertySource
        @JvmStatic
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url", postgres::getJdbcUrl)
            registry.add("spring.datasource.username", postgres::getUsername)
            registry.add("spring.datasource.password", postgres::getPassword)
        }
    }

    @LocalServerPort
    private var port = 0

    @MockitoBean
    private lateinit var google: GoogleIdentityClient

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    @Autowired
    private lateinit var decoder: JwtDecoder

    private val identity = ProviderIdentity("GOOGLE", "google-sub", "student@example.test", true, "Student")
    private val verifier = "a".repeat(43)

    @BeforeEach
    fun reset() {
        jdbc.update("DELETE FROM users")
        `when`(google.exchange(anyString(), anyString(), anyString())).thenReturn(identity)
    }

    private fun body(): Map<String, Any> = mapOf(
        "code" to "test-google-code", "codeVerifier" to verifier, "redirectUri" to "http://localhost:8081/auth",
    )

    private fun signIn(body: Map<String, Any> = body()): Response =
        given().port(port).contentType("application/json").body(body).post("/auth/google")

    private fun count(): Int = jdbc.queryForObject("SELECT COUNT(*) FROM users", Int::class.java)!!

    @Test
    fun `Google creates a USER account and returns an app JWT accepted by protected routes`() {
        val response = signIn(body() + ("role" to "ADMIN"))
        assertEquals(200, response.statusCode(), response.asString())
        val token = response.jsonPath().getString("token")
        val jwt = decoder.decode(token)
        assertEquals(response.jsonPath().getLong("user.id").toString(), jwt.subject)
        assertEquals(listOf("USER"), jwt.getClaimAsStringList("roles"))
        assertEquals("Student", response.jsonPath().getString("user.displayName"))
        assertEquals("GOOGLE", jdbc.queryForObject("SELECT oauth_provider FROM users", String::class.java))
        assertEquals("google-sub", jdbc.queryForObject("SELECT oauth_provider_user_id FROM users", String::class.java))
        assertTrue(response.header("Cache-Control").contains("no-store"))
        assertEquals(200, given().port(port).header("Authorization", "Bearer $token").get("/api/items").statusCode())
        assertEquals(401, given().port(port).get("/api/items").statusCode())
    }

    @Test
    fun `returning Google account is reused even when its email changes`() {
        val firstId = signIn().then().statusCode(200).extract().jsonPath().getLong("user.id")
        `when`(google.exchange(anyString(), anyString(), anyString())).thenReturn(identity.copy(email = "new@example.test"))
        val response = signIn()
        assertEquals(200, response.statusCode())
        assertEquals(firstId, response.jsonPath().getLong("user.id"))
        assertEquals(1, count())
    }

    @Test
    fun `Google cannot claim an email registered with GitHub`() {
        jdbc.update(
            "INSERT INTO users (email, display_name, oauth_provider, oauth_provider_user_id) VALUES (?, 'Existing', 'GITHUB', 'github-id')",
            identity.email,
        )
        val response = signIn()
        assertEquals(409, response.statusCode(), response.asString())
        assertTrue(response.jsonPath().getString("detail").contains("GitHub"))
        assertFalse(response.asString().contains("\"token\""))
        assertEquals(1, count())
        assertEquals("GITHUB", jdbc.queryForObject("SELECT oauth_provider FROM users", String::class.java))
    }

    @Test
    fun `invalid inputs and callbacks never reach Google`() {
        listOf(body() - "code", body() + ("codeVerifier" to "short"), body() + ("redirectUri" to "https://untrusted.example/auth"))
            .forEach { assertEquals(400, signIn(it).statusCode()) }
        verifyNoInteractions(google)
        assertEquals(0, count())
    }

    @Test
    fun `unverified identities never create users`() {
        `when`(google.exchange(anyString(), anyString(), anyString())).thenReturn(identity.copy(emailVerified = false))
        assertEquals(400, signIn().statusCode())
        assertEquals(0, count())
    }

    @Test
    fun `Google rejection is a safe problem response without creating a user`() {
        `when`(google.exchange(anyString(), anyString(), anyString()))
            .thenThrow(ResponseStatusException(HttpStatus.BAD_REQUEST, "Google ID token could not be verified. Please try again."))
        val response = signIn()
        assertEquals(400, response.statusCode())
        assertTrue(response.contentType().startsWith("application/problem+json"))
        assertEquals(0, count())
    }

    @Test
    fun `browser preflight for Google exchange is public`() {
        val response = given().port(port).header("Origin", "http://localhost:8081")
            .header("Access-Control-Request-Method", "POST").header("Access-Control-Request-Headers", "Content-Type")
            .options("/auth/google")
        assertEquals(200, response.statusCode())
        assertEquals("http://localhost:8081", response.header("Access-Control-Allow-Origin"))
    }
}
