package edu.csumb.otterfind.api.config

import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.LoggerFactory
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
import org.springframework.web.filter.OncePerRequestFilter
import java.util.UUID
import java.util.concurrent.TimeUnit

/**
 * Writes one log line per request and returns its ID in `X-Request-Id`, so a request can be found in the logs.
 * Runs before security, so refused requests are logged too.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
class RequestLogFilter : OncePerRequestFilter() {
    private val log = LoggerFactory.getLogger(RequestLogFilter::class.java)

    override fun doFilterInternal(request: HttpServletRequest, response: HttpServletResponse, filterChain: FilterChain) {
        val requestId = UUID.randomUUID().toString()
        response.setHeader("X-Request-Id", requestId)
        val started = System.nanoTime()
        // Stays 500 if something is thrown past this filter, before the error status is set.
        var status = HttpStatus.INTERNAL_SERVER_ERROR.value()
        try {
            filterChain.doFilter(request, response)
            status = response.status
        } finally {
            // The path only: query strings, headers and bodies can hold things that don't belong in a log.
            val millis = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started)
            log.info("requestId={} method={} path={} status={} ms={}", requestId, request.method, request.requestURI, status, millis)
        }
    }
}
