/**
 * PulseKeeper - Structured Logger
 *
 * Uses Pino for structured JSON logging with human-readable output in development.
 * All log entries include context for transparency and auditability.
 */

import pino from 'pino';

/**
 * Default log level, can be overridden by config
 */
let currentLevel: pino.Level = 'info';

/**
 * Create a child logger for a specific module.
 * Each module gets its own named logger for filtering.
 */
export function createLogger(module: string): pino.Logger {
    return logger.child({ module });
}

/**
 * Set the global log level.
 * Call this after loading configuration.
 */
export function setLogLevel(level: string): void {
    if (['debug', 'info', 'warn', 'error', 'fatal'].includes(level)) {
        currentLevel = level as pino.Level;
        logger.level = currentLevel;
    }
}

/**
 * Root logger instance.
 * Configured for pretty printing in development, JSON in production.
 */
const logger = pino({
    name: 'pulsekeeper',
    level: currentLevel,
    transport:
        process.env.NODE_ENV !== 'production'
            ? {
                target: 'pino-pretty',
                options: {
                    colorize: true,
                    translateTime: 'SYS:HH:MM:ss',
                    ignore: 'pid,hostname',
                },
            }
            : undefined,
    formatters: {
        level: (label) => ({ level: label }),
    },
    base: {
        // Include version for debugging
        version: '1.0.0',
    },
});

export default logger;
