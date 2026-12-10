package edu.csumb.otterfind.api.service

import edu.csumb.otterfind.api.repository.BuildingRepository
import edu.csumb.otterfind.api.repository.ItemListing
import edu.csumb.otterfind.api.repository.ItemListingRepository
import edu.csumb.otterfind.api.repository.UserRepository
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.web.server.ResponseStatusException
import java.time.Clock
import java.time.Instant
import java.time.temporal.ChronoUnit

/** The most listings one request can ask for, and the default. */
const val MAX_PAGE_SIZE = 200

/** Posts, reads, changes and deletes lost and found listings. */
@Service
class ListingService(
    private val listings: ItemListingRepository,
    private val buildings: BuildingRepository,
    private val users: UserRepository,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(ListingService::class.java)

    /** Returns one page of active listings, newest first. Fails with a 400 if [limit] or [offset] is out of range. */
    fun list(viewerId: Long, limit: Int = MAX_PAGE_SIZE, offset: Int = 0): List<ListingResponse> {
        val problems = buildList {
            if (limit !in 1..MAX_PAGE_SIZE) add(FieldProblem("limit", "limit must be between 1 and $MAX_PAGE_SIZE"))
            if (offset < 0) add(FieldProblem("offset", "offset can't be negative"))
        }
        if (problems.isNotEmpty()) throw FieldValidationException(problems)
        return listings.findActiveRows(limit, offset).map { it.toResponse(viewerId) }
    }

    /** Returns one listing, or fails with a 404. */
    fun get(id: Long, viewerId: Long): ListingResponse = rowOrNotFound(id).toResponse(viewerId)

    /** Validates and saves a listing owned by [ownerId], and returns it. */
    fun create(request: ListingRequest, ownerId: Long): ListingResponse {
        // A token stays valid for up to an hour after its account is deleted.
        if (!users.existsById(ownerId)) throw ResponseStatusException(HttpStatus.UNAUTHORIZED, "This account no longer exists.")
        val now = Instant.now(clock).truncatedTo(ChronoUnit.MILLIS)
        val saved = listings.save(validateListing(request, buildings::existsById, now).toListing(ownerId, now))
        return rowOrNotFound(checkNotNull(saved.id)).toResponse(ownerId)
    }

    /**
     * Replaces a listing's details if [requesterId] posted it. Fails with a 404 if it doesn't exist, a 403 if it's
     * someone else's, or a 400 for invalid fields. An admin can delete someone's post but not rewrite it.
     */
    fun update(id: Long, request: ListingRequest, requesterId: Long): ListingResponse {
        val existing = listings.findById(id).orElseThrow { notFound() }
        if (existing.ownerId != requesterId) {
            throw ResponseStatusException(HttpStatus.FORBIDDEN, "Only the person who posted this can change it.")
        }
        val now = Instant.now(clock).truncatedTo(ChronoUnit.MILLIS)
        val valid = validateListing(request.copy(lastSeenAt = request.lastSeenAt ?: existing.lastSeenAt), buildings::existsById, now)
        listings.save(valid.toListing(existing.ownerId, existing.createdAt).copy(id = existing.id, status = existing.status))
        return rowOrNotFound(id).toResponse(requesterId)
    }

    /**
     * Deletes a listing if [requesterId] posted it or is an admin. Fails with a 404 if it doesn't exist, or a 403 if
     * it's someone else's.
     */
    fun delete(id: Long, requesterId: Long) {
        val listing = listings.findById(id).orElseThrow { notFound() }
        if (listing.ownerId != requesterId) {
            // The role comes from the database, not the token, so revoking it takes effect at once.
            if (users.findById(requesterId).orElse(null)?.role != "ADMIN") {
                throw ResponseStatusException(HttpStatus.FORBIDDEN, "Only the person who posted this can delete it.")
            }
            log.info("Admin {} deleted listing {} posted by user {}", requesterId, id, listing.ownerId)
        }
        listings.deleteById(id)
    }

    private fun ValidListing.toListing(ownerId: Long, createdAt: Instant) = ItemListing(
        ownerId = ownerId,
        buildingId = buildingId,
        listingType = listingType,
        category = category,
        itemName = title,
        description = description,
        floor = floor,
        latitude = latitude,
        longitude = longitude,
        lastSeenAt = lastSeenAt,
        createdAt = createdAt,
    )

    private fun rowOrNotFound(id: Long) = listings.findRowById(id) ?: throw notFound()

    private fun notFound() = ResponseStatusException(HttpStatus.NOT_FOUND, "That listing doesn't exist.")
}
