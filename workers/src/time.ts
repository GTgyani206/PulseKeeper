/**
 * PulseKeeper Worker - Time Utilities
 *
 * Timezone-aware utilities for active window checks.
 * Uses Intl APIs which are fully supported in Workers runtime.
 *
 * NODE.JS DIFFERENCE:
 * - Identical logic, just ensuring no Node-specific APIs used
 * - Workers have full Intl.DateTimeFormat support
 */

import type { ActiveWindow } from './types.js';

/**
 * Parse a time string (HH:MM) to minutes since midnight.
 */
export function parseTimeToMinutes(timeStr: string): number {
    const [hours, minutes] = timeStr.split(':').map(Number);
    return hours * 60 + minutes;
}

/**
 * Get current time in a specific timezone as minutes since midnight.
 */
export function getCurrentTimeInTimezone(timezone: string): {
    minutes: number;
    dateString: string;
    monthString: string;
} {
    const now = new Date();

    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    });

    const parts = formatter.formatToParts(now);
    const getPart = (type: string): string => parts.find((p) => p.type === type)?.value || '0';

    const hour = parseInt(getPart('hour'), 10);
    const minute = parseInt(getPart('minute'), 10);
    const year = getPart('year');
    const month = getPart('month');
    const day = getPart('day');

    return {
        minutes: hour * 60 + minute,
        dateString: `${year}-${month}-${day}`,
        monthString: `${year}-${month}`,
    };
}

/**
 * Check if current time is within an active window.
 * Handles windows that span midnight (e.g., 22:00 - 02:00).
 */
export function isWithinActiveWindow(window: ActiveWindow): boolean {
    const { minutes: currentMinutes } = getCurrentTimeInTimezone(window.timezone);
    const startMinutes = parseTimeToMinutes(window.start);
    const endMinutes = parseTimeToMinutes(window.end);

    // Handle normal case (start < end)
    if (startMinutes <= endMinutes) {
        return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
    }

    // Handle overnight window (e.g., 22:00 - 02:00)
    return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
}

/**
 * Get the first day of the current month in ISO format.
 */
export function getMonthStartDate(timezone: string = 'UTC'): string {
    const { monthString } = getCurrentTimeInTimezone(timezone);
    return `${monthString}-01`;
}

/**
 * Get current date string in YYYY-MM-DD format.
 */
export function getCurrentDateString(timezone: string = 'UTC'): string {
    return getCurrentTimeInTimezone(timezone).dateString;
}

/**
 * Get current month string in YYYY-MM format.
 */
export function getCurrentMonthString(timezone: string = 'UTC'): string {
    return getCurrentTimeInTimezone(timezone).monthString;
}

/**
 * Calculate minutes since a given ISO timestamp.
 * Returns null if timestamp is null/undefined.
 */
export function minutesSince(isoTimestamp: string | null): number | null {
    if (!isoTimestamp) return null;

    const then = new Date(isoTimestamp).getTime();
    const now = Date.now();
    return Math.floor((now - then) / (1000 * 60));
}

/**
 * Get days remaining in the current month.
 */
export function getDaysRemainingInMonth(timezone: string = 'UTC'): number {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    });

    const parts = formatter.formatToParts(now);
    const year = parseInt(parts.find((p) => p.type === 'year')?.value || '2024', 10);
    const month = parseInt(parts.find((p) => p.type === 'month')?.value || '1', 10);
    const day = parseInt(parts.find((p) => p.type === 'day')?.value || '1', 10);

    const lastDay = new Date(year, month, 0).getDate();
    return lastDay - day;
}
