package edu.csumb.otterfind.api.controller

import edu.csumb.otterfind.api.service.Profile
import edu.csumb.otterfind.api.service.ProfileService
import edu.csumb.otterfind.api.service.ProfileUpdate
import org.springframework.http.HttpStatus
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/** Serves `/api/users/me` (PRD-1). The account always comes from the token, so nobody can name someone else's. */
@RestController
@RequestMapping("/api/users/me")
class UserController(private val profiles: ProfileService) {
    /** The signed-in user's account. */
    @GetMapping
    fun get(@AuthenticationPrincipal jwt: Jwt): Profile = profiles.get(jwt.userId())

    /** Changes the signed-in user's display name. */
    @PatchMapping
    fun update(@RequestBody request: ProfileUpdate, @AuthenticationPrincipal jwt: Jwt): Profile =
        profiles.rename(jwt.userId(), request.displayName)

    /** Deletes the signed-in user's account and everything they posted. */
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun delete(@AuthenticationPrincipal jwt: Jwt) = profiles.delete(jwt.userId())
}
