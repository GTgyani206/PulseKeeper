/**
 * PulseKeeper - Configuration Schema Tests
 */

import { describe, it, expect } from 'vitest';
import { validateConfig, pulseKeeperConfigSchema } from './schema.js';

describe('Configuration Schema', () => {
    describe('validateConfig', () => {
        it('should validate a complete valid configuration', () => {
            const config = {
                global: {
                    monthlyBudgetHours: 700,
                    warningThresholds: [0.8, 0.9],
                    killSwitch: false,
                    defaultWarmIntervalMinutes: { min: 10, max: 14 },
                    dataDir: './data',
                    logLevel: 'info',
                    dryRun: false,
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
            expect(result.success).toBe(true);
        });

        it('should apply default values for optional fields', () => {
            const config = {
                services: [
                    {
                        name: 'minimal-service',
                        url: 'https://example.com',
                    },
                ],
            };

            const result = validateConfig(config);
            expect(result.success).toBe(true);
            if (result.success) {
                expect(result.data.global.monthlyBudgetHours).toBe(700);
                expect(result.data.global.killSwitch).toBe(false);
                expect(result.data.services[0].maxDailyPings).toBe(100);
            }
        });

        it('should reject missing services', () => {
            const config = {
                global: {},
                services: [],
            };

            const result = validateConfig(config);
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.errors.some((e) => e.includes('At least one service'))).toBe(true);
            }
        });

        it('should reject invalid URL format', () => {
            const config = {
                services: [
                    {
                        name: 'bad-url',
                        url: 'not-a-valid-url',
                    },
                ],
            };

            const result = validateConfig(config);
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.errors.some((e) => e.includes('Invalid URL'))).toBe(true);
            }
        });

        it('should reject invalid time format', () => {
            const config = {
                services: [
                    {
                        name: 'bad-time',
                        url: 'https://example.com',
                        activeWindow: {
                            start: '25:00',
                            end: '23:00',
                            timezone: 'UTC',
                        },
                    },
                ],
            };

            const result = validateConfig(config);
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.errors.some((e) => e.includes('HH:MM'))).toBe(true);
            }
        });

        it('should reject monthly budget over 750 hours', () => {
            const config = {
                global: {
                    monthlyBudgetHours: 800,
                },
                services: [
                    {
                        name: 'test',
                        url: 'https://example.com',
                    },
                ],
            };

            const result = validateConfig(config);
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.errors.some((e) => e.includes('750'))).toBe(true);
            }
        });

        it('should reject duplicate service names', () => {
            const config = {
                services: [
                    {
                        name: 'duplicate',
                        url: 'https://example1.com',
                    },
                    {
                        name: 'duplicate',
                        url: 'https://example2.com',
                    },
                ],
            };

            const result = validateConfig(config);
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.errors.some((e) => e.includes('unique'))).toBe(true);
            }
        });

        it('should reject invalid service name characters', () => {
            const config = {
                services: [
                    {
                        name: 'invalid name with spaces',
                        url: 'https://example.com',
                    },
                ],
            };

            const result = validateConfig(config);
            expect(result.success).toBe(false);
        });

        it('should reject warning thresholds not in ascending order', () => {
            const config = {
                global: {
                    warningThresholds: [0.9, 0.8],
                },
                services: [
                    {
                        name: 'test',
                        url: 'https://example.com',
                    },
                ],
            };

            const result = validateConfig(config);
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.errors.some((e) => e.includes('ascending'))).toBe(true);
            }
        });

        it('should reject min interval greater than max', () => {
            const config = {
                global: {
                    defaultWarmIntervalMinutes: { min: 15, max: 10 },
                },
                services: [
                    {
                        name: 'test',
                        url: 'https://example.com',
                    },
                ],
            };

            const result = validateConfig(config);
            expect(result.success).toBe(false);
        });
    });
});
