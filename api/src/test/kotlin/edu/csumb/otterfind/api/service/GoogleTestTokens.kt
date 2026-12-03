package edu.csumb.otterfind.api.service

import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import edu.csumb.otterfind.api.config.AppProperties
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import java.time.Instant
import java.util.Date

/** Test-generated keys and claims. No real Google accounts, credentials or public-key requests are used. */
internal object GoogleTestTokens {
    val key: RSAKey = RSAKeyGenerator(2048).keyID("test-google-key").generate()
    val otherKey: RSAKey = RSAKeyGenerator(2048).keyID("test-google-key").generate()
    val credentials = AppProperties.Google("test-web-client.apps.googleusercontent.com", "test-only-secret")

    fun verifier(config: AppProperties.Google = credentials): GoogleIdentityVerifier = GoogleIdentityVerifier(
        config,
        NimbusJwtDecoder.withPublicKey(key.toRSAPublicKey()).build(),
    )

    fun signed(key: RSAKey = this.key, change: JWTClaimsSet.Builder.() -> Unit = {}): String {
        val now = Instant.now()
        val claims = JWTClaimsSet.Builder()
            .issuer("https://accounts.google.com")
            .audience(credentials.webClientId)
            .subject("stable-google-sub")
            .issueTime(Date.from(now))
            .expirationTime(Date.from(now.plusSeconds(300)))
            .claim("email", "otter@example.test")
            .claim("email_verified", true)
            .claim("name", "Otter Student")
            .apply(change)
            .build()
        return SignedJWT(JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.keyID).build(), claims)
            .apply { sign(RSASSASigner(key)) }.serialize()
    }
}
