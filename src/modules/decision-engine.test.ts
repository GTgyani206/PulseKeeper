/**
 * PulseKeeper - Decision Engine Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DecisionEngine } from './decision-engine.js';
import { MetricsStore } from './metrics-store.js';
import { QuotaGuard } from './quota-guard.js';
import type { PulseKeeperConfig, ServiceConfig } from '../types/index.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

describe('DecisionEngine', () => {
    let tempDir: string;
    let metricsStore: MetricsStore;
    let quotaGuard: QuotaGuard;
    let config: PulseKeeperConfig;
    let testService: ServiceConfig;

    beforeEach(() => {
        vi.useFakeTimers();
        // Set time to 10:00 AM UTC
        vi.setSystemTime(new Date('2024-01-15T10:00:00Z'));

        tempDir = mkdtempSync(join(tmpdir(), 'pulsekeeper-test-'));

        testService = {
            name: 'test-service',
            url: 'https://example.com/health',
            enabled: true,
            maxDailyPings: 100,
            activeWindow: {
                start: '09:00',
                end: '17:00',
                timezone: 'UTC',
            },
            inactivityThresholdMinutes: 30,
        };

        config = {
            global: {
                monthlyBudgetHours: 700,
                warningThresholds: [0.8, 0.9],
                killSwitch: false,
                defaultWarmIntervalMinutes: { min: 10, max: 14 },
                dataDir: tempDir,
                logLevel: 'error', // Quiet logs for tests
                dryRun: false,
            },
            services: [testService],
        };

        metricsStore = new MetricsStore(tempDir);
        quotaGuard = new QuotaGuard(config.global, metricsStore);
    });

    afterEach(() => {
        vi.useRealTimers();
        metricsStore.close();
        rmSync(tempDir, { recursive: true, force: true });
    });

    describe('evaluate', () => {
        it('should allow ping when all conditions are met', () => {
            const engine = new DecisionEngine(config, metricsStore, quotaGuard);
            const decision = engine.evaluate(testService);

            expect(decision.shouldPing).toBe(true);
            expect(decision.reason).toBe('WITHIN_ACTIVE_WINDOW');
        });

        it('should block ping when kill switch is enabled', () => {
            config.global.killSwitch = true;
            const engine = new DecisionEngine(config, metricsStore, quotaGuard);
            const decision = engine.evaluate(testService);

            expect(decision.shouldPing).toBe(false);
            expect(decision.reason).toBe('KILL_SWITCH_ENABLED');
        });

        it('should block ping when service is disabled', () => {
            testService.enabled = false;
            const engine = new DecisionEngine(config, metricsStore, quotaGuard);
            const decision = engine.evaluate(testService);

            expect(decision.shouldPing).toBe(false);
            expect(decision.reason).toBe('SERVICE_DISABLED');
        });

        it('should block ping outside active window', () => {
            // Set time to 20:00 UTC (outside 09:00-17:00)
            vi.setSystemTime(new Date('2024-01-15T20:00:00Z'));

            const engine = new DecisionEngine(config, metricsStore, quotaGuard);
            const decision = engine.evaluate(testService);

            expect(decision.shouldPing).toBe(false);
            expect(decision.reason).toBe('OUTSIDE_ACTIVE_WINDOW');
        });

        it('should block ping when daily limit reached', () => {
            // Simulate hitting daily limit
            const metrics = metricsStore.getServiceMetrics(testService.name);
            for (let i = 0; i < 100; i++) {
                metricsStore.recordPing(testService.name, 100, 200);
            }

            const engine = new DecisionEngine(config, metricsStore, quotaGuard);
            const decision = engine.evaluate(testService);

            expect(decision.shouldPing).toBe(false);
            expect(decision.reason).toBe('DAILY_LIMIT_REACHED');
        });

        it('should block ping when no recent user activity and activity is tracked', () => {
            // Record activity from 60 minutes ago
            vi.setSystemTime(new Date('2024-01-15T09:00:00Z'));
            metricsStore.recordUserActivity(testService.name);

            // Now it's 10:00, 60 minutes later (threshold is 30)
            vi.setSystemTime(new Date('2024-01-15T10:00:00Z'));

            const engine = new DecisionEngine(config, metricsStore, quotaGuard);
            const decision = engine.evaluate(testService);

            expect(decision.shouldPing).toBe(false);
            expect(decision.reason).toBe('NO_RECENT_ACTIVITY');
        });

        it('should allow ping with recent user activity', () => {
            // Record activity from 10 minutes ago
            vi.setSystemTime(new Date('2024-01-15T09:50:00Z'));
            metricsStore.recordUserActivity(testService.name);

            // Now it's 10:00
            vi.setSystemTime(new Date('2024-01-15T10:00:00Z'));

            const engine = new DecisionEngine(config, metricsStore, quotaGuard);
            const decision = engine.evaluate(testService);

            expect(decision.shouldPing).toBe(true);
            expect(decision.reason).toBe('RECENT_USER_ACTIVITY');
        });

        it('should flag dry run mode in decision', () => {
            config.global.dryRun = true;
            const engine = new DecisionEngine(config, metricsStore, quotaGuard);
            const decision = engine.evaluate(testService);

            expect(decision.shouldPing).toBe(true);
            expect(decision.reason).toBe('DRY_RUN_MODE');
        });
    });

    describe('evaluateAll', () => {
        it('should evaluate all services', () => {
            config.services.push({
                name: 'test-service-2',
                url: 'https://example2.com/health',
                enabled: true,
                maxDailyPings: 50,
                activeWindow: {
                    start: '09:00',
                    end: '17:00',
                    timezone: 'UTC',
                },
                inactivityThresholdMinutes: 30,
            });

            const engine = new DecisionEngine(config, metricsStore, quotaGuard);
            const decisions = engine.evaluateAll();

            expect(decisions.size).toBe(2);
            expect(decisions.has('test-service')).toBe(true);
            expect(decisions.has('test-service-2')).toBe(true);
        });
    });

    describe('formatDecision', () => {
        it('should format a positive decision', () => {
            const decision = {
                shouldPing: true,
                reason: 'WITHIN_ACTIVE_WINDOW' as const,
                details: 'Within active window (09:00 - 17:00)',
                decidedAt: new Date(),
            };

            const formatted = DecisionEngine.formatDecision('my-service', decision);
            expect(formatted).toContain('✅');
            expect(formatted).toContain('my-service');
            expect(formatted).toContain('PING');
        });

        it('should format a negative decision', () => {
            const decision = {
                shouldPing: false,
                reason: 'OUTSIDE_ACTIVE_WINDOW' as const,
                details: 'Outside active window',
                decidedAt: new Date(),
            };

            const formatted = DecisionEngine.formatDecision('my-service', decision);
            expect(formatted).toContain('⏭️');
            expect(formatted).toContain('SKIP');
        });
    });
});
