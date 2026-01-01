/**
 * PulseKeeper - Time Utilities
 *
 * Timezone-aware utilities for scheduling and active window checks.
 */

import type { ActiveWindow } from '../types/index.js';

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
    date: Date;
    dateString: string;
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
    const hour = parseInt(parts.find((p) => p.type === 'hour')?.value || '0', 10);
    const minute = parseInt(parts.find((p) => p.type === 'minute')?.value || '0', 10);
    const year = parts.find((p) => p.type === 'year')?.value || '';
    const month = parts.find((p) => p.type === 'month')?.value || '';
    const day = parts.find((p) => p.type === 'day')?.value || '';

    return {
        minutes: hour * 60 + minute,
        date: now,
        dateString: `${year}-${month}-${day}`,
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
 * Get a random interval within a min/max range.
 * Used for ping scheduling to avoid detection.
 */
export function getRandomInterval(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Get the start of the current month in a timezone.
 */
export function getMonthStartDate(timezone: string = 'UTC'): string {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
    });

    const parts = formatter.formatToParts(now);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;

    return `${year}-${month}-01`;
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

    // Get last day of month
    const lastDay = new Date(year, month, 0).getDate();

    return lastDay - day;
}

/**
 * Calculate minutes since a given timestamp.
 */
export function minutesSince(timestamp: Date | null): number | null {
    if (!timestamp) return null;
    const now = new Date();
    return Math.floor((now.getTime() - timestamp.getTime()) / (1000 * 60));
}

/**
 * Format a duration in milliseconds to human-readable string.
 */
export function formatDuration(ms: number): string {
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    if (ms < 3600000) return `${(ms / 60000).toFixed(1)}m`;
    return `${(ms / 3600000).toFixed(1)}h`;
}
