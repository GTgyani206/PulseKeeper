/**
 * PulseKeeper - Main Entry Point
 *
 * Export everything needed for programmatic usage.
 */

// Core orchestrator
export { Orchestrator, createOrchestrator, setLogLevel } from './orchestrator.js';

// Configuration
export { loadConfig, validateConfig, createTestConfig } from './config/index.js';
export type { PulseKeeperConfigSchema } from './config/schema.js';

// Modules (for advanced usage)
export { MetricsStore } from './modules/metrics-store.js';
export { QuotaGuard } from './modules/quota-guard.js';
export { DecisionEngine } from './modules/decision-engine.js';
export { Scheduler } from './modules/scheduler.js';
export { pingService, simulatePing } from './modules/http-client.js';

// Types
export type {
    PulseKeeperConfig,
    ServiceConfig,
    GlobalConfig,
    ActiveWindow,
    WarmInterval,
    PingDecision,
    PingDecisionReason,
    PingResult,
    QuotaStatus,
    ServiceMetrics,
    GlobalMetrics,
    MetricsState,
    SystemStatus,
    ScheduledTask,
} from './types/index.js';
