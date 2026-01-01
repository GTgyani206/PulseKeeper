/**
 * PulseKeeper - Core Type Definitions
 *
 * This file contains all shared types and interfaces used throughout the application.
 * Types are organized by module for clarity.
 */

// ============================================================================
// Configuration Types
// ============================================================================

/**
 * Time window configuration for when a service should be kept warm.
 * Outside this window, no keep-alive pings will be sent.
 */
export interface ActiveWindow {
    /** Start time in 24-hour format, e.g., "09:00" */
    start: string;
    /** End time in 24-hour format, e.g., "23:00". Can be past midnight, e.g., "02:00" */
    end: string;
    /** IANA timezone identifier, e.g., "America/New_York", "UTC" */
    timezone: string;
}

/**
 * Per-service configuration.
 * Each service can have its own limits and active windows.
 */
export interface ServiceConfig {
    /** Unique identifier for the service */
    name: string;
    /** Health check URL (should respond to HEAD requests) */
    url: string;
    /** Whether this service is currently enabled for keep-alive */
    enabled: boolean;
    /** Maximum number of pings allowed per day for this service */
    maxDailyPings: number;
    /** Time window when keep-alive is active */
    activeWindow: ActiveWindow;
    /** Minutes of inactivity after which service is allowed to sleep */
    inactivityThresholdMinutes: number;
}

/**
 * Warm interval configuration with min/max for randomization.
 * Randomizing intervals helps avoid detection and spreads load.
 */
export interface WarmInterval {
    /** Minimum interval in minutes */
    min: number;
    /** Maximum interval in minutes */
    max: number;
}

/**
 * Global configuration applicable to all services.
 */
export interface GlobalConfig {
    /** Monthly budget in hours (should be < 750 for Render free tier) */
    monthlyBudgetHours: number;
    /** Thresholds (0-1) at which to emit warnings, e.g., [0.8, 0.9] */
    warningThresholds: number[];
    /** Global kill switch to disable all pings immediately */
    killSwitch: boolean;
    /** Default ping interval range in minutes */
    defaultWarmIntervalMinutes: WarmInterval;
    /** Directory for storing metrics data */
    dataDir: string;
    /** Log level: 'debug' | 'info' | 'warn' | 'error' */
    logLevel: 'debug' | 'info' | 'warn' | 'error';
    /** Dry run mode - simulate decisions without making requests */
    dryRun: boolean;
}

/**
 * Complete PulseKeeper configuration.
 */
export interface PulseKeeperConfig {
    global: GlobalConfig;
    services: ServiceConfig[];
}

// ============================================================================
// Decision Engine Types
// ============================================================================

/**
 * Reasons why a ping decision was made.
 * Used for logging and transparency.
 */
export type PingDecisionReason =
    | 'WITHIN_ACTIVE_WINDOW'
    | 'OUTSIDE_ACTIVE_WINDOW'
    | 'RECENT_USER_ACTIVITY'
    | 'NO_RECENT_ACTIVITY'
    | 'DAILY_LIMIT_REACHED'
    | 'MONTHLY_QUOTA_EXCEEDED'
    | 'KILL_SWITCH_ENABLED'
    | 'SERVICE_DISABLED'
    | 'DRY_RUN_MODE';

/**
 * Result of a ping decision evaluation.
 */
export interface PingDecision {
    /** Whether to proceed with the ping */
    shouldPing: boolean;
    /** Primary reason for the decision */
    reason: PingDecisionReason;
    /** Additional context for logging */
    details: string;
    /** Timestamp when decision was made */
    decidedAt: Date;
}

// ============================================================================
// Metrics & State Types
// ============================================================================

/**
 * Per-service metrics tracked for decision making.
 */
export interface ServiceMetrics {
    /** Service identifier */
    serviceName: string;
    /** Timestamp of last successful ping */
    lastPingAt: Date | null;
    /** Response time of last ping in milliseconds */
    lastPingDurationMs: number | null;
    /** HTTP status code of last ping */
    lastPingStatus: number | null;
    /** Number of pings sent today */
    pingCountToday: number;
    /** Date of the current day count (to reset at midnight) */
    pingCountDate: string;
    /** Last known user activity timestamp (reported via webhook/API) */
    lastUserActivityAt: Date | null;
}

/**
 * Global metrics tracked across all services.
 */
export interface GlobalMetrics {
    /** Total pings sent this month */
    monthlyPingCount: number;
    /** Start of the current billing month (for reset logic) */
    monthStartDate: string;
    /** Estimated hours used this month */
    estimatedHoursUsed: number;
    /** Timestamp of last metrics update */
    lastUpdatedAt: Date;
}

/**
 * Complete metrics state persisted to storage.
 */
export interface MetricsState {
    global: GlobalMetrics;
    services: Record<string, ServiceMetrics>;
}

// ============================================================================
// HTTP Client Types
// ============================================================================

/**
 * Result of a keep-alive ping request.
 */
export interface PingResult {
    /** Service that was pinged */
    serviceName: string;
    /** URL that was pinged */
    url: string;
    /** Whether the ping was successful (2xx response) */
    success: boolean;
    /** HTTP status code */
    statusCode: number | null;
    /** Response time in milliseconds */
    durationMs: number;
    /** Error message if ping failed */
    error: string | null;
    /** Timestamp of the ping */
    timestamp: Date;
}

// ============================================================================
// Quota Guard Types
// ============================================================================

/**
 * Current quota status for display and decision making.
 */
export interface QuotaStatus {
    /** Hours used this month */
    hoursUsed: number;
    /** Configured monthly budget in hours */
    budgetHours: number;
    /** Percentage of budget used (0-1) */
    usagePercentage: number;
    /** Whether we're over budget */
    isOverBudget: boolean;
    /** Days remaining in the billing month */
    daysRemaining: number;
    /** Projected usage at current rate */
    projectedMonthlyHours: number;
    /** Active warnings based on thresholds */
    activeWarnings: string[];
}

// ============================================================================
// Scheduler Types
// ============================================================================

/**
 * Scheduled ping task.
 */
export interface ScheduledTask {
    /** Service to ping */
    serviceName: string;
    /** Scheduled time for the ping */
    scheduledAt: Date;
    /** Timer reference for cancellation */
    timerId: NodeJS.Timeout | null;
}

// ============================================================================
// Orchestrator Types
// ============================================================================

/**
 * Overall system status for CLI/dashboard.
 */
export interface SystemStatus {
    /** Whether the orchestrator is running */
    isRunning: boolean;
    /** When the orchestrator started */
    startedAt: Date | null;
    /** Global kill switch status */
    killSwitchEnabled: boolean;
    /** Dry run mode status */
    dryRunMode: boolean;
    /** Current quota status */
    quota: QuotaStatus;
    /** Per-service status */
    services: Array<{
        name: string;
        enabled: boolean;
        lastPingAt: Date | null;
        nextPingAt: Date | null;
        pingCountToday: number;
        status: 'active' | 'sleeping' | 'disabled' | 'quota_exceeded';
    }>;
}
