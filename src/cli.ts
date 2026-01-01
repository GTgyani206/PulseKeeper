#!/usr/bin/env node
/**
 * PulseKeeper - CLI Interface
 *
 * Command-line interface for running and managing PulseKeeper.
 *
 * Commands:
 *   start           Start the keep-alive orchestrator
 *   status          Show current status
 *   dry-run         Evaluate decisions without executing pings
 *   config validate Validate configuration file
 */

import { Command } from 'commander';
import { resolve } from 'node:path';
import { createOrchestrator, setLogLevel } from './orchestrator.js';
import { validateConfig } from './config/index.js';
import { createLogger } from './utils/logger.js';
import { readFileSync, existsSync } from 'node:fs';

const logger = createLogger('cli');

const program = new Command();

program
    .name('pulsekeeper')
    .description('Ethical keep-alive orchestration for web services')
    .version('1.0.0');

// ============================================================================
// Start Command
// ============================================================================

program
    .command('start')
    .description('Start the keep-alive orchestrator')
    .option('-c, --config <path>', 'Path to configuration file', './pulsekeeper.config.json')
    .option('-d, --dry-run', 'Run in dry-run mode (no actual requests)')
    .option('-v, --verbose', 'Enable verbose logging')
    .action(async (options) => {
        try {
            if (options.verbose) {
                setLogLevel('debug');
            }

            const orchestrator = createOrchestrator(options.config);

            if (options.dryRun) {
                logger.info('Running in dry-run mode');
                // Modify config for dry run (this won't persist)
                process.env.PULSEKEEPER_DRY_RUN = 'true';
            }

            // Display initial status
            console.log(orchestrator.formatStatus());

            // Start the orchestrator
            orchestrator.start();
        } catch (error) {
            logger.error({ error }, 'Failed to start PulseKeeper');
            process.exit(1);
        }
    });

// ============================================================================
// Status Command
// ============================================================================

program
    .command('status')
    .description('Show current status (requires running instance or metrics file)')
    .option('-c, --config <path>', 'Path to configuration file', './pulsekeeper.config.json')
    .action((options) => {
        try {
            const orchestrator = createOrchestrator(options.config);
            console.log(orchestrator.formatStatus());
        } catch (error) {
            logger.error({ error }, 'Failed to get status');
            process.exit(1);
        }
    });

// ============================================================================
// Dry-Run Command
// ============================================================================

program
    .command('dry-run')
    .description('Evaluate ping decisions without executing (for testing)')
    .option('-c, --config <path>', 'Path to configuration file', './pulsekeeper.config.json')
    .option('-v, --verbose', 'Enable verbose logging')
    .action((options) => {
        try {
            if (options.verbose) {
                setLogLevel('debug');
            }

            // Force dry run mode
            process.env.PULSEKEEPER_DRY_RUN = 'true';

            const orchestrator = createOrchestrator(options.config);

            console.log('\n🧪 PulseKeeper Dry Run\n');
            console.log('Evaluating decisions for all services...\n');

            orchestrator.evaluateDecisions();

            console.log('Dry run complete. No requests were made.\n');
        } catch (error) {
            logger.error({ error }, 'Dry run failed');
            process.exit(1);
        }
    });

// ============================================================================
// Config Subcommands
// ============================================================================

const configCommand = program.command('config').description('Configuration management');

configCommand
    .command('validate')
    .description('Validate a configuration file')
    .option('-c, --config <path>', 'Path to configuration file', './pulsekeeper.config.json')
    .action((options) => {
        const configPath = resolve(options.config);

        console.log(`\n📋 Validating configuration: ${configPath}\n`);

        if (!existsSync(configPath)) {
            console.log('❌ Configuration file not found\n');
            console.log('   Create a configuration file or use --config to specify the path.');
            console.log('   See pulsekeeper.config.example.json for reference.\n');
            process.exit(1);
        }

        try {
            const content = readFileSync(configPath, 'utf-8');
            const parsed = JSON.parse(content);

            const result = validateConfig(parsed);

            if (result.success) {
                console.log('✅ Configuration is valid!\n');

                // Show summary
                const config = result.data;
                console.log('Summary:');
                console.log(`   Services: ${config.services.length}`);
                console.log(`   Monthly Budget: ${config.global.monthlyBudgetHours}h`);
                console.log(
                    `   Ping Interval: ${config.global.defaultWarmIntervalMinutes.min}-${config.global.defaultWarmIntervalMinutes.max} minutes`
                );
                console.log(`   Kill Switch: ${config.global.killSwitch ? 'ON' : 'OFF'}`);
                console.log(`   Dry Run: ${config.global.dryRun ? 'ON' : 'OFF'}\n`);

                console.log('Services:');
                for (const service of config.services) {
                    const status = service.enabled ? '✅' : '⏸️';
                    console.log(`   ${status} ${service.name}`);
                    console.log(`      URL: ${service.url}`);
                    console.log(
                        `      Active: ${service.activeWindow.start} - ${service.activeWindow.end} (${service.activeWindow.timezone})`
                    );
                    console.log(`      Max Daily Pings: ${service.maxDailyPings}`);
                }
                console.log('');
            } else {
                console.log('❌ Configuration is invalid:\n');
                for (const error of result.errors) {
                    console.log(`   • ${error}`);
                }
                console.log('');
                process.exit(1);
            }
        } catch (error) {
            if (error instanceof SyntaxError) {
                console.log('❌ Invalid JSON syntax in configuration file\n');
            } else {
                console.log('❌ Failed to validate configuration\n');
                logger.error({ error }, 'Validation error');
            }
            process.exit(1);
        }
    });

configCommand
    .command('init')
    .description('Create an example configuration file')
    .option('-o, --output <path>', 'Output path', './pulsekeeper.config.json')
    .option('-f, --force', 'Overwrite existing file')
    .action((options) => {
        const outputPath = resolve(options.output);

        if (existsSync(outputPath) && !options.force) {
            console.log(`\n❌ File already exists: ${outputPath}`);
            console.log('   Use --force to overwrite.\n');
            process.exit(1);
        }

        const exampleConfig = {
            global: {
                monthlyBudgetHours: 700,
                warningThresholds: [0.8, 0.9],
                killSwitch: false,
                defaultWarmIntervalMinutes: {
                    min: 10,
                    max: 14,
                },
                dataDir: './data',
                logLevel: 'info',
                dryRun: false,
            },
            services: [
                {
                    name: 'my-api',
                    url: 'https://my-api.onrender.com/health',
                    enabled: true,
                    maxDailyPings: 100,
                    activeWindow: {
                        start: '09:00',
                        end: '23:00',
                        timezone: 'UTC',
                    },
                    inactivityThresholdMinutes: 30,
                },
            ],
        };

        const { writeFileSync } = require('node:fs');
        writeFileSync(outputPath, JSON.stringify(exampleConfig, null, 2), 'utf-8');

        console.log(`\n✅ Created configuration file: ${outputPath}`);
        console.log('\n   Edit the file to add your services, then run:');
        console.log('   npx pulsekeeper start\n');
    });

// ============================================================================
// Activity Command (for webhook integration)
// ============================================================================

program
    .command('activity <service>')
    .description('Record user activity for a service (for webhook integration)')
    .option('-c, --config <path>', 'Path to configuration file', './pulsekeeper.config.json')
    .action((service, options) => {
        try {
            const orchestrator = createOrchestrator(options.config);
            orchestrator.recordActivity(service);
            console.log(`✅ Recorded activity for service: ${service}`);
        } catch (error) {
            logger.error({ error }, 'Failed to record activity');
            process.exit(1);
        }
    });

// Parse and run
program.parse();
