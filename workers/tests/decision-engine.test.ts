/**
 * PulseKeeper Worker - Decision Engine Tests
 *
 * Tests for the decision evaluation logic.
 * Uses Vitest with Cloudflare Workers pool.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { evaluateDecision, formatDecision } from '../src/decision-engine';
import type { ServiceConfig, ServiceMetrics, GlobalConfig } from '../src/types';

/**
 * These tests verify the decision engine logic.
 * We test the function directly without mocking time utilities,
 * using explicit values that control the behavior.
 */
describe('Decision Engine', () => {
    let service: ServiceConfig;
    let metrics: ServiceMetrics;
    let globalConfig: GlobalConfig;

    beforeEach(() => {
        // Configure service with 24/7 active window to avoid time-based failures
        service = {
            name: 'test-service',
            url: 'https://example.com/health',
            enabled: true,
            maxDailyPings: 100,
            activeWindow: {
                start: '00:00',
                end: '23:59',
                timezone: 'UTC',
            },
            inactivityThresholdMinutes: 30,
        };

        metrics = {
            lastPingTs: null,
            lastUserActivityTs: null,
            dailyPingCount: 0,
            dailyPingDate: new Date().toISOString().split('T')[0],
            monthlyEstimatedMinutes: 0,
            monthStartDate: new Date().toISOString().substring(0, 7) + '-01',
            lastUpdated: new Date().toISOString(),
        };

        globalConfig = {
            monthlyBudgetHours: 700,
            killSwitch: false,
            defaultWarmIntervalMinutes: { min: 10, max: 14 },
            estimatedMinutesPerPing: 12,
        };
    });

    describe('evaluateDecision', () => {
        it('should allow ping when all conditions are met', () => {
            const decision = evaluateDecision(service, metrics, globalConfig, false);

            expect(decision.allowed).toBe(true);
            expect(decision.reason).toBe('ALLOWED');
        });

        it('should block ping when service is disabled', () => {
            service.enabled = false;

            const decision = evaluateDecision(service, metrics, globalConfig, false);

            expect(decision.allowed).toBe(false);
            expect(decision.reason).toBe('SERVICE_DISABLED');
        });

        it('should block ping when kill switch is enabled', () => {
            const decision = evaluateDecision(service, metrics, globalConfig, true);

            expect(decision.allowed).toBe(false);
            expect(decision.reason).toBe('KILL_SWITCH_ENABLED');
        });

        it('should block ping when outside active window', () => {
            // Set active window to a time that's definitely not now
            // Use a very narrow window in the past
            service.activeWindow = {
                start: '03:00',
                end: '03:01',
                timezone: 'UTC',
            };

            const decision = evaluateDecision(service, metrics, globalConfig, false);

            // This test may be flaky if run exactly at 03:00-03:01 UTC
            // but that's a 1-minute window out of 24 hours
            expect(decision.allowed).toBe(false);
            expect(decision.reason).toBe('OUTSIDE_ACTIVE_WINDOW');
        });

        it('should block ping when daily limit reached', () => {
            metrics.dailyPingCount = 100; // At the limit

            const decision = evaluateDecision(service, metrics, globalConfig, false);

            expect(decision.allowed).toBe(false);
            expect(decision.reason).toBe('DAILY_LIMIT_REACHED');
            expect(decision.details).toContain('100/100');
        });

        it('should block ping when monthly quota exceeded', () => {
            // 700 hours = 42000 minutes, set to exceed
            metrics.monthlyEstimatedMinutes = 42000;

            const decision = evaluateDecision(service, metrics, globalConfig, false);

            expect(decision.allowed).toBe(false);
            expect(decision.reason).toBe('MONTHLY_QUOTA_EXCEEDED');
        });

        it('should block ping when no recent user activity', () => {
            // Set activity from more than 30 minutes ago
            const pastTime = new Date(Date.now() - 60 * 60 * 1000); // 60 minutes ago
            metrics.lastUserActivityTs = pastTime.toISOString();

            const decision = evaluateDecision(service, metrics, globalConfig, false);

            expect(decision.allowed).toBe(false);
            expect(decision.reason).toBe('NO_RECENT_ACTIVITY');
        });

        it('should allow ping with recent user activity', () => {
            // Set activity from less than 30 minutes ago
            const recentTime = new Date(Date.now() - 10 * 60 * 1000); // 10 minutes ago
            metrics.lastUserActivityTs = recentTime.toISOString();

            const decision = evaluateDecision(service, metrics, globalConfig, false);

            expect(decision.allowed).toBe(true);
            expect(decision.reason).toBe('ALLOWED');
        });
    });

    describe('formatDecision', () => {
        it('should format allowed decision with checkmark', () => {
            const decision = {
                allowed: true,
                reason: 'ALLOWED' as const,
                details: 'All conditions met',
            };

            const formatted = formatDecision('my-service', decision);

            expect(formatted).toContain('✅');
            expect(formatted).toContain('my-service');
            expect(formatted).toContain('PING');
        });

        it('should format blocked decision with skip icon', () => {
            const decision = {
                allowed: false,
                reason: 'OUTSIDE_ACTIVE_WINDOW' as const,
                details: 'Outside active window',
            };

            const formatted = formatDecision('my-service', decision);

            expect(formatted).toContain('⏭️');
            expect(formatted).toContain('SKIP');
        });
    });
});
