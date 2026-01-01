/**
 * PulseKeeper - Default Configuration Values
 *
 * Sensible defaults designed for ethical keep-alive behavior.
 * These defaults prioritize staying well under free-tier limits.
 */

import type { PulseKeeperConfig } from '../types/index.js';

/**
 * Default global configuration.
 * Conservative values to ensure ethical usage.
 */
export const DEFAULT_GLOBAL_CONFIG: PulseKeeperConfig['global'] = {
    // Stay well under 750 hours/month limit
    monthlyBudgetHours: 700,

    // Warn at 80% and 90% usage
    warningThresholds: [0.8, 0.9],

    // Kill switch off by default
    killSwitch: false,

    // 10-14 minute ping intervals (random within range)
    defaultWarmIntervalMinutes: {
        min: 10,
        max: 14,
    },

    // Default data directory
    dataDir: './data',

    // Info level logging by default
    logLevel: 'info',

    // Not in dry run by default
    dryRun: false,
};

/**
 * Default per-service configuration values.
 * Applied when service config omits optional fields.
 */
export const DEFAULT_SERVICE_CONFIG: Omit<
    PulseKeeperConfig['services'][0],
    'name' | 'url'
> = {
    enabled: true,
    maxDailyPings: 100,
    activeWindow: {
        start: '09:00',
        end: '23:00',
        timezone: 'UTC',
    },
    inactivityThresholdMinutes: 30,
};

/**
 * Environment variable names for configuration overrides.
 */
export const ENV_VARS = {
    CONFIG_PATH: 'PULSEKEEPER_CONFIG_PATH',
    KILL_SWITCH: 'PULSEKEEPER_KILL_SWITCH',
    LOG_LEVEL: 'PULSEKEEPER_LOG_LEVEL',
    DATA_DIR: 'PULSEKEEPER_DATA_DIR',
    MONTHLY_BUDGET_HOURS: 'PULSEKEEPER_MONTHLY_BUDGET_HOURS',
    DRY_RUN: 'PULSEKEEPER_DRY_RUN',
} as const;
