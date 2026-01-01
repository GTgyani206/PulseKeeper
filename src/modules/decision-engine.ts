/**
 * PulseKeeper - Decision Engine
 *
 * Evaluates whether a service should be pinged based on multiple factors:
 * - Time window (active hours)
 * - User activity (recent traffic)
 * - Quota limits (daily/monthly)
 * - Kill switch status
 *
 * Provides transparent reasoning for all decisions.
 */

import type {
    PulseKeeperConfig,
    ServiceConfig,
    PingDecision,
    PingDecisionReason,
} from '../types/index.js';
import { createLogger } from '../utils/logger.js';
import { isWithinActiveWindow, minutesSince } from '../utils/time.js';
import { MetricsStore } from './metrics-store.js';
import { QuotaGuard } from './quota-guard.js';

const logger = createLogger('decision-engine');

/**
 * DecisionEngine evaluates ping decisions for services.
 */
export class DecisionEngine {
    private readonly config: PulseKeeperConfig;
    private readonly metricsStore: MetricsStore;
    private readonly quotaGuard: QuotaGuard;

    constructor(
        config: PulseKeeperConfig,
        metricsStore: MetricsStore,
        quotaGuard: QuotaGuard
    ) {
        this.config = config;
        this.metricsStore = metricsStore;
        this.quotaGuard = quotaGuard;
    }

    /**
     * Evaluate whether to ping a specific service.
     *
     * Checks are performed in order of priority:
     * 1. Kill switch (highest priority)
     * 2. Dry run mode
     * 3. Service enabled status
     * 4. Monthly quota
     * 5. Daily limit
     * 6. Active time window
     * 7. User activity (if tracking enabled)
     */
    evaluate(service: ServiceConfig): PingDecision {
        // 1. Check kill switch
        if (this.config.global.killSwitch) {
            return this.createDecision(false, 'KILL_SWITCH_ENABLED', 'Global kill switch is enabled');
        }

        // 2. Check dry run mode (we'll still evaluate, but flag it)
        const isDryRun = this.config.global.dryRun;

        // 3. Check if service is enabled
        if (!service.enabled) {
            return this.createDecision(
                false,
                'SERVICE_DISABLED',
                `Service "${service.name}" is disabled`
            );
        }

        // 4. Check monthly quota
        const quotaCheck = this.quotaGuard.canPing();
        if (!quotaCheck.allowed) {
            return this.createDecision(false, 'MONTHLY_QUOTA_EXCEEDED', quotaCheck.reason);
        }

        // 5. Check daily limit
        const dailyCheck = this.quotaGuard.canServicePing(service.name, service.maxDailyPings);
        if (!dailyCheck.allowed) {
            return this.createDecision(false, 'DAILY_LIMIT_REACHED', dailyCheck.reason);
        }

        // 6. Check active time window
        if (!isWithinActiveWindow(service.activeWindow)) {
            return this.createDecision(
                false,
                'OUTSIDE_ACTIVE_WINDOW',
                `Outside active window (${service.activeWindow.start} - ${service.activeWindow.end} ${service.activeWindow.timezone})`
            );
        }

        // 7. Check user activity (if we have data)
        const metrics = this.metricsStore.getServiceMetrics(service.name);
        if (metrics.lastUserActivityAt) {
            const minutesInactive = minutesSince(metrics.lastUserActivityAt);
            if (minutesInactive !== null && minutesInactive > service.inactivityThresholdMinutes) {
                return this.createDecision(
                    false,
                    'NO_RECENT_ACTIVITY',
                    `No user activity for ${minutesInactive} minutes (threshold: ${service.inactivityThresholdMinutes})`
                );
            }
        }

        // All checks passed - should ping
        if (isDryRun) {
            return this.createDecision(
                true,
                'DRY_RUN_MODE',
                'Would ping (dry run mode - no actual request)'
            );
        }

        // Determine the primary reason for allowing the ping
        const hasRecentActivity = metrics.lastUserActivityAt !== null;
        const reason: PingDecisionReason = hasRecentActivity
            ? 'RECENT_USER_ACTIVITY'
            : 'WITHIN_ACTIVE_WINDOW';

        const details = hasRecentActivity
            ? `Recent user activity (${minutesSince(metrics.lastUserActivityAt)} min ago)`
            : `Within active window (${service.activeWindow.start} - ${service.activeWindow.end})`;

        return this.createDecision(true, reason, details);
    }

    /**
     * Evaluate all configured services.
     */
    evaluateAll(): Map<string, PingDecision> {
        const decisions = new Map<string, PingDecision>();

        for (const service of this.config.services) {
            const decision = this.evaluate(service);
            decisions.set(service.name, decision);

            // Log each decision for transparency
            const logLevel = decision.shouldPing ? 'info' : 'debug';
            logger[logLevel](
                {
                    service: service.name,
                    shouldPing: decision.shouldPing,
                    reason: decision.reason,
                    details: decision.details,
                },
                `Decision: ${decision.shouldPing ? 'PING' : 'SKIP'}`
            );
        }

        return decisions;
    }

    /**
     * Create a structured decision object.
     */
    private createDecision(
        shouldPing: boolean,
        reason: PingDecisionReason,
        details: string
    ): PingDecision {
        return {
            shouldPing,
            reason,
            details,
            decidedAt: new Date(),
        };
    }

    /**
     * Format a decision for human-readable output.
     */
    static formatDecision(serviceName: string, decision: PingDecision): string {
        const icon = decision.shouldPing ? '✅' : '⏭️';
        const action = decision.shouldPing ? 'PING' : 'SKIP';
        return `${icon} ${serviceName}: ${action} - ${decision.details}`;
    }
}
