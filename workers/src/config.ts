/**
 * PulseKeeper Worker - Configuration Loader
 *
 * Loads and validates configuration from:
 * 1. KV namespace (PK_METRICS with key "pulsekeeper:config")
 * 2. Embedded default config (fallback)
 * 3. Environment variable overrides
 *
 * NODE.JS DIFFERENCE:
 * - No fs.readFileSync - uses KV instead
 * - No dotenv - uses Workers env bindings
 * - Simplified validation (no Zod to minimize bundle size)
 */

import type { Env, PulseKeeperConfig, GlobalConfig, ServiceConfig } from './types.js';

// ============================================================================
// Default Configuration
// ============================================================================

const DEFAULT_GLOBAL_CONFIG: GlobalConfig = {
    monthlyBudgetHours: 700,
    killSwitch: false,
    defaultWarmIntervalMinutes: {
        min: 10,
        max: 14,
    },
    // Conservative estimate: each ping keeps service warm for ~12 minutes
    // This is used for monthly projection calculations
    estimatedMinutesPerPing: 12,
};

/**
 * Example embedded config - replace with your services.
 * In production, load from KV or environment.
 */
const DEFAULT_SERVICES: ServiceConfig[] = [
    {
        name: 'example-api',
        url: 'https://your-api.onrender.com/health',
        enabled: false, // Disabled by default - user must configure
        maxDailyPings: 100,
        activeWindow: {
            start: '09:00',
            end: '23:00',
            timezone: 'UTC',
        },
        inactivityThresholdMinutes: 30,
    },
];

// ============================================================================
// Configuration Keys
// ============================================================================

export const KV_KEYS = {
    CONFIG: 'pulsekeeper:config',
    GLOBAL_METRICS: 'pulsekeeper:global',
    serviceMetrics: (name: string): string => `service:${name}:metrics`,
};

// ============================================================================
// Validation
// ============================================================================

/**
 * Validate a service configuration object.
 * Returns an array of error messages (empty if valid).
 */
function validateService(service: unknown, index: number): string[] {
    const errors: string[] = [];
    const s = service as Record<string, unknown>;

    if (!s || typeof s !== 'object') {
        return [`services[${index}]: must be an object`];
    }

    if (typeof s.name !== 'string' || !s.name) {
        errors.push(`services[${index}].name: required string`);
    }

    if (typeof s.url !== 'string' || !s.url.startsWith('http')) {
        errors.push(`services[${index}].url: must be a valid URL`);
    }

    if (typeof s.maxDailyPings !== 'number' || s.maxDailyPings < 1) {
        errors.push(`services[${index}].maxDailyPings: must be a positive number`);
    }

    if (!s.activeWindow || typeof s.activeWindow !== 'object') {
        errors.push(`services[${index}].activeWindow: required object`);
    }

    return errors;
}

/**
 * Validate the complete configuration.
 */
export function validateConfig(config: unknown): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    const c = config as Record<string, unknown>;

    if (!c || typeof c !== 'object') {
        return { valid: false, errors: ['Configuration must be an object'] };
    }

    // Validate global config
    if (c.global) {
        const g = c.global as Record<string, unknown>;
        if (typeof g.monthlyBudgetHours !== 'number' || g.monthlyBudgetHours < 1 || g.monthlyBudgetHours > 750) {
            errors.push('global.monthlyBudgetHours: must be 1-750');
        }
    }

    // Validate services
    if (!Array.isArray(c.services) || c.services.length === 0) {
        errors.push('services: must be a non-empty array');
    } else {
        c.services.forEach((service, i) => {
            errors.push(...validateService(service, i));
        });

        // Check for duplicate names
        const names = c.services.map((s: ServiceConfig) => s.name);
        const duplicates = names.filter((n: string, i: number) => names.indexOf(n) !== i);
        if (duplicates.length > 0) {
            errors.push(`services: duplicate names found: ${duplicates.join(', ')}`);
        }
    }

    return { valid: errors.length === 0, errors };
}

// ============================================================================
// Configuration Loader
// ============================================================================

/**
 * Load configuration with priority:
 * 1. KV (if config stored there)
 * 2. Embedded defaults
 * 3. Environment overrides on top
 */
export async function loadConfig(env: Env): Promise<PulseKeeperConfig> {
    let config: PulseKeeperConfig = {
        global: { ...DEFAULT_GLOBAL_CONFIG },
        services: [...DEFAULT_SERVICES],
    };

    // Try to load from KV first
    try {
        const kvConfig = await env.PK_METRICS.get(KV_KEYS.CONFIG, 'json') as PulseKeeperConfig | null;
        if (kvConfig) {
            config = {
                global: { ...DEFAULT_GLOBAL_CONFIG, ...kvConfig.global },
                services: kvConfig.services || DEFAULT_SERVICES,
            };
        }
    } catch (error) {
        // KV read failed, use defaults
        console.log(JSON.stringify({
            level: 'warn',
            action: 'config_load_kv_failed',
            error: error instanceof Error ? error.message : 'Unknown error',
            timestamp: new Date().toISOString(),
        }));
    }

    // Apply environment overrides
    if (env.DEFAULT_MONTHLY_BUDGET_HOURS) {
        const hours = parseInt(env.DEFAULT_MONTHLY_BUDGET_HOURS, 10);
        if (!isNaN(hours) && hours > 0 && hours <= 750) {
            config.global.monthlyBudgetHours = hours;
        }
    }

    if (env.ESTIMATED_MINUTES_PER_PING) {
        const minutes = parseInt(env.ESTIMATED_MINUTES_PER_PING, 10);
        if (!isNaN(minutes) && minutes > 0) {
            config.global.estimatedMinutesPerPing = minutes;
        }
    }

    // Validate
    const validation = validateConfig(config);
    if (!validation.valid) {
        console.log(JSON.stringify({
            level: 'error',
            action: 'config_validation_failed',
            errors: validation.errors,
            timestamp: new Date().toISOString(),
        }));
        throw new Error(`Configuration validation failed: ${validation.errors.join('; ')}`);
    }

    return config;
}

/**
 * Check if dry run mode is enabled.
 */
export function isDryRun(env: Env): boolean {
    return env.DRY_RUN?.toLowerCase() === 'true';
}

/**
 * Get log level from environment.
 */
export function getLogLevel(env: Env): 'debug' | 'info' | 'warn' | 'error' {
    const level = env.LOG_LEVEL?.toLowerCase();
    if (level === 'debug' || level === 'info' || level === 'warn' || level === 'error') {
        return level;
    }
    return 'info';
}
