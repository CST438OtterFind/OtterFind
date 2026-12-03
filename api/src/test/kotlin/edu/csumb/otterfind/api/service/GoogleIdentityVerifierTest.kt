package edu.csumb.otterfind.api.service

import edu.csumb.otterfind.api.config.AppProperties
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.test.web.client.MockRestServiceServer
import org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo
import org.springframework.test.web.client.response.MockRestResponseCreators.withServerError
import org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess
import org.springframework.web.client.RestTemplate
import org.springframework.web.server.ResponseStatusException
import java.time.Instant
import java.util.Date
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse

class GoogleIdentityVerifierTest {
    private val verifier = GoogleTestTokens.verifier()

    private fun rejected(token: String) {
        val error = assertFailsWith<ResponseStatusException> { verifier.verify(token) }
        assertEquals(HttpStatus.BAD_REQUEST, error.statusCode)
        assertFalse(error.toString().contains(token))
    }

    @Test
    fun `accepts both documented Google issuers and returns the stable subject`() {
        listOf("https://accounts.google.com", "accounts.google.com").forEach { issuer ->
            val identity = verifier.verify(GoogleTestTokens.signed { issuer(issuer) })
            assertEquals(ProviderIdentity("GOOGLE", "stable-google-sub", "otter@example.test", true, "Otter Student"), identity)
        }
    }

    @Test
    fun `rejects a token signed by another key`() {
        rejected(GoogleTestTokens.signed(key = GoogleTestTokens.otherKey))
    }

    @Test
    fun `rejects a token issued to another OAuth client`() {
        rejected(GoogleTestTokens.signed { audience("another-client.apps.googleusercontent.com") })
        rejected(GoogleTestTokens.signed { audience(emptyList<String>()) })
    }

    @Test
    fun `rejects a non Google issuer even with a valid signature`() {
        rejected(GoogleTestTokens.signed { issuer("https://untrusted.example") })
        rejected(GoogleTestTokens.signed { issuer(null) })
    }

    @Test
    fun `rejects expired tokens`() {
        rejected(GoogleTestTokens.signed {
            issueTime(Date.from(Instant.now().minusSeconds(600)))
            expirationTime(Date.from(Instant.now().minusSeconds(300)))
        })
    }

    @Test
    fun `rejects a token with no expiration rather than relying on optional timestamp validation`() {
        rejected(GoogleTestTokens.signed { expirationTime(null) })
    }

    @Test
    fun `rejects tokens not valid yet`() {
        rejected(GoogleTestTokens.signed { notBeforeTime(Date.from(Instant.now().plusSeconds(120))) })
    }

    @Test
    fun `requires a nonblank subject and email`() {
        rejected(GoogleTestTokens.signed { subject(null) })
        rejected(GoogleTestTokens.signed { subject(" ") })
        rejected(GoogleTestTokens.signed { claim("email", null) })
        rejected(GoogleTestTokens.signed { claim("email", " ") })
    }

    @Test
    fun `requires an explicitly verified email`() {
        rejected(GoogleTestTokens.signed { claim("email_verified", false) })
        rejected(GoogleTestTokens.signed { claim("email_verified", null) })
        rejected(GoogleTestTokens.signed { claim("email_verified", "true") })
    }

    @Test
    fun `uses email as the display name when Google omits the profile name`() {
        assertEquals("otter@example.test", verifier.verify(GoogleTestTokens.signed { claim("name", null) }).displayName)
        assertEquals("otter@example.test", verifier.verify(GoogleTestTokens.signed { claim("name", " ") }).displayName)
    }

    @Test
    fun `rejects an opaque access token or malformed JWT`() {
        rejected("opaque-access-token")
        rejected("not.a.valid.token")
    }

    @Test
    fun `missing configuration produces a safe unavailable error`() {
        val unconfigured = GoogleTestTokens.verifier(AppProperties.Google())
        val error = assertFailsWith<ResponseStatusException> { unconfigured.verify("not-a-token") }
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, error.statusCode)
    }

    @Test
    fun `fetches public signing keys once and reuses them for later tokens`() {
        val rest = RestTemplate()
        val server = MockRestServiceServer.bindTo(rest).build()
        val url = "https://www.googleapis.com/oauth2/v3/certs"
        server.expect(requestTo(url)).andRespond(withSuccess(
            "{\"keys\":[${GoogleTestTokens.key.toPublicJWK().toJSONString()}]}", MediaType.APPLICATION_JSON,
        ))
        val remote = GoogleIdentityVerifier(
            GoogleTestTokens.credentials,
            NimbusJwtDecoder.withJwkSetUri(url).restOperations(rest).build(),
        )
        repeat(2) { assertEquals("stable-google-sub", remote.verify(GoogleTestTokens.signed()).providerUserId) }
        server.verify()
    }

    @Test
    fun `signing key server failures produce a safe gateway response`() {
        val rest = RestTemplate()
        val server = MockRestServiceServer.bindTo(rest).build()
        val url = "https://www.googleapis.com/oauth2/v3/certs"
        server.expect(requestTo(url)).andRespond(withServerError().body("private-upstream-detail"))
        val remote = GoogleIdentityVerifier(
            GoogleTestTokens.credentials,
            NimbusJwtDecoder.withJwkSetUri(url).restOperations(rest).build(),
        )
        val error = assertFailsWith<ResponseStatusException> { remote.verify(GoogleTestTokens.signed()) }
        assertEquals(HttpStatus.BAD_GATEWAY, error.statusCode)
        assertFalse(error.toString().contains("private-upstream-detail"))
        server.verify()
    }
}
