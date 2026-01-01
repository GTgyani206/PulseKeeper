/**
 * PulseKeeper Worker - Time Utilities Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    parseTimeToMinutes,
    isWithinActiveWindow,
    minutesSince,
} from '../src/time';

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
            vi.useFakeTimers();
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it('should return true when within normal window', () => {
            // Set time to 10:00 UTC
            vi.setSystemTime(new Date('2024-01-15T10:00:00Z'));

            const result = isWithinActiveWindow({
                start: '09:00',
                end: '17:00',
                timezone: 'UTC',
            });

            expect(result).toBe(true);
        });

        it('should return false when before window start', () => {
            // Set time to 08:00 UTC
            vi.setSystemTime(new Date('2024-01-15T08:00:00Z'));

            const result = isWithinActiveWindow({
                start: '09:00',
                end: '17:00',
                timezone: 'UTC',
            });

            expect(result).toBe(false);
        });

        it('should return false when after window end', () => {
            // Set time to 18:00 UTC
            vi.setSystemTime(new Date('2024-01-15T18:00:00Z'));

            const result = isWithinActiveWindow({
                start: '09:00',
                end: '17:00',
                timezone: 'UTC',
            });

            expect(result).toBe(false);
        });

        it('should handle overnight windows (past midnight)', () => {
            // Set time to 23:30 UTC
            vi.setSystemTime(new Date('2024-01-15T23:30:00Z'));

            const result = isWithinActiveWindow({
                start: '22:00',
                end: '02:00',
                timezone: 'UTC',
            });

            expect(result).toBe(true);
        });

        it('should handle overnight windows (early morning)', () => {
            // Set time to 01:30 UTC
            vi.setSystemTime(new Date('2024-01-15T01:30:00Z'));

            const result = isWithinActiveWindow({
                start: '22:00',
                end: '02:00',
                timezone: 'UTC',
            });

            expect(result).toBe(true);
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
            const result = minutesSince('2024-01-15T12:00:00Z');
            expect(result).toBe(30);
        });
    });
});
