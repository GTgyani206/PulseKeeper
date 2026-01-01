/**
 * PulseKeeper - Time Utilities Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    parseTimeToMinutes,
    isWithinActiveWindow,
    getRandomInterval,
    getMonthStartDate,
    getDaysRemainingInMonth,
    minutesSince,
    formatDuration,
} from './time.js';

describe('Time Utilities', () => {
    describe('parseTimeToMinutes', () => {
        it('should parse midnight correctly', () => {
            expect(parseTimeToMinutes('00:00')).toBe(0);
        });

        it('should parse noon correctly', () => {
            expect(parseTimeToMinutes('12:00')).toBe(720);
        });

        it('should parse end of day correctly', () => {
            expect(parseTimeToMinutes('23:59')).toBe(1439);
        });

        it('should parse arbitrary times correctly', () => {
            expect(parseTimeToMinutes('09:30')).toBe(570);
            expect(parseTimeToMinutes('14:45')).toBe(885);
        });
    });

    describe('isWithinActiveWindow', () => {
        beforeEach(() => {
            // Mock the Date to a fixed time for consistent tests
            vi.useFakeTimers();
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it('should return true when within normal window', () => {
            // Set time to 10:00 UTC
            vi.setSystemTime(new Date('2024-01-15T10:00:00Z'));

            const window = {
                start: '09:00',
                end: '17:00',
                timezone: 'UTC',
            };

            expect(isWithinActiveWindow(window)).toBe(true);
        });

        it('should return false when before window start', () => {
            // Set time to 08:00 UTC
            vi.setSystemTime(new Date('2024-01-15T08:00:00Z'));

            const window = {
                start: '09:00',
                end: '17:00',
                timezone: 'UTC',
            };

            expect(isWithinActiveWindow(window)).toBe(false);
        });

        it('should return false when after window end', () => {
            // Set time to 18:00 UTC
            vi.setSystemTime(new Date('2024-01-15T18:00:00Z'));

            const window = {
                start: '09:00',
                end: '17:00',
                timezone: 'UTC',
            };

            expect(isWithinActiveWindow(window)).toBe(false);
        });

        it('should handle overnight windows (past midnight)', () => {
            // Set time to 23:30 UTC
            vi.setSystemTime(new Date('2024-01-15T23:30:00Z'));

            const window = {
                start: '22:00',
                end: '02:00',
                timezone: 'UTC',
            };

            expect(isWithinActiveWindow(window)).toBe(true);
        });

        it('should handle overnight windows (early morning)', () => {
            // Set time to 01:30 UTC
            vi.setSystemTime(new Date('2024-01-15T01:30:00Z'));

            const window = {
                start: '22:00',
                end: '02:00',
                timezone: 'UTC',
            };

            expect(isWithinActiveWindow(window)).toBe(true);
        });
    });

    describe('getRandomInterval', () => {
        it('should return a value within range', () => {
            for (let i = 0; i < 100; i++) {
                const result = getRandomInterval(10, 14);
                expect(result).toBeGreaterThanOrEqual(10);
                expect(result).toBeLessThanOrEqual(14);
            }
        });

        it('should return exact value when min equals max', () => {
            expect(getRandomInterval(10, 10)).toBe(10);
        });
    });

    describe('getMonthStartDate', () => {
        beforeEach(() => {
            vi.useFakeTimers();
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it('should return first day of current month', () => {
            vi.setSystemTime(new Date('2024-06-15T12:00:00Z'));
            expect(getMonthStartDate('UTC')).toBe('2024-06-01');
        });
    });

    describe('getDaysRemainingInMonth', () => {
        beforeEach(() => {
            vi.useFakeTimers();
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it('should calculate days remaining correctly', () => {
            vi.setSystemTime(new Date('2024-01-15T12:00:00Z'));
            expect(getDaysRemainingInMonth('UTC')).toBe(16); // 31 - 15
        });

        it('should return 0 on last day of month', () => {
            vi.setSystemTime(new Date('2024-01-31T12:00:00Z'));
            expect(getDaysRemainingInMonth('UTC')).toBe(0);
        });
    });

    describe('minutesSince', () => {
        beforeEach(() => {
            vi.useFakeTimers();
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it('should return null for null input', () => {
            expect(minutesSince(null)).toBeNull();
        });

        it('should calculate minutes correctly', () => {
            vi.setSystemTime(new Date('2024-01-15T12:30:00Z'));
            const pastTime = new Date('2024-01-15T12:00:00Z');
            expect(minutesSince(pastTime)).toBe(30);
        });
    });

    describe('formatDuration', () => {
        it('should format milliseconds', () => {
            expect(formatDuration(500)).toBe('500ms');
        });

        it('should format seconds', () => {
            expect(formatDuration(2500)).toBe('2.5s');
        });

        it('should format minutes', () => {
            expect(formatDuration(150000)).toBe('2.5m');
        });

        it('should format hours', () => {
            expect(formatDuration(5400000)).toBe('1.5h');
        });
    });
});
