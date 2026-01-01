/**
 * PulseKeeper - Quota Guard Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QuotaGuard } from './quota-guard.js';
import { MetricsStore } from './metrics-store.js';
import type { PulseKeeperConfig } from '../types/index.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

describe('QuotaGuard', () => {
    let tempDir: string;
    let metricsStore: MetricsStore;
    let globalConfig: PulseKeeperConfig['global'];

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2024-01-15T10:00:00Z'));

        tempDir = mkdtempSync(join(tmpdir(), 'pulsekeeper-quota-test-'));

        globalConfig = {
            monthlyBudgetHours: 700,
            warningThresholds: [0.8, 0.9],
            killSwitch: false,
            defaultWarmIntervalMinutes: { min: 10, max: 14 },
            dataDir: tempDir,
            logLevel: 'error',
            dryRun: false,
        };

        metricsStore = new MetricsStore(tempDir);
    });

    afterEach(() => {
        vi.useRealTimers();
        metricsStore.close();
        rmSync(tempDir, { recursive: true, force: true });
    });

    describe('getStatus', () => {
        it('should return correct initial status', () => {
            const guard = new QuotaGuard(globalConfig, metricsStore);
            const status = guard.getStatus();

            expect(status.hoursUsed).toBe(0);
            expect(status.budgetHours).toBe(700);
            expect(status.usagePercentage).toBe(0);
            expect(status.isOverBudget).toBe(false);
        });

        it('should track usage after pings', () => {
            // Each ping adds ~15 seconds (0.00417 hours)
            for (let i = 0; i < 10; i++) {
                metricsStore.recordPing('test-service', 100, 200);
            }

            const guard = new QuotaGuard(globalConfig, metricsStore);
            const status = guard.getStatus();

            expect(status.hoursUsed).toBeGreaterThan(0);
        });
    });

    describe('canPing', () => {
        it('should allow pings when under budget', () => {
            const guard = new QuotaGuard(globalConfig, metricsStore);
            const result = guard.canPing();

            expect(result.allowed).toBe(true);
        });

        it('should block pings when over budget', () => {
            // Simulate being over budget by setting estimated hours
            const metrics = metricsStore.getGlobalMetrics();
            // Manually set to over budget (hacky but effective for tests)
            Object.assign(metrics, { estimatedHoursUsed: 750 });

            const guard = new QuotaGuard(globalConfig, metricsStore);
            const result = guard.canPing();

            expect(result.allowed).toBe(false);
            expect(result.reason).toContain('exceeded');
        });
    });

    describe('canServicePing', () => {
        it('should allow service ping when under daily limit', () => {
            const guard = new QuotaGuard(globalConfig, metricsStore);
            const result = guard.canServicePing('test-service', 100);

            expect(result.allowed).toBe(true);
        });

        it('should block service ping when at daily limit', () => {
            // Record 100 pings
            for (let i = 0; i < 100; i++) {
                metricsStore.recordPing('test-service', 100, 200);
            }

            const guard = new QuotaGuard(globalConfig, metricsStore);
            const result = guard.canServicePing('test-service', 100);

            expect(result.allowed).toBe(false);
            expect(result.reason).toContain('Daily limit');
        });
    });

    describe('formatStatus', () => {
        it('should produce readable output', () => {
            const guard = new QuotaGuard(globalConfig, metricsStore);
            const output = guard.formatStatus();

            expect(output).toContain('Quota Status');
            expect(output).toContain('Hours Used');
            expect(output).toContain('700');
        });

        it('should show healthy status when under budget', () => {
            const guard = new QuotaGuard(globalConfig, metricsStore);
            const output = guard.formatStatus();

            expect(output).toContain('Healthy');
        });
    });
});
