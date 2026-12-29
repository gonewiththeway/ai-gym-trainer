# RUNBOOK

Exact build, test, and verification commands for `ai-gym-trainer`.

## Prerequisites

- Node.js 20+ and npm

## Setup (100% Local Model & WASM Assets)

```bash
npm install
npm run setup:assets
```

## Development Server

```bash
npm run dev
```

## Typecheck, Unit Tests & Production Build

```bash
npm run typecheck
npm test
npm run build
```
