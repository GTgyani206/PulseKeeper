/**
 * PulseKeeper - Metrics Store
 *
 * Persistent storage for tracking ping metrics and service state.
 * Uses JSON file storage for simplicity and zero dependencies.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import type { MetricsState, ServiceMetrics, GlobalMetrics } from '../types/index.js';
import { createLogger } from '../utils/logger.js';
import { getMonthStartDate, getCurrentTimeInTimezone } from '../utils/time.js';

const logger = createLogger('metrics-store');

/**
 * Initial state for a new service.
 */
function createInitialServiceMetrics(serviceName: string): ServiceMetrics {
    return {
        serviceName,
        lastPingAt: null,
        lastPingDurationMs: null,
        lastPingStatus: null,
        pingCountToday: 0,
        pingCountDate: getCurrentTimeInTimezone('UTC').dateString,
        lastUserActivityAt: null,
    };
}

/**
 * Initial global metrics state.
 */
function createInitialGlobalMetrics(): GlobalMetrics {
    return {
        monthlyPingCount: 0,
        monthStartDate: getMonthStartDate('UTC'),
        estimatedHoursUsed: 0,
        lastUpdatedAt: new Date(),
    };
}

/**
 * MetricsStore class for managing persistent state.
 */
export class MetricsStore {
    private state: MetricsState;
    private readonly filePath: string;
    private isDirty = false;
    private saveTimeout: NodeJS.Timeout | null = null;

    constructor(dataDir: string) {
        this.filePath = join(dataDir, 'metrics.json');
        this.state = this.load();
    }

    /**
     * Load metrics from file or create initial state.
     */
    private load(): MetricsState {
        if (!existsSync(this.filePath)) {
            logger.info('No existing metrics file, starting fresh');
            return {
                global: createInitialGlobalMetrics(),
                services: {},
            };
        }

        try {
            const content = readFileSync(this.filePath, 'utf-8');
            const data = JSON.parse(content);

            // Restore Date objects from ISO strings
            const state: MetricsState = {
                global: {
                    ...data.global,
                    lastUpdatedAt: new Date(data.global.lastUpdatedAt),
                },
                services: {},
            };

            for (const [name, metrics] of Object.entries(data.services)) {
                const m = metrics as Record<string, unknown>;
                state.services[name] = {
                    serviceName: m.serviceName as string,
                    lastPingAt: m.lastPingAt ? new Date(m.lastPingAt as string) : null,
                    lastPingDurationMs: m.lastPingDurationMs as number | null,
                    lastPingStatus: m.lastPingStatus as number | null,
                    pingCountToday: m.pingCountToday as number,
                    pingCountDate: m.pingCountDate as string,
                    lastUserActivityAt: m.lastUserActivityAt
                        ? new Date(m.lastUserActivityAt as string)
                        : null,
                };
            }

            logger.debug({ path: this.filePath }, 'Loaded metrics from file');
            return this.migrateState(state);
        } catch (error) {
            logger.error({ error, path: this.filePath }, 'Failed to load metrics, starting fresh');
            return {
                global: createInitialGlobalMetrics(),
                services: {},
            };
        }
    }

    /**
     * Migrate state to handle new months and days.
     */
    private migrateState(state: MetricsState): MetricsState {
        const currentMonthStart = getMonthStartDate('UTC');
        const currentDate = getCurrentTimeInTimezone('UTC').dateString;

        // Reset monthly count if new month
        if (state.global.monthStartDate !== currentMonthStart) {
            logger.info(
                { oldMonth: state.global.monthStartDate, newMonth: currentMonthStart },
                'New month detected, resetting monthly metrics'
            );
            state.global.monthlyPingCount = 0;
            state.global.monthStartDate = currentMonthStart;
            state.global.estimatedHoursUsed = 0;
        }

        // Reset daily counts if new day
        for (const metrics of Object.values(state.services)) {
            if (metrics.pingCountDate !== currentDate) {
                logger.debug({ service: metrics.serviceName }, 'New day, resetting daily ping count');
                metrics.pingCountToday = 0;
                metrics.pingCountDate = currentDate;
            }
        }

        return state;
    }

    /**
     * Save metrics to file (with debounce for performance).
     */
    private scheduleSave(): void {
        this.isDirty = true;

        if (this.saveTimeout) {
            return; // Already scheduled
        }

        this.saveTimeout = setTimeout(() => {
            this.saveImmediate();
            this.saveTimeout = null;
        }, 1000); // Debounce 1 second
    }

    /**
     * Save immediately without debounce.
     */
    saveImmediate(): void {
        if (!this.isDirty) return;

        try {
            const dir = dirname(this.filePath);
            if (!existsSync(dir)) {
                mkdirSync(dir, { recursive: true });
            }

            this.state.global.lastUpdatedAt = new Date();
            const content = JSON.stringify(this.state, null, 2);
            writeFileSync(this.filePath, content, 'utf-8');

            this.isDirty = false;
            logger.debug({ path: this.filePath }, 'Saved metrics to file');
        } catch (error) {
            logger.error({ error, path: this.filePath }, 'Failed to save metrics');
        }
    }

    /**
     * Get metrics for a specific service.
     */
    getServiceMetrics(serviceName: string): ServiceMetrics {
        if (!this.state.services[serviceName]) {
            this.state.services[serviceName] = createInitialServiceMetrics(serviceName);
        }
        return this.state.services[serviceName];
    }

    /**
     * Get global metrics.
     */
    getGlobalMetrics(): GlobalMetrics {
        return this.state.global;
    }

    /**
     * Record a successful ping.
     */
    recordPing(serviceName: string, durationMs: number, statusCode: number): void {
        const metrics = this.getServiceMetrics(serviceName);
        const currentDate = getCurrentTimeInTimezone('UTC').dateString;

        // Reset daily count if new day
        if (metrics.pingCountDate !== currentDate) {
            metrics.pingCountToday = 0;
            metrics.pingCountDate = currentDate;
        }

        metrics.lastPingAt = new Date();
        metrics.lastPingDurationMs = durationMs;
        metrics.lastPingStatus = statusCode;
        metrics.pingCountToday += 1;

        // Update global metrics
        this.state.global.monthlyPingCount += 1;
        // Estimate ~15 seconds of "warm" time per ping (conservative)
        this.state.global.estimatedHoursUsed += 15 / 3600;

        logger.debug(
            {
                service: serviceName,
                duration: durationMs,
                status: statusCode,
                dailyCount: metrics.pingCountToday,
                monthlyCount: this.state.global.monthlyPingCount,
            },
            'Recorded ping'
        );

        this.scheduleSave();
    }

    /**
     * Record user activity for a service.
     * Called when external webhook/API reports activity.
     */
    recordUserActivity(serviceName: string): void {
        const metrics = this.getServiceMetrics(serviceName);
        metrics.lastUserActivityAt = new Date();

        logger.debug({ service: serviceName }, 'Recorded user activity');
        this.scheduleSave();
    }

    /**
     * Get all service metrics.
     */
    getAllServiceMetrics(): Record<string, ServiceMetrics> {
        return this.state.services;
    }

    /**
     * Clean up resources.
     */
    close(): void {
        if (this.saveTimeout) {
            clearTimeout(this.saveTimeout);
        }
        this.saveImmediate();
    }
}
