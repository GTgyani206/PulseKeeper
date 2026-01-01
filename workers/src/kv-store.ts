/**
 * PulseKeeper Worker - KV Store
 *
 * Manages metrics persistence in Cloudflare Workers KV.
 * Implements write optimization strategies and documents
 * Durable Objects migration path.
 *
 * NODE.JS DIFFERENCE:
 * - Uses KV instead of JSON file storage
 * - Eventually consistent (not ACID)
 * - Per-key operations instead of single file
 *
 * KV CAVEATS:
 * - Eventually consistent: reads may return stale data briefly
 * - Write limit: ~1 write/second per key (don't hot-write)
 * - Best practice: write only when state changes
 *
 * DURABLE OBJECTS MIGRATION:
 * For serialized/strongly-consistent updates, replace this
 * module with a Durable Objects adapter. See comments for hooks.
 */

import type { ServiceMetrics, GlobalMetrics, GlobalConfig } from './types.js';
import { KV_KEYS } from './config.js';
import { getCurrentDateString, getCurrentMonthString, getMonthStartDate } from './time.js';

// ============================================================================
// Default Metrics Factories
// ============================================================================

/**
 * Create initial metrics for a new service.
 */
export function createInitialServiceMetrics(_serviceName: string): ServiceMetrics {
    const now = new Date().toISOString();
    return {
        lastPingTs: null,
        lastUserActivityTs: null,
        dailyPingCount: 0,
        dailyPingDate: getCurrentDateString('UTC'),
        monthlyEstimatedMinutes: 0,
        monthStartDate: getMonthStartDate('UTC'),
        lastUpdated: now,
    };
}

/**
 * Create initial global metrics.
 */
export function createInitialGlobalMetrics(config: GlobalConfig): GlobalMetrics {
    return {
        currentMonth: getCurrentMonthString('UTC'),
        monthlyBudgetHours: config.monthlyBudgetHours,
        killSwitch: config.killSwitch,
        warningsEmitted: [],
        lastUpdated: new Date().toISOString(),
    };
}

// ============================================================================
// KV Store Class
// ============================================================================

/**
 * KV-backed metrics store.
 *
 * DURABLE OBJECTS HOOK:
 * To migrate to Durable Objects, replace read/write methods with
 * DO stub calls. The DO would hold state in-memory and persist
 * to storage with stronger consistency guarantees.
 */
export class KVMetricsStore {
    private readonly kv: KVNamespace;
    private readonly pendingWrites: Map<string, unknown> = new Map();

    constructor(kv: KVNamespace) {
        this.kv = kv;
    }

    // ==========================================================================
    // Service Metrics
    // ==========================================================================

    /**
     * Get metrics for a specific service.
     * Returns default metrics if not found.
     */
    async getServiceMetrics(serviceName: string): Promise<ServiceMetrics> {
        const key = KV_KEYS.serviceMetrics(serviceName);

        try {
            const data = await this.kv.get(key, 'json') as ServiceMetrics | null;

            if (!data) {
                return createInitialServiceMetrics(serviceName);
            }

            // Migrate if needed (new day or new month)
            return this.migrateServiceMetrics(data, serviceName);

        } catch (error) {
            console.log(JSON.stringify({
                level: 'error',
                action: 'kv_read_error',
                service: serviceName,
                error: error instanceof Error ? error.message : 'Unknown',
                timestamp: new Date().toISOString(),
            }));
            return createInitialServiceMetrics(serviceName);
        }
    }

    /**
     * Migrate service metrics if date/month has changed.
     */
    private migrateServiceMetrics(metrics: ServiceMetrics, serviceName: string): ServiceMetrics {
        const currentDate = getCurrentDateString('UTC');
        const currentMonthStart = getMonthStartDate('UTC');
        let changed = false;

        // Reset daily count if new day
        if (metrics.dailyPingDate !== currentDate) {
            metrics.dailyPingCount = 0;
            metrics.dailyPingDate = currentDate;
            changed = true;
        }

        // Reset monthly count if new month
        if (metrics.monthStartDate !== currentMonthStart) {
            metrics.monthlyEstimatedMinutes = 0;
            metrics.monthStartDate = currentMonthStart;
            changed = true;
        }

        if (changed) {
            // Queue write for batch processing
            this.queueWrite(KV_KEYS.serviceMetrics(serviceName), metrics);
        }

        return metrics;
    }

    /**
     * Save service metrics to KV.
     */
    async saveServiceMetrics(serviceName: string, metrics: ServiceMetrics): Promise<void> {
        metrics.lastUpdated = new Date().toISOString();
        const key = KV_KEYS.serviceMetrics(serviceName);

        try {
            await this.kv.put(key, JSON.stringify(metrics));
        } catch (error) {
            console.log(JSON.stringify({
                level: 'error',
                action: 'kv_write_error',
                service: serviceName,
                error: error instanceof Error ? error.message : 'Unknown',
                timestamp: new Date().toISOString(),
            }));
            // Don't throw - continue with other services
        }
    }

    /**
     * Record a successful ping for a service.
     */
    async recordPing(
        serviceName: string,
        _durationMs: number,
        estimatedMinutesPerPing: number
    ): Promise<void> {
        const metrics = await this.getServiceMetrics(serviceName);

        metrics.lastPingTs = new Date().toISOString();
        metrics.dailyPingCount += 1;
        metrics.monthlyEstimatedMinutes += estimatedMinutesPerPing;

        await this.saveServiceMetrics(serviceName, metrics);
    }

    // ==========================================================================
    // Global Metrics
    // ==========================================================================

    /**
     * Get global metrics.
     */
    async getGlobalMetrics(defaultConfig: GlobalConfig): Promise<GlobalMetrics> {
        try {
            const data = await this.kv.get(KV_KEYS.GLOBAL_METRICS, 'json') as GlobalMetrics | null;

            if (!data) {
                return createInitialGlobalMetrics(defaultConfig);
            }

            // Check for month rollover
            const currentMonth = getCurrentMonthString('UTC');
            if (data.currentMonth !== currentMonth) {
                // New month - reset relevant counters
                data.currentMonth = currentMonth;
                data.warningsEmitted = [];
                await this.saveGlobalMetrics(data);
            }

            return data;

        } catch (error) {
            console.log(JSON.stringify({
                level: 'error',
                action: 'kv_read_global_error',
                error: error instanceof Error ? error.message : 'Unknown',
                timestamp: new Date().toISOString(),
            }));
            return createInitialGlobalMetrics(defaultConfig);
        }
    }

    /**
     * Save global metrics to KV.
     */
    async saveGlobalMetrics(metrics: GlobalMetrics): Promise<void> {
        metrics.lastUpdated = new Date().toISOString();

        try {
            await this.kv.put(KV_KEYS.GLOBAL_METRICS, JSON.stringify(metrics));
        } catch (error) {
            console.log(JSON.stringify({
                level: 'error',
                action: 'kv_write_global_error',
                error: error instanceof Error ? error.message : 'Unknown',
                timestamp: new Date().toISOString(),
            }));
        }
    }

    /**
     * Check and update kill switch from global metrics.
     */
    async isKillSwitchEnabled(defaultConfig: GlobalConfig): Promise<boolean> {
        const metrics = await this.getGlobalMetrics(defaultConfig);
        return metrics.killSwitch;
    }

    // ==========================================================================
    // Write Optimization
    // ==========================================================================

    /**
     * Queue a write for later batch processing.
     * Helps minimize KV writes when state hasn't changed.
     */
    private queueWrite(key: string, value: unknown): void {
        this.pendingWrites.set(key, value);
    }

    /**
     * Flush all pending writes.
     * Call at end of scheduled handler.
     */
    async flushWrites(): Promise<void> {
        const writes = Array.from(this.pendingWrites.entries());
        this.pendingWrites.clear();

        for (const [key, value] of writes) {
            try {
                await this.kv.put(key, JSON.stringify(value));
            } catch (error) {
                console.log(JSON.stringify({
                    level: 'error',
                    action: 'kv_flush_write_error',
                    key,
                    error: error instanceof Error ? error.message : 'Unknown',
                    timestamp: new Date().toISOString(),
                }));
            }
        }
    }
}

// ============================================================================
// DURABLE OBJECTS ADAPTER (OPTIONAL)
// ============================================================================

/**
 * Durable Objects provide strong consistency for serialized updates.
 * Use this when you need:
 * - Atomic read-modify-write operations
 * - Consistent state across concurrent requests
 * - Leader election for coordination
 *
 * To use Durable Objects:
 * 1. Uncomment DO bindings in wrangler.toml
 * 2. Implement PulseKeeperCoordinator class (see below)
 * 3. Replace KVMetricsStore usage with DO stub calls
 *
 * Example DO class structure:
 *
 * export class PulseKeeperCoordinator implements DurableObject {
 *   private state: DurableObjectState;
 *   private metrics: Map<string, ServiceMetrics> = new Map();
 *
 *   constructor(state: DurableObjectState, env: Env) {
 *     this.state = state;
 *   }
 *
 *   async fetch(request: Request): Promise<Response> {
 *     const url = new URL(request.url);
 *     // Route to methods based on pathname
 *     // Use this.state.storage for durable persistence
 *   }
 *
 *   async recordPing(serviceName: string, ...): Promise<void> {
 *     // Atomic update with this.state.storage.put()
 *   }
 * }
 */
