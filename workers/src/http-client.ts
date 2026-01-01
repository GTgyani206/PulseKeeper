/**
 * PulseKeeper Worker - HTTP Client
 *
 * Minimal HTTP client for keep-alive pings using native fetch.
 * Implements 5-second timeout via AbortController.
 *
 * NODE.JS DIFFERENCE:
 * - Uses native Workers fetch (not node-fetch)
 * - AbortController is natively available
 * - No node:http or node:https imports
 *
 * REQUIREMENTS:
 * - HEAD requests only (minimal payload)
 * - No retries (fail fast, log, move on)
 * - 5-second timeout enforced
 */

import type { PingResult } from './types.js';

/**
 * Default timeout for ping requests (5 seconds as required).
 */
const DEFAULT_TIMEOUT_MS = 5000;

/**
 * User-Agent header identifying PulseKeeper as ethical keep-alive tool.
 */
const USER_AGENT = 'PulseKeeper/1.0 (ethical-keep-alive; cloudflare-worker)';

/**
 * Ping a service URL with a HEAD request.
 *
 * Uses AbortController to enforce 5-second timeout.
 * No retries - if it fails, we log and move on.
 *
 * @param serviceName - Name of the service (for logging)
 * @param url - URL to ping
 * @returns Ping result with timing and status
 */
export async function pingService(
    serviceName: string,
    url: string
): Promise<PingResult> {
    const startTime = Date.now();
    const timestamp = new Date().toISOString();

    // Create AbortController for timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

    try {
        const response = await fetch(url, {
            method: 'HEAD',
            signal: controller.signal,
            headers: {
                'User-Agent': USER_AGENT,
                Accept: '*/*',
            },
        });

        clearTimeout(timeoutId);

        const durationMs = Date.now() - startTime;
        const success = response.status >= 200 && response.status < 300;

        // Structured log for Workers dashboard
        console.log(JSON.stringify({
            level: success ? 'info' : 'warn',
            service: serviceName,
            action: 'ping_completed',
            status: response.status,
            duration: `${durationMs}ms`,
            success,
            timestamp,
        }));

        return {
            serviceName,
            url: sanitizeUrl(url),
            success,
            statusCode: response.status,
            durationMs,
            error: success ? null : `HTTP ${response.status}`,
            timestamp,
        };

    } catch (error) {
        clearTimeout(timeoutId);

        const durationMs = Date.now() - startTime;
        const isTimeout = error instanceof Error && error.name === 'AbortError';
        const errorMessage = isTimeout
            ? 'Request timeout (5s)'
            : error instanceof Error
                ? error.message
                : 'Unknown error';

        // Log failure explicitly
        console.log(JSON.stringify({
            level: 'warn',
            service: serviceName,
            action: 'ping_failed',
            error: errorMessage,
            duration: `${durationMs}ms`,
            timestamp,
        }));

        return {
            serviceName,
            url: sanitizeUrl(url),
            success: false,
            statusCode: null,
            durationMs,
            error: errorMessage,
            timestamp,
        };
    }
}

/**
 * Simulate a ping in dry-run mode.
 * Logs the simulation and returns a mock successful result.
 */
export function simulatePing(serviceName: string, url: string): PingResult {
    const timestamp = new Date().toISOString();

    console.log(JSON.stringify({
        level: 'info',
        service: serviceName,
        action: 'ping_simulated',
        reason: 'DRY_RUN mode enabled',
        url: sanitizeUrl(url),
        timestamp,
    }));

    return {
        serviceName,
        url: sanitizeUrl(url),
        success: true,
        statusCode: 200,
        durationMs: 0,
        error: null,
        timestamp,
    };
}

/**
 * Sanitize URL for logging (remove potential secrets in query params).
 * Keeps protocol, host, and path but redacts query params.
 */
function sanitizeUrl(url: string): string {
    try {
        const parsed = new URL(url);
        // Keep protocol, host, path - omit query params for safety
        if (parsed.search) {
            return `${parsed.protocol}//${parsed.host}${parsed.pathname}?[REDACTED]`;
        }
        return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
    } catch {
        return '[INVALID_URL]';
    }
}
