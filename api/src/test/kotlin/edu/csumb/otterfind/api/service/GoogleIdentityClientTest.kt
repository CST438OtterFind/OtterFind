package edu.csumb.otterfind.api.service

import edu.csumb.otterfind.api.config.AppProperties
import org.junit.jupiter.api.Test
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.test.web.client.MockRestServiceServer
import org.springframework.test.web.client.match.MockRestRequestMatchers.content
import org.springframework.test.web.client.match.MockRestRequestMatchers.header
import org.springframework.test.web.client.match.MockRestRequestMatchers.method
import org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo
import org.springframework.test.web.client.response.MockRestResponseCreators.withException
import org.springframework.test.web.client.response.MockRestResponseCreators.withStatus
import org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess
import org.springframework.util.LinkedMultiValueMap
import org.springframework.web.client.RestClient
import org.springframework.web.server.ResponseStatusException
import java.io.IOException
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse

class GoogleIdentityClientTest {
    private val builder = RestClient.builder()
    private val server = MockRestServiceServer.bindTo(builder).build()
    private val verifier = GoogleTestTokens.verifier()
    private val client = GoogleIdentityClient(GoogleTestTokens.credentials, builder.build(), verifier)
    private val callback = "http://localhost:8081/auth"
    private val codeVerifier = "a".repeat(43)

    private fun exchange() = client.exchange("test-code", codeVerifier, callback)

    private fun respond(body: String) {
        server.expect(requestTo("https://oauth2.googleapis.com/token"))
            .andRespond(withSuccess(body, MediaType.APPLICATION_JSON))
    }

    @Test
    fun `posts the Web client credentials and original PKCE fields then verifies the ID token`() {
        val form = LinkedMultiValueMap<String, String>().apply {
            add("client_id", GoogleTestTokens.credentials.webClientId)
            add("client_secret", GoogleTestTokens.credentials.webClientSecret)
            add("code", "test-code")
            add("code_verifier", codeVerifier)
            add("redirect_uri", callback)
            add("grant_type", "authorization_code")
        }
        val idToken = GoogleTestTokens.signed()
        server.expect(requestTo("https://oauth2.googleapis.com/token"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(header("Accept", "application/json"))
            .andExpect(content().contentType(MediaType.APPLICATION_FORM_URLENCODED))
            .andExpect(content().formData(form))
            .andRespond(withSuccess("""{"id_token":"$idToken","access_token":"never-returned","expires_in":3600}""", MediaType.APPLICATION_JSON))
        assertEquals(ProviderIdentity("GOOGLE", "stable-google-sub", "otter@example.test", true, "Otter Student"), exchange())
        server.verify()
    }

    @Test
    fun `an access token without an ID token cannot establish identity`() {
        respond("""{"access_token":"opaque-access-token"}""")
        assertEquals(HttpStatus.BAD_GATEWAY, assertFailsWith<ResponseStatusException> { exchange() }.statusCode)
        server.verify()
    }

    @Test
    fun `a successful exchange cannot bypass ID token verification`() {
        val idToken = GoogleTestTokens.signed { audience("wrong-client") }
        respond("""{"id_token":"$idToken"}""")
        assertEquals(HttpStatus.BAD_REQUEST, assertFailsWith<ResponseStatusException> { exchange() }.statusCode)
        server.verify()
    }

    @Test
    fun `a revoked or expired authorization code returns a safe bad request`() {
        server.expect(requestTo("https://oauth2.googleapis.com/token"))
            .andRespond(withStatus(HttpStatus.BAD_REQUEST).contentType(MediaType.APPLICATION_JSON)
                .body("""{"error":"invalid_grant","error_description":"private-code-or-provider-detail"}"""))
        val error = assertFailsWith<ResponseStatusException> { exchange() }
        assertEquals(HttpStatus.BAD_REQUEST, error.statusCode)
        assertFalse(error.toString().contains("private-code-or-provider-detail"))
        server.verify()
    }

    @Test
    fun `Google outages and network failures become safe gateway errors`() {
        server.expect(requestTo("https://oauth2.googleapis.com/token")).andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE))
        assertEquals(HttpStatus.BAD_GATEWAY, assertFailsWith<ResponseStatusException> { exchange() }.statusCode)
        server.verify()
        server.reset()
        server.expect(requestTo("https://oauth2.googleapis.com/token")).andRespond(withException(IOException("timeout")))
        assertEquals(HttpStatus.BAD_GATEWAY, assertFailsWith<ResponseStatusException> { exchange() }.statusCode)
        server.verify()
    }

    @Test
    fun `malformed or empty provider responses cannot authenticate`() {
        listOf("not-json", "", "{}", """{"id_token":" "}""", """{"error":"server_error"}""").forEach { body ->
            respond(body)
            assertEquals(HttpStatus.BAD_GATEWAY, assertFailsWith<ResponseStatusException> { exchange() }.statusCode)
            server.verify()
            server.reset()
        }
    }

    @Test
    fun `missing credentials are rejected before contacting Google`() {
        val unconfigured = GoogleIdentityClient(AppProperties.Google(), builder.build(), verifier)
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, assertFailsWith<ResponseStatusException> {
            unconfigured.exchange("test-code", codeVerifier, callback)
        }.statusCode)
        server.verify()
    }

    @Test
    fun `blank codes and verifiers or unregistered callbacks are rejected without contacting Google`() {
        listOf(
            Triple(" ", codeVerifier, callback),
            Triple("test-code", " ", callback),
            Triple("test-code", codeVerifier, "https://untrusted.example/auth"),
        ).forEach { (code, verifier, redirect) ->
            assertEquals(HttpStatus.BAD_REQUEST, assertFailsWith<ResponseStatusException> { client.exchange(code, verifier, redirect) }.statusCode)
        }
        server.verify()
    }
}
