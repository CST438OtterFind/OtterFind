package edu.csumb.otterfind.api.service

import edu.csumb.otterfind.api.repository.User
import edu.csumb.otterfind.api.repository.UserRepository
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.web.server.ResponseStatusException

private const val MAX_DISPLAY_NAME_LENGTH = 60

/** The signed-in user's account, as described in docs/openapi.yaml. */
data class Profile(val id: Long, val email: String?, val displayName: String, val role: String)

/** The body of `PATCH /api/users/me`. */
data class ProfileUpdate(val displayName: String? = null)

/** Reads, renames and deletes accounts (PRD-1). */
@Service
class ProfileService(private val users: UserRepository) {
    /** Returns the account, or fails with a 401 if it has been deleted. */
    fun get(userId: Long): Profile = find(userId).toProfile()

    /** Saves a new display name. Fails with a 400 if it's blank or too long. */
    fun rename(userId: Long, displayName: String?): Profile {
        val name = displayName?.trim().orEmpty()
        if (name.isEmpty() || name.length > MAX_DISPLAY_NAME_LENGTH) {
            throw FieldValidationException(
                listOf(FieldProblem("displayName", "Enter a name of 1 to $MAX_DISPLAY_NAME_LENGTH characters")),
            )
        }
        return users.save(find(userId).copy(displayName = name)).toProfile()
    }

    /** Deletes the account. Its listings, conversations and messages go with it (`ON DELETE CASCADE`). */
    fun delete(userId: Long) {
        find(userId)
        users.deleteById(userId)
    }

    // A token stays valid for up to an hour after its account is deleted.
    private fun find(userId: Long): User =
        users.findById(userId).orElseThrow { ResponseStatusException(HttpStatus.UNAUTHORIZED, "This account no longer exists.") }

    private fun User.toProfile() = Profile(checkNotNull(id), email, displayName, role)
}
