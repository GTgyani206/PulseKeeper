/**
 * PulseKeeper - Orchestrator
 *
 * Main coordination logic that ties all modules together.
 * Handles initialization, lifecycle management, and status reporting.
 */

import type { PulseKeeperConfig, SystemStatus } from './types/index.js';
import { loadConfig } from './config/index.js';
import { createLogger, setLogLevel } from './utils/logger.js';
import { MetricsStore } from './modules/metrics-store.js';
import { QuotaGuard } from './modules/quota-guard.js';
import { DecisionEngine } from './modules/decision-engine.js';
import { Scheduler } from './modules/scheduler.js';

// Re-export setLogLevel
export { setLogLevel } from './utils/logger.js';

const logger = createLogger('orchestrator');

/**
 * Orchestrator is the main entry point for PulseKeeper.
 * It manages the lifecycle of all modules and coordinates their interactions.
 */
export class Orchestrator {
    private readonly config: PulseKeeperConfig;
    private readonly metricsStore: MetricsStore;
    private readonly quotaGuard: QuotaGuard;
    private readonly decisionEngine: DecisionEngine;
    private readonly scheduler: Scheduler;

    private isRunning = false;
    private startedAt: Date | null = null;

    constructor(config: PulseKeeperConfig) {
        this.config = config;

        // Initialize metrics store first (other modules depend on it)
        this.metricsStore = new MetricsStore(config.global.dataDir);

        // Initialize quota guard
        this.quotaGuard = new QuotaGuard(config.global, this.metricsStore);

        // Initialize decision engine
        this.decisionEngine = new DecisionEngine(config, this.metricsStore, this.quotaGuard);

        // Initialize scheduler
        this.scheduler = new Scheduler(config, this.decisionEngine, this.metricsStore);
    }

    /**
     * Start the orchestrator.
     * Begins scheduling pings for all enabled services.
     */
    start(): void {
        if (this.isRunning) {
            logger.warn('Orchestrator is already running');
            return;
        }

        logger.info(
            {
                services: this.config.services.length,
                dryRun: this.config.global.dryRun,
                killSwitch: this.config.global.killSwitch,
            },
            '🚀 Starting PulseKeeper'
        );

        // Log initial quota status
        logger.info(this.quotaGuard.formatStatus());

        // Start the scheduler
        this.scheduler.start();

        this.isRunning = true;
        this.startedAt = new Date();

        // Set up graceful shutdown
        this.setupShutdownHandlers();

        logger.info('PulseKeeper is now running. Press Ctrl+C to stop.');
    }

    /**
     * Stop the orchestrator gracefully.
     */
    stop(): void {
        if (!this.isRunning) {
            return;
        }

        logger.info('Stopping PulseKeeper...');

        // Stop scheduler first
        this.scheduler.stop();

        // Save metrics
        this.metricsStore.close();

        this.isRunning = false;
        logger.info('PulseKeeper stopped');
    }

    /**
     * Get current system status.
     */
    getStatus(): SystemStatus {
        const quotaStatus = this.quotaGuard.getStatus();
        const schedulerStatus = this.scheduler.getStatus();

        return {
            isRunning: this.isRunning,
            startedAt: this.startedAt,
            killSwitchEnabled: this.config.global.killSwitch,
            dryRunMode: this.config.global.dryRun,
            quota: quotaStatus,
            services: this.config.services.map((service) => {
                const metrics = this.metricsStore.getServiceMetrics(service.name);
                const scheduleInfo = schedulerStatus.find((s) => s.serviceName === service.name);

                let status: 'active' | 'sleeping' | 'disabled' | 'quota_exceeded';
                if (!service.enabled) {
                    status = 'disabled';
                } else if (quotaStatus.isOverBudget) {
                    status = 'quota_exceeded';
                } else if (
                    metrics.lastUserActivityAt &&
                    Date.now() - metrics.lastUserActivityAt.getTime() >
                    service.inactivityThresholdMinutes * 60 * 1000
                ) {
                    status = 'sleeping';
                } else {
                    status = 'active';
                }

                return {
                    name: service.name,
                    enabled: service.enabled,
                    lastPingAt: metrics.lastPingAt,
                    nextPingAt: scheduleInfo?.nextPingAt || null,
                    pingCountToday: metrics.pingCountToday,
                    status,
                };
            }),
        };
    }

    /**
     * Run a single decision evaluation cycle (for dry-run/debugging).
     */
    evaluateDecisions(): void {
        logger.info('Running decision evaluation...');
        const decisions = this.decisionEngine.evaluateAll();

        console.log('\n📋 Decision Report\n');
        for (const [serviceName, decision] of decisions) {
            console.log(DecisionEngine.formatDecision(serviceName, decision));
        }
        console.log('');
    }

    /**
     * Record user activity for a service (webhook handler).
     */
    recordActivity(serviceName: string): void {
        this.metricsStore.recordUserActivity(serviceName);
    }

    /**
     * Format full status for CLI output.
     */
    formatStatus(): string {
        const status = this.getStatus();
        const lines: string[] = [];

        lines.push('═══════════════════════════════════════════');
        lines.push('           PulseKeeper Status              ');
        lines.push('═══════════════════════════════════════════');
        lines.push('');

        // System status
        lines.push(`🔄 Running: ${status.isRunning ? 'Yes' : 'No'}`);
        if (status.startedAt) {
            lines.push(`   Started: ${status.startedAt.toLocaleString()}`);
        }
        if (status.killSwitchEnabled) {
            lines.push('⛔ Kill Switch: ENABLED');
        }
        if (status.dryRunMode) {
            lines.push('🧪 Mode: Dry Run (no actual requests)');
        }
        lines.push('');

        // Quota status
        lines.push(this.quotaGuard.formatStatus());
        lines.push('');

        // Services
        lines.push('📡 Services:');
        for (const service of status.services) {
            const statusIcon =
                service.status === 'active'
                    ? '✅'
                    : service.status === 'sleeping'
                        ? '😴'
                        : service.status === 'disabled'
                            ? '⏸️'
                            : '⛔';

            lines.push(`   ${statusIcon} ${service.name}`);
            lines.push(`      Status: ${service.status}`);
            lines.push(`      Pings today: ${service.pingCountToday}`);
            if (service.lastPingAt) {
                lines.push(`      Last ping: ${service.lastPingAt.toLocaleTimeString()}`);
            }
            if (service.nextPingAt) {
                lines.push(`      Next ping: ${service.nextPingAt.toLocaleTimeString()}`);
            }
        }

        lines.push('');
        lines.push('═══════════════════════════════════════════');

        return lines.join('\n');
    }

    /**
     * Set up graceful shutdown handlers.
     */
    private setupShutdownHandlers(): void {
        const shutdown = (): void => {
            this.stop();
            process.exit(0);
        };

        process.on('SIGINT', shutdown);
        process.on('SIGTERM', shutdown);
    }
}

/**
 * Create and configure an orchestrator from a config file path.
 */
export function createOrchestrator(configPath?: string): Orchestrator {
    const config = loadConfig(configPath);
    setLogLevel(config.global.logLevel);
    return new Orchestrator(config);
}
