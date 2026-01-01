# PulseKeeper 🫀

> **Ethical keep-alive orchestration for web services on free-tier platforms**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue.svg)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-18+-green.svg)](https://nodejs.org/)

PulseKeeper is an intelligent, quota-aware keep-alive tool designed to minimize cold-start latency for web services hosted on platforms like Render (Free Tier). Unlike aggressive uptime tools, PulseKeeper takes an **ethical approach** that respects platform limits and fair usage policies.

---

## ⚠️ Important Disclaimer

**This tool is NOT designed to:**
- Bypass hosting platform limits or ToS
- Guarantee 24/7 uptime for free-tier services  
- Generate fake traffic or simulate load
- Enable commercial-grade availability on free tiers

**This tool IS designed for:**
- Personal projects, demos, and learning environments
- Reducing cold-start latency during active usage hours
- Portfolio projects and development workflows
- Staying well within free-tier quotas

---

## ✨ Features

### 🧠 Intelligent Decision Making
- **Activity-Aware**: Only pings if there's been recent user traffic
- **Time-Window Controls**: Configurable active hours (e.g., 9 AM - 11 PM)
- **Adaptive Scheduling**: Randomized 10-14 minute intervals to avoid detection

### 📊 Quota Enforcement
- **Monthly Budget**: Hard limit at 700h/month (configurable, under 750h free-tier cap)
- **Daily Limits**: Per-service maximum pings per day
- **Progressive Warnings**: Alerts at 80% and 90% usage thresholds

### 🛡️ Anti-Abuse Safeguards
- **Global Kill Switch**: Instantly disable all pings
- **No Overnight Pings**: Active window enforcement
- **Natural Sleep**: Services sleep when truly inactive
- **Minimal Footprint**: HEAD requests only, no payload simulation

### 🔍 Full Transparency
- **Structured Logging**: Every decision is logged with reasoning
- **Dry-Run Mode**: Test configurations without making requests
- **Human-Readable Status**: CLI dashboard for monitoring

---

## 🚀 Quick Start

### Installation

```bash
# Clone the repository
git clone https://github.com/yourusername/pulsekeeper.git
cd pulsekeeper

# Install dependencies
npm install

# Build the project
npm run build
```

### Configuration

```bash
# Create a configuration file
npx pulsekeeper config init

# Or copy the example
cp config/pulsekeeper.example.json pulsekeeper.config.json
```

Edit `pulsekeeper.config.json`:

```json
{
  "global": {
    "monthlyBudgetHours": 700,
    "killSwitch": false,
    "defaultWarmIntervalMinutes": { "min": 10, "max": 14 }
  },
  "services": [
    {
      "name": "my-api",
      "url": "https://my-api.onrender.com/health",
      "enabled": true,
      "maxDailyPings": 100,
      "activeWindow": {
        "start": "09:00",
        "end": "23:00",
        "timezone": "UTC"
      }
    }
  ]
}
```

### Run

```bash
# Start the orchestrator
npm run dev start

# Or with compiled version
npm start

# Run a dry-run to test decisions
npm run dev dry-run

# Validate your configuration
npm run dev config validate
```

---

## 📖 CLI Reference

### `pulsekeeper start`
Start the keep-alive orchestrator.

```bash
pulsekeeper start [options]

Options:
  -c, --config <path>  Path to configuration file (default: ./pulsekeeper.config.json)
  -d, --dry-run        Run in dry-run mode (no actual requests)
  -v, --verbose        Enable verbose logging
```

### `pulsekeeper status`
Show current status and metrics.

```bash
pulsekeeper status [options]
```

### `pulsekeeper dry-run`
Evaluate ping decisions without executing.

```bash
pulsekeeper dry-run [options]
```

### `pulsekeeper config validate`
Validate a configuration file.

```bash
pulsekeeper config validate [options]
```

### `pulsekeeper config init`
Create an example configuration file.

```bash
pulsekeeper config init [options]

Options:
  -o, --output <path>  Output path (default: ./pulsekeeper.config.json)
  -f, --force          Overwrite existing file
```

### `pulsekeeper activity <service>`
Record user activity for a service (for webhook integration).

```bash
pulsekeeper activity my-api
```

---

## ⚙️ Configuration Reference

### Global Settings

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `monthlyBudgetHours` | number | 700 | Monthly hour cap (max 750) |
| `warningThresholds` | number[] | [0.8, 0.9] | Usage % to trigger warnings |
| `killSwitch` | boolean | false | Emergency stop all pings |
| `defaultWarmIntervalMinutes.min` | number | 10 | Minimum ping interval |
| `defaultWarmIntervalMinutes.max` | number | 14 | Maximum ping interval |
| `dataDir` | string | "./data" | Metrics storage directory |
| `logLevel` | string | "info" | Log verbosity (debug/info/warn/error) |
| `dryRun` | boolean | false | Simulate without requests |

### Service Settings

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `name` | string | required | Unique service identifier |
| `url` | string | required | Health check URL |
| `enabled` | boolean | true | Whether to keep-alive |
| `maxDailyPings` | number | 100 | Max pings per day |
| `activeWindow.start` | string | "09:00" | Active window start (HH:MM) |
| `activeWindow.end` | string | "23:00" | Active window end (HH:MM) |
| `activeWindow.timezone` | string | "UTC" | IANA timezone |
| `inactivityThresholdMinutes` | number | 30 | Sleep after this many minutes of no activity |

### Environment Variables

All global settings can be overridden via environment variables:

```bash
PULSEKEEPER_CONFIG_PATH=./config.json
PULSEKEEPER_KILL_SWITCH=true
PULSEKEEPER_LOG_LEVEL=debug
PULSEKEEPER_DATA_DIR=./metrics
PULSEKEEPER_MONTHLY_BUDGET_HOURS=600
PULSEKEEPER_DRY_RUN=true
```

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Orchestrator                          │
│  Coordinates all modules and manages lifecycle               │
└────────────────────────────┬────────────────────────────────┘
                             │
     ┌───────────────────────┼───────────────────────┐
     │                       │                       │
     ▼                       ▼                       ▼
┌─────────────┐      ┌──────────────┐       ┌─────────────┐
│  Scheduler   │      │   Decision   │       │   Quota     │
│              │─────▶│   Engine     │◀──────│   Guard     │
│ (intervals)  │      │  (evaluate)  │       │  (limits)   │
└──────┬───────┘      └──────────────┘       └──────┬──────┘
       │                     │                      │
       │                     ▼                      │
       │              ┌──────────────┐              │
       └─────────────▶│  HTTP Client │              │
                      │   (ping)     │              │
                      └──────────────┘              │
                             │                      │
                             ▼                      │
                      ┌──────────────┐              │
                      │   Metrics    │◀─────────────┘
                      │    Store     │
                      │   (JSON)     │
                      └──────────────┘
```

### Modules

| Module | Responsibility |
|--------|---------------|
| **Orchestrator** | Lifecycle management, status reporting, graceful shutdown |
| **Scheduler** | Randomized interval timing, task management |
| **Decision Engine** | Evaluates ping decisions with full reasoning |
| **Quota Guard** | Budget enforcement, threshold warnings |
| **HTTP Client** | Minimal HEAD requests with timeout |
| **Metrics Store** | JSON persistence for state tracking |

---

## 🛡️ Ethical Design

PulseKeeper was explicitly designed with ethical constraints as a core feature, not an afterthought.

### Design Principles

1. **Respect Platform Limits**
   - Default monthly budget is 700h, well under Render's 750h free-tier limit
   - Hard enforcement prevents exceeding configured limits

2. **No Traffic Simulation**
   - Only HEAD requests are sent (minimal payload)
   - No fake user sessions, no load generation

3. **Natural Sleep Allowed**
   - Services that haven't had real user traffic are allowed to sleep
   - Activity tracking prevents unnecessary keep-alive

4. **Time-Bounded Operation**
   - Active windows prevent 24/7 pinging
   - Overnight pings are disabled by default

5. **Full Transparency**
   - Every decision is logged with reasoning
   - Dry-run mode for testing without impact
   - No hidden behavior

### Why This Matters

Free-tier platforms like Render provide incredible value to developers. Abusing these tiers:
- Increases costs for the platform
- Risks stricter enforcement for all users
- Violates the spirit of fair usage

PulseKeeper is designed for legitimate use cases where minimizing cold-start latency during **active hours** improves the developer/demo experience, while fully respecting the constraints of free tiers.

---

## 🧪 Development

```bash
# Install dependencies
npm install

# Run in development mode
npm run dev start

# Type check
npm run typecheck

# Lint
npm run lint

# Format
npm run format

# Build for production
npm run build

# Run tests
npm test
```

---

## 📄 License

MIT License - see [LICENSE](LICENSE) for details.

---

## 🤝 Contributing

Contributions are welcome! Please ensure any changes:
1. Maintain ethical design principles
2. Include appropriate tests
3. Update documentation as needed

---

## 📚 Related

- [Render Free Tier Documentation](https://render.com/docs/free)
- [Understanding Cold Starts](https://render.com/docs/native-runtimes#cold-starts)

---

<p align="center">
  Made with 🫀 for the developer community
</p>
