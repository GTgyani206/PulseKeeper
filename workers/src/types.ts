/**
 * PulseKeeper Worker - Type Definitions
 *
 * TypeScript interfaces for the Cloudflare Workers adaptation.
 * Mirrors the Node.js version with Workers-specific adjustments.
 *
 * NODE.JS DIFFERENCE:
 * - No fs-related types
 * - KVNamespace bindings instead of file paths
 * - Env interface for Workers bindings
 */

// ============================================================================
// Environment Bindings (Cloudflare Workers specific)
// ============================================================================

/**
 * Environment bindings available to the Worker.
 * KV namespaces and environment variables are typed here.
 */
export interface Env {
    // KV Namespace for metrics storage
    PK_METRICS: KVNamespace;

    // Environment variables
    LOG_LEVEL?: string;
    DRY_RUN?: string;
    DEFAULT_MONTHLY_BUDGET_HOURS?: string;
    ESTIMATED_MINUTES_PER_PING?: string;

    // Optional: Durable Objects binding (for strong consistency)
    // PK_COORDINATOR?: DurableObjectNamespace;
}

// ============================================================================
// Configuration Types
// ============================================================================

/**
 * Active window for when keep-alive pings are allowed.
 */
export interface ActiveWindow {
    /** Start time in 24-hour format, e.g., "09:00" */
    start: string;
    /** End time in 24-hour format, e.g., "23:00" */
    end: string;
    /** IANA timezone identifier, e.g., "America/New_York" */
    timezone: string;
}

/**
 * Per-service configuration.
 */
export interface ServiceConfig {
    name: string;
    url: string;
    enabled: boolean;
    maxDailyPings: number;
    activeWindow: ActiveWindow;
    inactivityThresholdMinutes: number;
    /** Optional: override default estimated minutes per ping */
    estimatedMinutesPerPing?: number;
}

/**
 * Global configuration.
 */
export interface GlobalConfig {
    monthlyBudgetHours: number;
    killSwitch: boolean;
    defaultWarmIntervalMinutes: {
        min: number;
        max: number;
    };
    estimatedMinutesPerPing: number;
}

/**
 * Complete PulseKeeper configuration.
 */
export interface PulseKeeperConfig {
    global: GlobalConfig;
    services: ServiceConfig[];
}

// ============================================================================
// Metrics Types (KV Storage)
// ============================================================================

/**
 * Per-service metrics stored in KV.
 * Key pattern: service:{name}:metrics
 */
export interface ServiceMetrics {
    /** ISO timestamp of last successful ping */
    lastPingTs: string | null;
    /** ISO timestamp of last known user activity */
    lastUserActivityTs: string | null;
    /** Number of pings sent today */
    dailyPingCount: number;
    /** Date string for daily count reset, e.g., "2026-01-02" */
    dailyPingDate: string;
    /** Estimated minutes of uptime this month from pings */
    monthlyEstimatedMinutes: number;
    /** Month start date for monthly reset, e.g., "2026-01-01" */
    monthStartDate: string;
    /** ISO timestamp of last metrics update */
    lastUpdated: string;
}

/**
 * Global metrics stored in KV.
 * Key: pulsekeeper:global
 */
export interface GlobalMetrics {
    /** Current month identifier, e.g., "2026-01" */
    currentMonth: string;
    /** Configured monthly budget in hours */
    monthlyBudgetHours: number;
    /** Global kill switch state */
    killSwitch: boolean;
    /** Warning thresholds that have been emitted */
    warningsEmitted: number[];
    /** ISO timestamp of last update */
    lastUpdated: string;
}

// ============================================================================
// Decision Types
// ============================================================================

/**
 * Reasons for ping decisions.
 */
export type PingDecisionReason =
    | 'ALLOWED'
    | 'SERVICE_DISABLED'
    | 'KILL_SWITCH_ENABLED'
    | 'OUTSIDE_ACTIVE_WINDOW'
    | 'NO_RECENT_ACTIVITY'
    | 'DAILY_LIMIT_REACHED'
    | 'MONTHLY_QUOTA_EXCEEDED'
    | 'DRY_RUN_MODE';

/**
 * Result of a ping decision evaluation.
 */
export interface PingDecision {
    /** Whether the ping is allowed */
    allowed: boolean;
    /** Reason for the decision */
    reason: PingDecisionReason;
    /** Additional context for logging */
    details: string;
}

// ============================================================================
// HTTP Client Types
// ============================================================================

/**
 * Result of a ping request.
 */
export interface PingResult {
    serviceName: string;
    url: string;
    success: boolean;
    statusCode: number | null;
    durationMs: number;
    error: string | null;
    timestamp: string;
}

// ============================================================================
// Logging Types
// ============================================================================

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
    level: LogLevel;
    service?: string;
    action: string;
    reason?: string;
    timestamp: string;
    [key: string]: unknown;
}
