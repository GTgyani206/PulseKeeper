# PulseKeeper - Cloudflare Workers Deployment Guide

This document covers deploying and configuring the Cloudflare Workers adaptation of PulseKeeper.

## Overview

PulseKeeper Worker is an ethical keep-alive orchestrator that runs on Cloudflare's edge network using:
- **Cron Triggers** for scheduled execution (every 12 minutes by default)
- **Workers KV** for persistent metrics storage
- **Native fetch** with 5-second timeouts for HEAD pings

## Quick Start

### 1. Install Dependencies

```bash
cd workers
npm install
```

### 2. Create KV Namespace

```bash
# Create the namespace
wrangler kv:namespace create "PK_METRICS"

# Create preview namespace for local dev
wrangler kv:namespace create "PK_METRICS" --preview
```

Copy the namespace IDs to `wrangler.toml`:

```toml
[[kv_namespaces]]
binding = "PK_METRICS"
id = "YOUR_NAMESPACE_ID"
preview_id = "YOUR_PREVIEW_NAMESPACE_ID"
```

### 3. Configure Services

Store your service configuration in KV:

```bash
# Create config JSON
cat > config.json << 'EOF'
{
  "global": {
    "monthlyBudgetHours": 700,
    "killSwitch": false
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
        "timezone": "America/New_York"
      },
      "inactivityThresholdMinutes": 30
    }
  ]
}
EOF

# Upload to KV
wrangler kv:key put --namespace-id=YOUR_NAMESPACE_ID "pulsekeeper:config" --path=config.json
```

### 4. Deploy

```bash
wrangler deploy
```

### 5. View Logs

```bash
wrangler tail
```

---

## Local Development

### Test Scheduled Handler

```bash
# Start dev server with scheduled trigger support
npm run dev:scheduled

# In another terminal, trigger the cron manually
curl "http://localhost:8787/__scheduled?cron=*/12+*+*+*+*"
```

### Dry Run Mode

Set environment variable to test without making actual requests:

```bash
# In wrangler.toml
[vars]
DRY_RUN = "true"
```

Or via command line:
```bash
wrangler dev --var DRY_RUN:true
```

---

## Configuration Reference

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DRY_RUN` | `false` | Simulate decisions without HTTP requests |
| `LOG_LEVEL` | `info` | Logging verbosity: debug, info, warn, error |
| `DEFAULT_MONTHLY_BUDGET_HOURS` | `700` | Monthly hour limit (max 750) |
| `ESTIMATED_MINUTES_PER_PING` | `12` | Minutes each ping keeps service warm |

### Cron Schedule

Edit in `wrangler.toml`:

```toml
[triggers]
crons = ["*/12 * * * *"]  # Every 12 minutes
```

**Important**: 12-minute intervals help reduce synchronized request spikes across deployments. Avoid using exactly 10 or 15 minutes.

---

## KV Schema

### Per-Service Metrics
Key: `service:{name}:metrics`

```json
{
  "lastPingTs": "2026-01-02T10:00:00Z",
  "lastUserActivityTs": null,
  "dailyPingCount": 5,
  "dailyPingDate": "2026-01-02",
  "monthlyEstimatedMinutes": 60,
  "monthStartDate": "2026-01-01",
  "lastUpdated": "2026-01-02T10:05:00Z"
}
```

### Global Metrics
Key: `pulsekeeper:global`

```json
{
  "currentMonth": "2026-01",
  "monthlyBudgetHours": 700,
  "killSwitch": false,
  "warningsEmitted": [],
  "lastUpdated": "2026-01-02T10:00:00Z"
}
```

---

## KV Caveats & Durable Objects

### KV Limitations

- **Eventually consistent**: Reads may return stale data briefly after writes
- **Write throughput**: ~1 write/second per key (don't hot-write)
- **Best practice**: Write only when state actually changes

### When to Use Durable Objects

If you need:
- Atomic read-modify-write operations
- Strong consistency guarantees
- Coordination across concurrent requests

Uncomment the Durable Objects bindings in `wrangler.toml` and implement the adapter (see `kv-store.ts` for migration hooks).

---

## Differences from Node.js Version

| Aspect | Node.js | Cloudflare Workers |
|--------|---------|-------------------|
| **Execution** | Long-running daemon | Cron-triggered (stateless) |
| **Storage** | JSON file (fs) | Workers KV |
| **Scheduling** | Internal setInterval | Cron Triggers |
| **Config** | File + dotenv | KV + env bindings |
| **Logging** | Pino (structured) | console.log (Workers dashboard) |
| **HTTP** | node-fetch | Native fetch |

---

## HTTP Endpoints

The worker also exposes HTTP endpoints for debugging:

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check |
| `/status` | GET | Configuration overview |
| `/trigger` | GET | Manually trigger a run |

---

## Security

1. **Secrets**: Use `wrangler secret put` for sensitive values
2. **URL Sanitization**: Query params are redacted in logs
3. **Authentication**: Add auth to `/trigger` endpoint in production

---

## Cloudflare Free Tier Limits

Stay aware of these limits:
- **Worker requests**: 100,000/day
- **KV reads**: 100,000/day
- **KV writes**: 1,000/day
- **CPU time**: 10ms/invocation

With 12-minute intervals and 5 services:
- ~120 invocations/day × 5 services = 600 pings/day ✓
- KV writes: ~5 per run × 120 = 600/day ✓

---

## Troubleshooting

### Worker Not Triggering

1. Check cron syntax in `wrangler.toml`
2. Verify deployment: `wrangler whoami` and `wrangler deployments list`
3. Check logs: `wrangler tail`

### KV Not Persisting

1. Verify namespace ID in `wrangler.toml`
2. Check for write errors in logs
3. Remember: KV is eventually consistent

### Decision Always Skipping

1. Check service `enabled` flag
2. Verify `activeWindow` timezone
3. Check `killSwitch` in global metrics
