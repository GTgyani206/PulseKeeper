/**
 * PulseKeeper - Configuration Loader
 *
 * Loads and merges configuration from:
 * 1. Default values
 * 2. Configuration file (JSON)
 * 3. Environment variables (highest priority)
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import type { PulseKeeperConfig } from '../types/index.js';
import { validateConfig, type PulseKeeperConfigSchema } from './schema.js';
import { DEFAULT_GLOBAL_CONFIG, ENV_VARS } from './defaults.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('config');

/**
 * Load configuration from all sources and validate.
 *
 * Priority (highest to lowest):
 * 1. Environment variables
 * 2. Config file
 * 3. Defaults
 */
export function loadConfig(configPath?: string): PulseKeeperConfig {
    // Load .env file if present
    loadDotenv();

    // Determine config file path
    const effectivePath = configPath || process.env[ENV_VARS.CONFIG_PATH] || './pulsekeeper.config.json';
    const resolvedPath = resolve(effectivePath);

    logger.debug({ path: resolvedPath }, 'Loading configuration');

    // Load config file if it exists
    let fileConfig: Partial<PulseKeeperConfigSchema> = {};
    if (existsSync(resolvedPath)) {
        try {
            const content = readFileSync(resolvedPath, 'utf-8');
            fileConfig = JSON.parse(content);
            logger.info({ path: resolvedPath }, 'Loaded configuration file');
        } catch (error) {
            logger.error({ error, path: resolvedPath }, 'Failed to parse configuration file');
            throw new Error(`Failed to parse configuration file: ${resolvedPath}`);
        }
    } else {
        logger.warn({ path: resolvedPath }, 'Configuration file not found, using defaults');
    }

    // Merge with environment variable overrides
    const envOverrides = loadEnvOverrides();

    // Merge configurations: file config with env overrides on top
    const mergedConfig = {
        ...fileConfig,
        global: {
            ...fileConfig.global,
            ...envOverrides,
        },
    };

    // Validate the merged configuration
    const result = validateConfig(mergedConfig);

    if (!result.success) {
        logger.error({ errors: result.errors }, 'Configuration validation failed');
        throw new Error(`Configuration validation failed:\n${result.errors.join('\n')}`);
    }

    logger.info('Configuration loaded and validated successfully');
    return result.data as PulseKeeperConfig;
}

/**
 * Load configuration overrides from environment variables.
 */
function loadEnvOverrides(): Partial<PulseKeeperConfig['global']> {
    const overrides: Partial<PulseKeeperConfig['global']> = {};

    // Kill switch
    const killSwitch = process.env[ENV_VARS.KILL_SWITCH];
    if (killSwitch !== undefined) {
        overrides.killSwitch = killSwitch.toLowerCase() === 'true';
    }

    // Log level
    const logLevel = process.env[ENV_VARS.LOG_LEVEL];
    if (logLevel && ['debug', 'info', 'warn', 'error'].includes(logLevel)) {
        overrides.logLevel = logLevel as 'debug' | 'info' | 'warn' | 'error';
    }

    // Data directory
    const dataDir = process.env[ENV_VARS.DATA_DIR];
    if (dataDir) {
        overrides.dataDir = dataDir;
    }

    // Monthly budget
    const budgetHours = process.env[ENV_VARS.MONTHLY_BUDGET_HOURS];
    if (budgetHours) {
        const parsed = parseInt(budgetHours, 10);
        if (!isNaN(parsed)) {
            overrides.monthlyBudgetHours = parsed;
        }
    }

    // Dry run mode
    const dryRun = process.env[ENV_VARS.DRY_RUN];
    if (dryRun !== undefined) {
        overrides.dryRun = dryRun.toLowerCase() === 'true';
    }

    return overrides;
}

/**
 * Create a minimal valid configuration for testing.
 */
export function createTestConfig(
    overrides: Partial<PulseKeeperConfig> = {}
): PulseKeeperConfig {
    return {
        global: {
            ...DEFAULT_GLOBAL_CONFIG,
            ...overrides.global,
        },
        services: overrides.services || [
            {
                name: 'test-service',
                url: 'https://httpbin.org/status/200',
                enabled: true,
                maxDailyPings: 100,
                activeWindow: {
                    start: '00:00',
                    end: '23:59',
                    timezone: 'UTC',
                },
                inactivityThresholdMinutes: 30,
            },
        ],
    };
}

// Re-export for convenience
export { validateConfig } from './schema.js';
export { DEFAULT_GLOBAL_CONFIG, DEFAULT_SERVICE_CONFIG, ENV_VARS } from './defaults.js';
