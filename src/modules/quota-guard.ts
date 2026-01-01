/**
 * PulseKeeper - Quota Guard
 *
 * Enforces monthly budget limits and provides usage projections.
 * Acts as the final safeguard against exceeding platform limits.
 */

import type { PulseKeeperConfig, QuotaStatus } from '../types/index.js';
import { createLogger } from '../utils/logger.js';
import { getDaysRemainingInMonth } from '../utils/time.js';
import { MetricsStore } from './metrics-store.js';

const logger = createLogger('quota-guard');

/**
 * QuotaGuard class for budget enforcement.
 */
export class QuotaGuard {
    private readonly config: PulseKeeperConfig['global'];
    private readonly metricsStore: MetricsStore;
    private readonly emittedWarnings = new Set<number>();

    constructor(config: PulseKeeperConfig['global'], metricsStore: MetricsStore) {
        this.config = config;
        this.metricsStore = metricsStore;
    }

    /**
     * Get current quota status.
     */
    getStatus(): QuotaStatus {
        const metrics = this.metricsStore.getGlobalMetrics();
        const hoursUsed = metrics.estimatedHoursUsed;
        const budgetHours = this.config.monthlyBudgetHours;
        const usagePercentage = budgetHours > 0 ? hoursUsed / budgetHours : 0;
        const daysRemaining = getDaysRemainingInMonth('UTC');

        // Calculate projected usage based on current rate
        const dayOfMonth = new Date().getDate();
        const dailyRate = dayOfMonth > 0 ? hoursUsed / dayOfMonth : 0;
        const totalDaysInMonth = dayOfMonth + daysRemaining;
        const projectedMonthlyHours = dailyRate * totalDaysInMonth;

        // Check for active warnings
        const activeWarnings: string[] = [];
        for (const threshold of this.config.warningThresholds) {
            if (usagePercentage >= threshold) {
                activeWarnings.push(`Usage at ${(threshold * 100).toFixed(0)}% of budget`);
            }
        }

        return {
            hoursUsed,
            budgetHours,
            usagePercentage,
            isOverBudget: hoursUsed >= budgetHours,
            daysRemaining,
            projectedMonthlyHours,
            activeWarnings,
        };
    }

    /**
     * Check if we're allowed to ping based on quota.
     */
    canPing(): { allowed: boolean; reason: string } {
        const status = this.getStatus();

        // Hard stop if over budget
        if (status.isOverBudget) {
            logger.warn(
                {
                    hoursUsed: status.hoursUsed.toFixed(2),
                    budget: status.budgetHours,
                },
                'Monthly quota exceeded - all pings blocked'
            );
            return {
                allowed: false,
                reason: `Monthly quota exceeded: ${status.hoursUsed.toFixed(1)}h / ${status.budgetHours}h`,
            };
        }

        // Emit warnings as thresholds are crossed
        this.checkAndEmitWarnings(status);

        return { allowed: true, reason: 'Within quota' };
    }

    /**
     * Check thresholds and emit warnings.
     */
    private checkAndEmitWarnings(status: QuotaStatus): void {
        for (const threshold of this.config.warningThresholds) {
            const percentage = Math.floor(threshold * 100);

            if (status.usagePercentage >= threshold && !this.emittedWarnings.has(percentage)) {
                this.emittedWarnings.add(percentage);

                logger.warn(
                    {
                        threshold: `${percentage}%`,
                        hoursUsed: status.hoursUsed.toFixed(2),
                        budget: status.budgetHours,
                        daysRemaining: status.daysRemaining,
                        projectedTotal: status.projectedMonthlyHours.toFixed(1),
                    },
                    `⚠️  Quota warning: ${percentage}% of monthly budget used`
                );
            }
        }
    }

    /**
     * Check if a specific service can ping based on its daily limit.
     */
    canServicePing(
        serviceName: string,
        maxDailyPings: number
    ): { allowed: boolean; reason: string } {
        const metrics = this.metricsStore.getServiceMetrics(serviceName);

        if (metrics.pingCountToday >= maxDailyPings) {
            logger.debug(
                {
                    service: serviceName,
                    count: metrics.pingCountToday,
                    limit: maxDailyPings,
                },
                'Daily ping limit reached for service'
            );
            return {
                allowed: false,
                reason: `Daily limit reached: ${metrics.pingCountToday}/${maxDailyPings} pings`,
            };
        }

        return {
            allowed: true,
            reason: `Within daily limit: ${metrics.pingCountToday}/${maxDailyPings}`,
        };
    }

    /**
     * Reset warning state (e.g., at start of new month).
     */
    resetWarnings(): void {
        this.emittedWarnings.clear();
    }

    /**
     * Format quota status for display.
     */
    formatStatus(): string {
        const status = this.getStatus();

        const lines = [
            '📊 Quota Status',
            `   Hours Used: ${status.hoursUsed.toFixed(2)}h / ${status.budgetHours}h (${(status.usagePercentage * 100).toFixed(1)}%)`,
            `   Days Remaining: ${status.daysRemaining}`,
            `   Projected Total: ${status.projectedMonthlyHours.toFixed(1)}h`,
        ];

        if (status.isOverBudget) {
            lines.push('   ⛔ STATUS: OVER BUDGET - Pings disabled');
        } else if (status.activeWarnings.length > 0) {
            lines.push(`   ⚠️  Warnings: ${status.activeWarnings.join(', ')}`);
        } else {
            lines.push('   ✅ STATUS: Healthy');
        }

        return lines.join('\n');
    }
}
