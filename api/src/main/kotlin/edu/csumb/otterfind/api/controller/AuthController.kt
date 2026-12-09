package edu.csumb.otterfind.api.controller

import edu.csumb.otterfind.api.config.AppProperties
import edu.csumb.otterfind.api.service.AccountService
import edu.csumb.otterfind.api.service.AppTokenService
import edu.csumb.otterfind.api.service.GitHubIdentityClient
import edu.csumb.otterfind.api.service.GoogleIdentityVerifier
import edu.csumb.otterfind.api.service.GoogleIdentityClient
import edu.csumb.otterfind.api.service.ProviderIdentity
import jakarta.validation.Valid
import jakarta.validation.constraints.AssertTrue
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException

/** The code and PKCE verifier from the same Expo authorization request. */
data class CodeExchangeRequest(
    @field:NotBlank @field:Size(max = 2048) val code: String,
    @field:Pattern(regexp = "[A-Za-z0-9._~-]{43,128}") val codeVerifier: String,
    @field:NotBlank @field:Size(max = 2048) val redirectUri: String,
)

/** Exactly one Google flow: a native ID token, or the complete web code exchange. */
data class GoogleAuthRequest(
    @field:Size(max = 16384) val idToken: String? = null,
    @field:Size(max = 2048) val code: String? = null,
    @field:Pattern(regexp = "[A-Za-z0-9._~-]{43,128}") val codeVerifier: String? = null,
    @field:Size(max = 2048) val redirectUri: String? = null,
) {
    @AssertTrue(message = "Provide either an ID token or a complete code exchange, never both.")
    fun isValidFlow(): Boolean = if (idToken != null) {
        idToken.isNotBlank() && code == null && codeVerifier == null && redirectUri == null
    } else {
        !code.isNullOrBlank() && !codeVerifier.isNullOrBlank() && !redirectUri.isNullOrBlank()
    }
}

/** Public account fields returned after sign-in. */
data class AuthUserResponse(val id: Long, val email: String?, val displayName: String, val role: String)

/** The app token is distinct from provider tokens, which never leave the identity clients. */
data class AuthResponse(val token: String, val user: AuthUserResponse)

/** Stateless backend code exchange from Appendix I, sections 3.4 and 3.5. */
@RestController
@RequestMapping("/auth")
class AuthController(
    private val github: GitHubIdentityClient,
    private val google: GoogleIdentityClient,
    private val googleVerifier: GoogleIdentityVerifier,
    private val accounts: AccountService,
    private val tokens: AppTokenService,
    private val properties: AppProperties,
) {
    /** Completes GitHub sign-in, creating an account only after the provider identity has been verified. */
    @PostMapping("/github")
    fun github(@Valid @RequestBody request: CodeExchangeRequest): ResponseEntity<AuthResponse> {
        if (request.redirectUri !in properties.oauth.github.redirectUris) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "This sign-in callback URL is not allowed.")
        }
        return finish(github.exchange(request.code, request.codeVerifier, request.redirectUri))
    }

    /** Native ID tokens and web code exchanges share verification, account lookup and app JWT issuance. */
    @PostMapping("/google")
    fun google(@Valid @RequestBody request: GoogleAuthRequest): ResponseEntity<AuthResponse> {
        if (request.idToken != null) return finish(googleVerifier.verify(request.idToken))
        if (request.redirectUri !in properties.oauth.google.redirectUris) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "This sign-in callback URL is not allowed.")
        }
        return finish(
            google.exchange(requireNotNull(request.code), requireNotNull(request.codeVerifier), requireNotNull(request.redirectUri)),
        )
    }

    private fun finish(identity: ProviderIdentity): ResponseEntity<AuthResponse> {
        val user = accounts.findOrCreate(identity)
        val response = AuthResponse(
            tokens.issueFor(user),
            AuthUserResponse(requireNotNull(user.id), user.email, user.displayName, user.role),
        )
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(response)
    }
}
