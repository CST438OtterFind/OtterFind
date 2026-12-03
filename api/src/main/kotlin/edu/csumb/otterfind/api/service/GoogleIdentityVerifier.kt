package edu.csumb.otterfind.api.service

import edu.csumb.otterfind.api.config.AppProperties
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.stereotype.Service
import org.springframework.web.client.RestTemplate
import org.springframework.web.server.ResponseStatusException
import java.time.Instant

private const val GOOGLE_JWKS = "https://www.googleapis.com/oauth2/v3/certs"
private val GOOGLE_ISSUERS = setOf("https://accounts.google.com", "accounts.google.com")
private const val INVALID_GOOGLE_ID_TOKEN = "Google ID token could not be verified. Please try again."

/** Google's RS256 verifier is private to this service; the resource server still validates OtterFind's HS256 JWTs. */
@Service
class GoogleIdentityVerifier internal constructor(
    private val credentials: AppProperties.Google,
    private val decoder: NimbusJwtDecoder,
) {
    /** Google keys are fetched and cached by Nimbus when needed, without an extra JwtDecoder bean. */
    @Autowired
    constructor(properties: AppProperties) : this(
        properties.oauth.google,
        NimbusJwtDecoder.withJwkSetUri(GOOGLE_JWKS)
            .jwsAlgorithm(SignatureAlgorithm.RS256)
            .restOperations(RestTemplate(googleRequestFactory()))
            .build(),
    )

    init {
        decoder.setJwtValidator(
            DelegatingOAuth2TokenValidator(
                JwtValidators.createDefault(),
                OAuth2TokenValidator<Jwt>(::validateGoogleClaims),
            ),
        )
    }

    private fun validateGoogleClaims(jwt: Jwt): OAuth2TokenValidatorResult {
        val issuer = jwt.claims["iss"] as? String
        val audiences = jwt.claims["aud"] as? List<*>
        // The timestamp validator checks exp when present; Google ID tokens must also contain it.
        val valid = issuer in GOOGLE_ISSUERS && audiences?.contains(credentials.webClientId) == true && jwt.claims["exp"] is Instant
        return if (valid) OAuth2TokenValidatorResult.success() else OAuth2TokenValidatorResult.failure(
            OAuth2Error("invalid_token", "Google ID token claims are invalid.", null),
        )
    }

    /** Returns a stable Google subject and verified email only after cryptographic and claim validation. */
    fun verify(idToken: String): ProviderIdentity {
        if (credentials.webClientId.isBlank()) {
            throw ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Google sign-in is not configured.")
        }
        val jwt = decode(idToken)
        val subject = jwt.subject?.takeIf { it.isNotBlank() } ?: throw invalidGoogleToken()
        return identityFromClaims(subject, jwt.claims)
    }

    // Provider token contents and upstream errors must not leak through the API response or exception cause.
    @Suppress("SwallowedException")
    private fun decode(idToken: String): Jwt = try {
        decoder.decode(idToken)
    } catch (exception: BadJwtException) {
        throw invalidGoogleToken()
    } catch (exception: JwtException) {
        throw ResponseStatusException(HttpStatus.BAD_GATEWAY, "Google signing keys could not be loaded. Please try again.")
    }

    private fun identityFromClaims(subject: String, claims: Map<String, Any>): ProviderIdentity {
        val email = (claims["email"] as? String)?.trim()?.takeIf { it.isNotBlank() } ?: throw invalidGoogleToken()
        if (claims["email_verified"] != true) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Verify your email at Google before signing in.")
        }
        val name = (claims["name"] as? String)?.takeIf { it.isNotBlank() } ?: email
        return ProviderIdentity("GOOGLE", subject, email, true, name)
    }
}

private fun invalidGoogleToken() = ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID_GOOGLE_ID_TOKEN)
