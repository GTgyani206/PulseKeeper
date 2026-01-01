/**
 * PulseKeeper - Configuration Schema
 *
 * Zod schemas for validating configuration files and environment variables.
 * Provides meaningful error messages for misconfiguration.
 */

import { z } from 'zod';

// ============================================================================
// Primitive Schemas
// ============================================================================

/**
 * 24-hour time format validator (HH:MM)
 */
const timeStringSchema = z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Time must be in HH:MM format (24-hour)');

/**
 * Valid IANA timezone string
 * Note: Full validation would require Intl, we do basic format check
 */
const timezoneSchema = z.string().min(1, 'Timezone is required');

// ============================================================================
// Component Schemas
// ============================================================================

/**
 * Active window schema with validation
 */
export const activeWindowSchema = z.object({
    start: timeStringSchema,
    end: timeStringSchema,
    timezone: timezoneSchema,
});

/**
 * Warm interval schema with min <= max validation
 */
export const warmIntervalSchema = z
    .object({
        min: z.number().min(1, 'Minimum interval must be at least 1 minute').max(60),
        max: z.number().min(1).max(60),
    })
    .refine((data) => data.min <= data.max, {
        message: 'Minimum interval must be less than or equal to maximum',
    });

/**
 * Service configuration schema
 */
export const serviceConfigSchema = z.object({
    name: z
        .string()
        .min(1, 'Service name is required')
        .max(50)
        .regex(/^[a-zA-Z0-9_-]+$/, 'Service name must be alphanumeric with dashes/underscores'),
    url: z.string().url('Invalid URL format'),
    enabled: z.boolean().default(true),
    maxDailyPings: z
        .number()
        .int()
        .min(1, 'Max daily pings must be at least 1')
        .max(1000, 'Max daily pings cannot exceed 1000')
        .default(100),
    activeWindow: activeWindowSchema.default({
        start: '09:00',
        end: '23:00',
        timezone: 'UTC',
    }),
    inactivityThresholdMinutes: z
        .number()
        .int()
        .min(5, 'Inactivity threshold must be at least 5 minutes')
        .max(1440, 'Inactivity threshold cannot exceed 24 hours')
        .default(30),
});

/**
 * Global configuration schema
 */
export const globalConfigSchema = z.object({
    monthlyBudgetHours: z
        .number()
        .min(1, 'Monthly budget must be at least 1 hour')
        .max(750, 'Monthly budget cannot exceed 750 hours (free tier limit)')
        .default(700),
    warningThresholds: z
        .array(z.number().min(0).max(1))
        .default([0.8, 0.9])
        .refine((arr) => arr.every((v, i) => i === 0 || v > arr[i - 1]), {
            message: 'Warning thresholds must be in ascending order',
        }),
    killSwitch: z.boolean().default(false),
    defaultWarmIntervalMinutes: warmIntervalSchema.default({ min: 10, max: 14 }),
    dataDir: z.string().default('./data'),
    logLevel: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    dryRun: z.boolean().default(false),
});

/**
 * Complete configuration schema
 */
export const pulseKeeperConfigSchema = z.object({
    global: globalConfigSchema.default({}),
    services: z
        .array(serviceConfigSchema)
        .min(1, 'At least one service must be configured')
        .refine(
            (services) => {
                const names = services.map((s) => s.name);
                return new Set(names).size === names.length;
            },
            { message: 'Service names must be unique' }
        ),
});

// ============================================================================
// Type Exports (inferred from schemas)
// ============================================================================

export type ActiveWindowSchema = z.infer<typeof activeWindowSchema>;
export type WarmIntervalSchema = z.infer<typeof warmIntervalSchema>;
export type ServiceConfigSchema = z.infer<typeof serviceConfigSchema>;
export type GlobalConfigSchema = z.infer<typeof globalConfigSchema>;
export type PulseKeeperConfigSchema = z.infer<typeof pulseKeeperConfigSchema>;

// ============================================================================
// Validation Helpers
// ============================================================================

/**
 * Validate configuration with detailed error messages
 */
export function validateConfig(
    config: unknown
): { success: true; data: PulseKeeperConfigSchema } | { success: false; errors: string[] } {
    const result = pulseKeeperConfigSchema.safeParse(config);

    if (result.success) {
        return { success: true, data: result.data };
    }

    const errors = result.error.errors.map((err) => {
        const path = err.path.join('.');
        return `${path ? `[${path}] ` : ''}${err.message}`;
    });

    return { success: false, errors };
}
