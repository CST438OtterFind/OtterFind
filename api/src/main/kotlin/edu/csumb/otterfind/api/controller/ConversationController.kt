package edu.csumb.otterfind.api.controller

import edu.csumb.otterfind.api.service.ConversationResponse
import edu.csumb.otterfind.api.service.MarkReadRequest
import edu.csumb.otterfind.api.service.MessageResponse
import edu.csumb.otterfind.api.service.MessagingService
import edu.csumb.otterfind.api.service.SendMessageRequest
import edu.csumb.otterfind.api.service.UnreadCountResponse
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import java.net.URI

/** Serves the conversation routes in docs/openapi.yaml (PRD-6). Every route needs a token. */
@RestController
class ConversationController(private val messaging: MessagingService) {
    /** Starts a conversation with a listing's poster: 201 for a new one, 200 for the caller's existing one. */
    @PostMapping("/api/items/{itemId}/conversations")
    fun start(@PathVariable itemId: Long, @AuthenticationPrincipal jwt: Jwt): ResponseEntity<ConversationResponse> {
        val started = messaging.start(itemId, jwt.userId())
        return if (started.created) {
            ResponseEntity.created(URI.create("/api/conversations/${started.conversation.id}")).body(started.conversation)
        } else {
            ResponseEntity.ok(started.conversation)
        }
    }

    /** The signed-in user's conversations, most recent activity first. */
    @GetMapping("/api/conversations")
    fun list(@AuthenticationPrincipal jwt: Jwt): List<ConversationResponse> = messaging.list(jwt.userId())

    /** How many of the signed-in user's conversations have unread messages. */
    @GetMapping("/api/conversations/unread-count")
    fun unreadCount(@AuthenticationPrincipal jwt: Jwt): UnreadCountResponse = messaging.unreadCount(jwt.userId())

    /** Marks a conversation read up to a message. */
    @PutMapping("/api/conversations/{conversationId}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun markRead(
        @PathVariable conversationId: Long,
        @RequestBody request: MarkReadRequest,
        @AuthenticationPrincipal jwt: Jwt,
    ) = messaging.markRead(conversationId, jwt.userId(), request)

    /** One of the signed-in user's conversations. */
    @GetMapping("/api/conversations/{conversationId}")
    fun get(@PathVariable conversationId: Long, @AuthenticationPrincipal jwt: Jwt): ConversationResponse =
        messaging.get(conversationId, jwt.userId())

    /** A conversation's messages, oldest first. */
    @GetMapping("/api/conversations/{conversationId}/messages")
    fun messages(@PathVariable conversationId: Long, @AuthenticationPrincipal jwt: Jwt): List<MessageResponse> =
        messaging.messages(conversationId, jwt.userId())

    /** Sends a message as the signed-in user. */
    @PostMapping("/api/conversations/{conversationId}/messages")
    @ResponseStatus(HttpStatus.CREATED)
    fun send(
        @PathVariable conversationId: Long,
        @RequestBody request: SendMessageRequest,
        @AuthenticationPrincipal jwt: Jwt,
    ): MessageResponse = messaging.send(conversationId, jwt.userId(), request)

    /** The token's subject is the user's ID, the same as in [ItemController]. */
    private fun Jwt.userId(): Long =
        subject?.toLongOrNull() ?: throw ResponseStatusException(HttpStatus.UNAUTHORIZED, "This access token doesn't name a user.")
}
