/**
 * PulseKeeper Worker - Decision Engine
 *
 * Evaluates whether a service should be pinged based on multiple factors.
 * Preserves the same decision logic from the Node.js version.
 *
 * NODE.JS DIFFERENCE:
 * - Same logic, adapted for Workers environment
 * - Uses imported KV store instead of class instances
 * - Structured console.log instead of Pino logger
 *
 * DECISION ORDER (highest priority first):
 * 1. Service enabled
 * 2. Kill switch disabled
 * 3. Inside active time window
 * 4. User activity within threshold
 * 5. Daily ping count below limit
 * 6. Monthly projected usage below budget
 *
 * MONTHLY PROJECTION FORMULA:
 * estimatedHoursUsed = (monthlyEstimatedMinutes / 60)
 * projectedMonthlyHours = estimatedHoursUsed + (remainingPings * estimatedMinutesPerPing / 60)
 *
 * We use estimatedMinutesPerPing (default 12) as a conservative estimate.
 * Each ping keeps the service "warm" for approximately this duration.
 */

import type {
    ServiceConfig,
    ServiceMetrics,
    GlobalConfig,
    PingDecision,
    PingDecisionReason,
} from './types.js';
import { isWithinActiveWindow, minutesSince } from './time.js';

/**
 * Evaluate whether a service should be pinged.
 *
 * @param service - Service configuration
 * @param metrics - Current service metrics from KV
 * @param globalConfig - Global configuration
 * @param killSwitchEnabled - Whether global kill switch is active
 * @returns Decision with allowed flag and reason
 */
export function evaluateDecision(
    service: ServiceConfig,
    metrics: ServiceMetrics,
    globalConfig: GlobalConfig,
    killSwitchEnabled: boolean
): PingDecision {

    // 1. Check if service is enabled
    if (!service.enabled) {
        return createDecision(false, 'SERVICE_DISABLED', `Service "${service.name}" is disabled`);
    }

    // 2. Check kill switch
    if (killSwitchEnabled) {
        return createDecision(false, 'KILL_SWITCH_ENABLED', 'Global kill switch is active');
    }

    // 3. Check active time window
    if (!isWithinActiveWindow(service.activeWindow)) {
        return createDecision(
            false,
            'OUTSIDE_ACTIVE_WINDOW',
            `Outside active window (${service.activeWindow.start} - ${service.activeWindow.end} ${service.activeWindow.timezone})`
        );
    }

    // 4. Check user activity (if we have data)
    if (metrics.lastUserActivityTs) {
        const minutesInactive = minutesSince(metrics.lastUserActivityTs);
        if (minutesInactive !== null && minutesInactive > service.inactivityThresholdMinutes) {
            return createDecision(
                false,
                'NO_RECENT_ACTIVITY',
                `No user activity for ${minutesInactive} minutes (threshold: ${service.inactivityThresholdMinutes})`
            );
        }
    }

    // 5. Check daily ping limit
    if (metrics.dailyPingCount >= service.maxDailyPings) {
        return createDecision(
            false,
            'DAILY_LIMIT_REACHED',
            `Daily limit reached: ${metrics.dailyPingCount}/${service.maxDailyPings} pings`
        );
    }

    // 6. Check monthly budget projection
    const estimatedMinutesPerPing = service.estimatedMinutesPerPing || globalConfig.estimatedMinutesPerPing;
    const monthlyUsageCheck = checkMonthlyBudget(
        metrics.monthlyEstimatedMinutes,
        estimatedMinutesPerPing,
        globalConfig.monthlyBudgetHours
    );

    if (!monthlyUsageCheck.allowed) {
        return createDecision(
            false,
            'MONTHLY_QUOTA_EXCEEDED',
            monthlyUsageCheck.reason
        );
    }

    // All checks passed - ping is allowed
    return createDecision(
        true,
        'ALLOWED',
        `All conditions met, within daily limit (${metrics.dailyPingCount + 1}/${service.maxDailyPings})`
    );
}

/**
 * Check if monthly budget allows another ping.
 *
 * MONTHLY PROJECTION FORMULA EXPLANATION:
 * - Each ping keeps the service warm for ~estimatedMinutesPerPing
 * - We track total estimated minutes used this month
 * - Convert to hours and compare against budget
 *
 * This is conservative: actual warm time may be less if service
 * spins down before next ping arrives.
 */
function checkMonthlyBudget(
    monthlyEstimatedMinutes: number,
    estimatedMinutesPerPing: number,
    monthlyBudgetHours: number
): { allowed: boolean; reason: string } {

    // Current usage in hours
    const currentHoursUsed = monthlyEstimatedMinutes / 60;

    // Projected usage after this ping
    const projectedHours = (monthlyEstimatedMinutes + estimatedMinutesPerPing) / 60;

    if (projectedHours >= monthlyBudgetHours) {
        return {
            allowed: false,
            reason: `Monthly budget exceeded: ${currentHoursUsed.toFixed(1)}h used, budget is ${monthlyBudgetHours}h`,
        };
    }

    // Emit warning if approaching thresholds
    const usagePercentage = projectedHours / monthlyBudgetHours;
    if (usagePercentage >= 0.9) {
        console.log(JSON.stringify({
            level: 'warn',
            action: 'quota_warning',
            threshold: '90%',
            currentHours: currentHoursUsed.toFixed(2),
            budgetHours: monthlyBudgetHours,
            timestamp: new Date().toISOString(),
        }));
    } else if (usagePercentage >= 0.8) {
        console.log(JSON.stringify({
            level: 'warn',
            action: 'quota_warning',
            threshold: '80%',
            currentHours: currentHoursUsed.toFixed(2),
            budgetHours: monthlyBudgetHours,
            timestamp: new Date().toISOString(),
        }));
    }

    return { allowed: true, reason: 'Within monthly budget' };
}

/**
 * Create a standardized decision object.
 */
function createDecision(
    allowed: boolean,
    reason: PingDecisionReason,
    details: string
): PingDecision {
    return { allowed, reason, details };
}

/**
 * Format a decision for human-readable logging.
 */
export function formatDecision(serviceName: string, decision: PingDecision): string {
    const icon = decision.allowed ? '✅' : '⏭️';
    const action = decision.allowed ? 'PING' : 'SKIP';
    return `${icon} ${serviceName}: ${action} - ${decision.details}`;
}

/**
 * Log a decision with structured output for Workers dashboard.
 */
export function logDecision(
    serviceName: string,
    decision: PingDecision,
    logLevel: 'debug' | 'info' | 'warn' | 'error' = 'info'
): void {
    // Only log allowed=true at info level, skips at debug
    const effectiveLevel = decision.allowed ? logLevel : 'debug';

    console.log(JSON.stringify({
        level: effectiveLevel,
        service: serviceName,
        action: 'decision_made',
        allowed: decision.allowed,
        reason: decision.reason,
        details: decision.details,
        timestamp: new Date().toISOString(),
    }));
}
