/**
 * PulseKeeper Worker - Main Run Logic
 *
 * Orchestrates the scheduled keep-alive process:
 * 1. Load config from KV/env
 * 2. Check global kill switch
 * 3. For each enabled service: evaluate decision → ping if allowed
 * 4. Persist updated metrics
 *
 * NODE.JS DIFFERENCE:
 * - Single run per cron trigger (not long-running daemon)
 * - Uses ctx.waitUntil() for cleanup after response
 * - All state comes from KV (not class instances)
 */

import type { Env, ServiceConfig, PingResult } from './types.js';
import { loadConfig, isDryRun, getLogLevel } from './config.js';
import { KVMetricsStore } from './kv-store.js';
import { evaluateDecision, logDecision } from './decision-engine.js';
import { pingService, simulatePing } from './http-client.js';

/**
 * Result of a PulseKeeper run.
 */
export interface RunResult {
    servicesChecked: number;
    pingsSent: number;
    pingsSkipped: number;
    errors: number;
    dryRun: boolean;
    durationMs: number;
}

/**
 * Run the PulseKeeper keep-alive cycle.
 *
 * This is the main entry point called by the scheduled handler.
 * It evaluates all services and performs allowed pings.
 *
 * @param env - Worker environment bindings
 * @returns Summary of the run
 */
export async function runPulseKeeper(env: Env): Promise<RunResult> {
    const startTime = Date.now();
    const dryRun = isDryRun(env);
    const logLevel = getLogLevel(env);

    // Initialize result counters
    let pingsSent = 0;
    let pingsSkipped = 0;
    let errors = 0;

    // Log run start
    console.log(JSON.stringify({
        level: 'info',
        action: 'run_started',
        dryRun,
        logLevel,
        timestamp: new Date().toISOString(),
    }));

    try {
        // Load configuration
        const config = await loadConfig(env);
        const store = new KVMetricsStore(env.PK_METRICS);

        // Check global kill switch (from KV or config)
        const globalMetrics = await store.getGlobalMetrics(config.global);
        const killSwitchEnabled = globalMetrics.killSwitch || config.global.killSwitch;

        if (killSwitchEnabled) {
            console.log(JSON.stringify({
                level: 'warn',
                action: 'run_aborted',
                reason: 'Kill switch is enabled',
                timestamp: new Date().toISOString(),
            }));

            return {
                servicesChecked: 0,
                pingsSent: 0,
                pingsSkipped: config.services.length,
                errors: 0,
                dryRun,
                durationMs: Date.now() - startTime,
            };
        }

        // Process each service
        for (const service of config.services) {
            try {
                const result = await processService(service, store, config.global, dryRun, logLevel);

                if (result.pinged) {
                    pingsSent++;
                } else {
                    pingsSkipped++;
                }
            } catch (error) {
                errors++;
                console.log(JSON.stringify({
                    level: 'error',
                    service: service.name,
                    action: 'service_processing_error',
                    error: error instanceof Error ? error.message : 'Unknown error',
                    timestamp: new Date().toISOString(),
                }));
            }
        }

        // Flush any pending KV writes
        await store.flushWrites();

        const durationMs = Date.now() - startTime;

        // Log run completion
        console.log(JSON.stringify({
            level: 'info',
            action: 'run_completed',
            servicesChecked: config.services.length,
            pingsSent,
            pingsSkipped,
            errors,
            dryRun,
            duration: `${durationMs}ms`,
            timestamp: new Date().toISOString(),
        }));

        return {
            servicesChecked: config.services.length,
            pingsSent,
            pingsSkipped,
            errors,
            dryRun,
            durationMs,
        };

    } catch (error) {
        const durationMs = Date.now() - startTime;

        console.log(JSON.stringify({
            level: 'error',
            action: 'run_failed',
            error: error instanceof Error ? error.message : 'Unknown error',
            duration: `${durationMs}ms`,
            timestamp: new Date().toISOString(),
        }));

        return {
            servicesChecked: 0,
            pingsSent: 0,
            pingsSkipped: 0,
            errors: 1,
            dryRun,
            durationMs,
        };
    }
}

/**
 * Process a single service: evaluate decision and ping if allowed.
 */
async function processService(
    service: ServiceConfig,
    store: KVMetricsStore,
    globalConfig: import('./types.js').GlobalConfig,
    dryRun: boolean,
    logLevel: 'debug' | 'info' | 'warn' | 'error'
): Promise<{ pinged: boolean; result?: PingResult }> {

    // Get current metrics for this service
    const metrics = await store.getServiceMetrics(service.name);

    // Get kill switch state (already checked globally, but check again for safety)
    const globalMetrics = await store.getGlobalMetrics(globalConfig);
    const killSwitchEnabled = globalMetrics.killSwitch;

    // Evaluate decision
    const decision = evaluateDecision(service, metrics, globalConfig, killSwitchEnabled);

    // Log decision
    logDecision(service.name, decision, logLevel);

    // If not allowed, skip ping
    if (!decision.allowed) {
        return { pinged: false };
    }

    // Handle dry run mode
    if (dryRun) {
        const result = simulatePing(service.name, service.url);
        return { pinged: false, result };
    }

    // Perform the ping
    const result = await pingService(service.name, service.url);

    // Record metrics only on success
    if (result.success) {
        const estimatedMinutes = service.estimatedMinutesPerPing || globalConfig.estimatedMinutesPerPing;
        await store.recordPing(service.name, result.durationMs, estimatedMinutes);
    }

    return { pinged: true, result };
}
