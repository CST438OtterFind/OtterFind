package edu.csumb.otterfind.api.service

import com.fasterxml.jackson.annotation.JsonProperty
import edu.csumb.otterfind.api.config.AppProperties
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.client.JdkClientHttpRequestFactory
import org.springframework.stereotype.Service
import org.springframework.util.LinkedMultiValueMap
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import org.springframework.web.client.RestClientResponseException
import org.springframework.web.server.ResponseStatusException
import java.net.http.HttpClient
import java.time.Duration

private const val GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
private const val GOOGLE_SIGN_IN_FAILED = "Google could not complete sign-in. Please try again."
private val GOOGLE_CONNECT_TIMEOUT = Duration.ofSeconds(10)
private val GOOGLE_READ_TIMEOUT = Duration.ofSeconds(20)

/** Backend code exchange from Appendix I §3.4. No Google token is persisted or returned to the app. */
@Service
class GoogleIdentityClient internal constructor(
    private val credentials: AppProperties.Google,
    private val http: RestClient,
    private val verifier: GoogleIdentityVerifier,
) {
    /** Uses the Web application's secret, which must never be shipped to Expo. */
    @Autowired
    constructor(properties: AppProperties, verifier: GoogleIdentityVerifier) : this(
        properties.oauth.google,
        RestClient.builder().requestFactory(googleRequestFactory()).build(),
        verifier,
    )

    /** Exchanges the original code, verifier and registered callback, then verifies Google's ID token. */
    fun exchange(code: String, codeVerifier: String, redirectUri: String): ProviderIdentity {
        validateRequest(code, codeVerifier, redirectUri)
        val form = LinkedMultiValueMap<String, String>().apply {
            add("client_id", credentials.webClientId)
            add("client_secret", credentials.webClientSecret)
            add("code", code)
            add("code_verifier", codeVerifier)
            add("redirect_uri", redirectUri)
            add("grant_type", "authorization_code")
        }
        val response = requestToken(form)
        if (response?.error != null) throw googleProviderFailure()
        val idToken = response?.idToken?.takeIf { it.isNotBlank() } ?: throw googleProviderFailure()
        return verifier.verify(idToken)
    }

    private fun validateRequest(code: String, verifier: String, redirectUri: String) {
        if (credentials.webClientId.isBlank() || credentials.webClientSecret.isBlank()) {
            throw ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Google sign-in is not configured.")
        }
        if (code.isBlank() || verifier.isBlank() || redirectUri !in credentials.redirectUris) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "A code, PKCE verifier and allowed callback URL are required.")
        }
    }

    // Discard provider response bodies: they can contain tokens, codes or other sensitive details.
    @Suppress("SwallowedException")
    private fun requestToken(form: LinkedMultiValueMap<String, String>): GoogleTokenResponse? = try {
        http.post().uri(GOOGLE_TOKEN_URL).accept(MediaType.APPLICATION_JSON)
            .contentType(MediaType.APPLICATION_FORM_URLENCODED).body(form).retrieve().body(GoogleTokenResponse::class.java)
    } catch (exception: RestClientResponseException) {
        val status = if (exception.statusCode == HttpStatus.BAD_REQUEST || exception.statusCode == HttpStatus.UNAUTHORIZED) {
            HttpStatus.BAD_REQUEST
        } else {
            HttpStatus.BAD_GATEWAY
        }
        throw ResponseStatusException(status, GOOGLE_SIGN_IN_FAILED)
    } catch (exception: RestClientException) {
        throw googleProviderFailure()
    }
}

private fun googleProviderFailure() = ResponseStatusException(HttpStatus.BAD_GATEWAY, GOOGLE_SIGN_IN_FAILED)

/** Both the token exchange and Google signing-key lookup use bounded network timeouts. */
internal fun googleRequestFactory(): JdkClientHttpRequestFactory {
    val client = HttpClient.newBuilder().connectTimeout(GOOGLE_CONNECT_TIMEOUT).build()
    return JdkClientHttpRequestFactory(client).apply { setReadTimeout(GOOGLE_READ_TIMEOUT) }
}

private data class GoogleTokenResponse(
    @param:JsonProperty("id_token") val idToken: String? = null,
    val error: String? = null,
)
