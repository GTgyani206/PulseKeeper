/**
 * PulseKeeper - Adaptive Scheduler
 *
 * Manages ping scheduling with randomized intervals.
 * Coordinates with decision engine before each ping attempt.
 */

import type { PulseKeeperConfig, ServiceConfig, ScheduledTask } from '../types/index.js';
import { createLogger } from '../utils/logger.js';
import { getRandomInterval } from '../utils/time.js';
import { DecisionEngine } from './decision-engine.js';
import { MetricsStore } from './metrics-store.js';
import { pingService, simulatePing } from './http-client.js';

const logger = createLogger('scheduler');

/**
 * Scheduler manages the timing of keep-alive pings.
 */
export class Scheduler {
    private readonly config: PulseKeeperConfig;
    private readonly decisionEngine: DecisionEngine;
    private readonly metricsStore: MetricsStore;
    private readonly scheduledTasks = new Map<string, ScheduledTask>();
    private isRunning = false;

    constructor(
        config: PulseKeeperConfig,
        decisionEngine: DecisionEngine,
        metricsStore: MetricsStore
    ) {
        this.config = config;
        this.decisionEngine = decisionEngine;
        this.metricsStore = metricsStore;
    }

    /**
     * Start the scheduler for all enabled services.
     */
    start(): void {
        if (this.isRunning) {
            logger.warn('Scheduler is already running');
            return;
        }

        this.isRunning = true;
        logger.info('Starting scheduler');

        for (const service of this.config.services) {
            if (service.enabled) {
                this.scheduleNext(service);
            } else {
                logger.debug({ service: service.name }, 'Service disabled, not scheduling');
            }
        }
    }

    /**
     * Stop the scheduler and cancel all pending tasks.
     */
    stop(): void {
        if (!this.isRunning) {
            return;
        }

        this.isRunning = false;
        logger.info('Stopping scheduler');

        for (const [serviceName, task] of this.scheduledTasks) {
            if (task.timerId) {
                clearTimeout(task.timerId);
                logger.debug({ service: serviceName }, 'Cancelled scheduled task');
            }
        }

        this.scheduledTasks.clear();
    }

    /**
     * Schedule the next ping for a service.
     */
    private scheduleNext(service: ServiceConfig): void {
        if (!this.isRunning) return;

        const { min, max } = this.config.global.defaultWarmIntervalMinutes;
        const intervalMinutes = getRandomInterval(min, max);
        const intervalMs = intervalMinutes * 60 * 1000;

        const scheduledAt = new Date(Date.now() + intervalMs);

        logger.debug(
            {
                service: service.name,
                intervalMinutes,
                scheduledAt: scheduledAt.toISOString(),
            },
            'Scheduling next ping'
        );

        const timerId = setTimeout(() => {
            this.executePing(service);
        }, intervalMs);

        this.scheduledTasks.set(service.name, {
            serviceName: service.name,
            scheduledAt,
            timerId,
        });
    }

    /**
     * Execute a ping for a service (after decision evaluation).
     */
    private async executePing(service: ServiceConfig): Promise<void> {
        if (!this.isRunning) return;

        // Evaluate decision right before pinging
        const decision = this.decisionEngine.evaluate(service);

        if (!decision.shouldPing) {
            logger.debug(
                {
                    service: service.name,
                    reason: decision.reason,
                    details: decision.details,
                },
                'Skipping ping based on decision'
            );
            // Even if skipped, schedule the next check
            this.scheduleNext(service);
            return;
        }

        // Execute ping (or simulate in dry-run mode)
        let result;
        if (this.config.global.dryRun) {
            result = simulatePing(service.name, service.url);
        } else {
            result = await pingService(service.name, service.url);
        }

        // Record metrics if actual ping was made
        if (!this.config.global.dryRun && result.success && result.statusCode) {
            this.metricsStore.recordPing(service.name, result.durationMs, result.statusCode);
        }

        // Schedule next ping
        this.scheduleNext(service);
    }

    /**
     * Trigger an immediate ping for a service (for testing/manual triggers).
     */
    async triggerImmediate(serviceName: string): Promise<void> {
        const service = this.config.services.find((s) => s.name === serviceName);
        if (!service) {
            throw new Error(`Service not found: ${serviceName}`);
        }

        await this.executePing(service);
    }

    /**
     * Get the next scheduled ping time for a service.
     */
    getNextScheduledTime(serviceName: string): Date | null {
        const task = this.scheduledTasks.get(serviceName);
        return task?.scheduledAt || null;
    }

    /**
     * Get status of all scheduled tasks.
     */
    getStatus(): Array<{ serviceName: string; nextPingAt: Date | null; enabled: boolean }> {
        return this.config.services.map((service) => ({
            serviceName: service.name,
            nextPingAt: this.getNextScheduledTime(service.name),
            enabled: service.enabled,
        }));
    }

    /**
     * Format scheduler status for display.
     */
    formatStatus(): string {
        const lines = ['⏰ Scheduler Status', `   Running: ${this.isRunning ? 'Yes' : 'No'}`];

        for (const service of this.config.services) {
            const nextPing = this.getNextScheduledTime(service.name);
            const status = !service.enabled
                ? 'Disabled'
                : nextPing
                    ? `Next: ${nextPing.toLocaleTimeString()}`
                    : 'Not scheduled';
            lines.push(`   ${service.name}: ${status}`);
        }

        return lines.join('\n');
    }
}
