/**
 * PulseKeeper Worker - Config Validation Tests
 */

import { describe, it, expect } from 'vitest';
import { validateConfig } from '../src/config';

describe('Configuration Validation', () => {
    describe('validateConfig', () => {
        it('should validate a complete valid configuration', () => {
            const config = {
                global: {
                    monthlyBudgetHours: 700,
                    killSwitch: false,
                },
                services: [
                    {
                        name: 'test-service',
                        url: 'https://example.com/health',
                        enabled: true,
                        maxDailyPings: 100,
                        activeWindow: {
                            start: '09:00',
                            end: '23:00',
                            timezone: 'UTC',
                        },
                        inactivityThresholdMinutes: 30,
                    },
                ],
            };

            const result = validateConfig(config);
            expect(result.valid).toBe(true);
            expect(result.errors).toHaveLength(0);
        });

        it('should reject empty services array', () => {
            const config = {
                global: {},
                services: [],
            };

            const result = validateConfig(config);
            expect(result.valid).toBe(false);
            expect(result.errors.some(e => e.includes('non-empty array'))).toBe(true);
        });

        it('should reject invalid URL', () => {
            const config = {
                services: [
                    {
                        name: 'bad-url',
                        url: 'not-a-valid-url',
                        maxDailyPings: 100,
                        activeWindow: { start: '09:00', end: '17:00', timezone: 'UTC' },
                    },
                ],
            };

            const result = validateConfig(config);
            expect(result.valid).toBe(false);
            expect(result.errors.some(e => e.includes('valid URL'))).toBe(true);
        });

        it('should reject monthly budget over 750', () => {
            const config = {
                global: {
                    monthlyBudgetHours: 800,
                },
                services: [
                    {
                        name: 'test',
                        url: 'https://example.com',
                        maxDailyPings: 100,
                        activeWindow: { start: '09:00', end: '17:00', timezone: 'UTC' },
                    },
                ],
            };

            const result = validateConfig(config);
            expect(result.valid).toBe(false);
            expect(result.errors.some(e => e.includes('1-750'))).toBe(true);
        });

        it('should reject duplicate service names', () => {
            const config = {
                services: [
                    {
                        name: 'duplicate',
                        url: 'https://example1.com',
                        maxDailyPings: 100,
                        activeWindow: { start: '09:00', end: '17:00', timezone: 'UTC' },
                    },
                    {
                        name: 'duplicate',
                        url: 'https://example2.com',
                        maxDailyPings: 100,
                        activeWindow: { start: '09:00', end: '17:00', timezone: 'UTC' },
                    },
                ],
            };

            const result = validateConfig(config);
            expect(result.valid).toBe(false);
            expect(result.errors.some(e => e.includes('duplicate'))).toBe(true);
        });
    });
});
