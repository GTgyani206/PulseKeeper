/**
 * PulseKeeper - HTTP Client
 *
 * Minimal HTTP client for keep-alive pings.
 * Uses HEAD requests by default to minimize payload.
 */

import type { PingResult } from '../types/index.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('http-client');

/**
 * Default timeout for ping requests (5 seconds).
 */
const DEFAULT_TIMEOUT_MS = 5000;

/**
 * Ping a service URL with a HEAD request.
 *
 * @param serviceName - Name of the service (for logging)
 * @param url - URL to ping
 * @param timeoutMs - Request timeout in milliseconds
 * @returns Ping result with timing and status
 */
export async function pingService(
    serviceName: string,
    url: string,
    timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<PingResult> {
    const startTime = Date.now();
    const timestamp = new Date();

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

        logger.debug({ service: serviceName, url }, 'Sending ping');

        const response = await fetch(url, {
            method: 'HEAD',
            signal: controller.signal,
            headers: {
                'User-Agent': 'PulseKeeper/1.0 (ethical-keep-alive)',
                Accept: '*/*',
            },
        });

        clearTimeout(timeoutId);

        const durationMs = Date.now() - startTime;
        const success = response.status >= 200 && response.status < 300;

        logger.info(
            {
                service: serviceName,
                status: response.status,
                duration: `${durationMs}ms`,
                success,
            },
            'Ping completed'
        );

        return {
            serviceName,
            url,
            success,
            statusCode: response.status,
            durationMs,
            error: success ? null : `HTTP ${response.status}`,
            timestamp,
        };
    } catch (error) {
        const durationMs = Date.now() - startTime;
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';

        // Handle abort/timeout specifically
        const isTimeout = error instanceof Error && error.name === 'AbortError';
        const displayError = isTimeout ? 'Request timeout' : errorMessage;

        logger.warn(
            {
                service: serviceName,
                url,
                error: displayError,
                duration: `${durationMs}ms`,
            },
            'Ping failed'
        );

        return {
            serviceName,
            url,
            success: false,
            statusCode: null,
            durationMs,
            error: displayError,
            timestamp,
        };
    }
}

/**
 * Dry-run ping simulation.
 * Returns a simulated successful result without making a request.
 */
export function simulatePing(serviceName: string, url: string): PingResult {
    logger.info({ service: serviceName, url }, '[DRY RUN] Simulated ping');

    return {
        serviceName,
        url,
        success: true,
        statusCode: 200,
        durationMs: 0,
        error: null,
        timestamp: new Date(),
    };
}
