package edu.csumb.otterfind.api.controller

import edu.csumb.otterfind.api.service.ListingRequest
import edu.csumb.otterfind.api.service.ListingResponse
import edu.csumb.otterfind.api.service.ListingService
import edu.csumb.otterfind.api.service.MAX_PAGE_SIZE
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import java.net.URI

/** Serves `/api/items`, as described in docs/openapi.yaml. */
@RestController
@RequestMapping("/api/items")
class ItemController(private val listings: ListingService) {
    /** Lists one page of active listings, newest first. */
    @GetMapping
    fun listItems(
        @RequestParam(defaultValue = "$MAX_PAGE_SIZE") limit: Int,
        @RequestParam(defaultValue = "0") offset: Int,
        @AuthenticationPrincipal jwt: Jwt,
    ): List<ListingResponse> = listings.list(jwt.userId(), limit, offset)

    /** Posts a listing owned by the signed-in user. */
    @PostMapping
    fun createItem(@RequestBody request: ListingRequest, @AuthenticationPrincipal jwt: Jwt): ResponseEntity<ListingResponse> {
        val saved = listings.create(request, jwt.userId())
        return ResponseEntity.created(URI.create("/api/items/${saved.id}")).body(saved)
    }

    /** Shows one listing. */
    @GetMapping("/{itemId}")
    fun getItem(@PathVariable itemId: Long, @AuthenticationPrincipal jwt: Jwt): ListingResponse = listings.get(itemId, jwt.userId())

    /** Replaces the details of the signed-in user's own listing. */
    @PutMapping("/{itemId}")
    fun replaceItem(
        @PathVariable itemId: Long,
        @RequestBody request: ListingRequest,
        @AuthenticationPrincipal jwt: Jwt,
    ): ListingResponse = listings.update(itemId, request, jwt.userId())

    /** Deletes the signed-in user's own listing, or any listing for an admin. */
    @DeleteMapping("/{itemId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteItem(@PathVariable itemId: Long, @AuthenticationPrincipal jwt: Jwt) = listings.delete(itemId, jwt.userId())
}

/** The token's subject is the user's ID. */
internal fun Jwt.userId(): Long =
    subject?.toLongOrNull() ?: throw ResponseStatusException(HttpStatus.UNAUTHORIZED, "This access token doesn't name a user.")
