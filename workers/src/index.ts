/**
 * PulseKeeper Worker - Entry Point
 *
 * Cloudflare Workers scheduled handler for ethical keep-alive pings.
 * Exports the Worker with scheduled() handler to be triggered by Cron.
 *
 * CLOUDFLARE WORKERS PATTERN:
 * - Export default object with `scheduled` handler
 * - Use `ctx.waitUntil()` for async cleanup
 * - All bindings come through `env` parameter
 *
 * DEVELOPMENT:
 *   wrangler dev --test-scheduled
 *   curl "http://localhost:8787/__scheduled?cron=*%2F12+*+*+*+*"
 *
 * DEPLOYMENT:
 *   wrangler deploy
 *   wrangler tail (View live logs)
 *
 * See: https://developers.cloudflare.com/workers/configuration/cron-triggers/
 */

import type { Env } from './types.js';
import { runPulseKeeper } from './pulsekeeper.js';

/**
 * Worker export with scheduled handler.
 *
 * The `scheduled` function is called by Cloudflare when a cron trigger fires.
 * It receives:
 * - event: ScheduledEvent with cron and scheduledTime
 * - env: Environment bindings (KV, secrets, vars)
 * - ctx: Execution context with waitUntil()
 */
export default {
    /**
     * Scheduled (Cron) Handler
     *
     * Triggered by cron expressions defined in wrangler.toml.
     * Default: every 12 minutes.
     *
     * Using 12-minute intervals (not exactly 10 or 15) helps reduce
     * synchronized request spikes across many users of this tool.
     */
    async scheduled(
        event: ScheduledEvent,
        env: Env,
        _ctx: ExecutionContext
    ): Promise<void> {
        // Log the trigger
        console.log(JSON.stringify({
            level: 'debug',
            action: 'cron_triggered',
            cron: event.cron,
            scheduledTime: new Date(event.scheduledTime).toISOString(),
            timestamp: new Date().toISOString(),
        }));

        // Run PulseKeeper and wait for completion
        // We don't use waitUntil here because we want errors to propagate
        try {
            const result = await runPulseKeeper(env);

            // Log summary
            console.log(JSON.stringify({
                level: 'info',
                action: 'scheduled_complete',
                cron: event.cron,
                ...result,
                timestamp: new Date().toISOString(),
            }));

        } catch (error) {
            console.log(JSON.stringify({
                level: 'error',
                action: 'scheduled_error',
                cron: event.cron,
                error: error instanceof Error ? error.message : 'Unknown error',
                timestamp: new Date().toISOString(),
            }));
            // Don't re-throw - let the worker complete
        }
    },

    /**
     * Optional: HTTP fetch handler for manual triggers and health checks.
     *
     * This allows triggering PulseKeeper via HTTP for testing:
     *   curl https://your-worker.workers.dev/trigger
     *
     * Also provides a health check endpoint:
     *   curl https://your-worker.workers.dev/health
     */
    async fetch(
        request: Request,
        env: Env,
        ctx: ExecutionContext
    ): Promise<Response> {
        const url = new URL(request.url);

        // Health check endpoint
        if (url.pathname === '/health') {
            return new Response(JSON.stringify({
                status: 'ok',
                service: 'pulsekeeper-worker',
                timestamp: new Date().toISOString(),
            }), {
                headers: { 'Content-Type': 'application/json' },
            });
        }

        // Manual trigger endpoint (protected in production)
        if (url.pathname === '/trigger') {
            // In production, add authentication here
            // e.g., check Authorization header against a secret

            ctx.waitUntil((async () => {
                try {
                    await runPulseKeeper(env);
                } catch (error) {
                    console.log(JSON.stringify({
                        level: 'error',
                        action: 'manual_trigger_error',
                        error: error instanceof Error ? error.message : 'Unknown error',
                        timestamp: new Date().toISOString(),
                    }));
                }
            })());

            return new Response(JSON.stringify({
                status: 'triggered',
                message: 'PulseKeeper run initiated',
                timestamp: new Date().toISOString(),
            }), {
                headers: { 'Content-Type': 'application/json' },
            });
        }

        // Status endpoint (returns config overview)
        if (url.pathname === '/status') {
            try {
                const { loadConfig, isDryRun } = await import('./config.js');
                const config = await loadConfig(env);

                return new Response(JSON.stringify({
                    status: 'ok',
                    dryRun: isDryRun(env),
                    servicesCount: config.services.length,
                    enabledServices: config.services.filter(s => s.enabled).length,
                    monthlyBudgetHours: config.global.monthlyBudgetHours,
                    killSwitch: config.global.killSwitch,
                    timestamp: new Date().toISOString(),
                }), {
                    headers: { 'Content-Type': 'application/json' },
                });
            } catch (error) {
                return new Response(JSON.stringify({
                    status: 'error',
                    error: error instanceof Error ? error.message : 'Unknown error',
                    timestamp: new Date().toISOString(),
                }), {
                    status: 500,
                    headers: { 'Content-Type': 'application/json' },
                });
            }
        }

        // Default: 404
        return new Response(JSON.stringify({
            error: 'Not Found',
            endpoints: ['/health', '/status', '/trigger'],
            timestamp: new Date().toISOString(),
        }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
        });
    },
};
