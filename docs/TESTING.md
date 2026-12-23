# PermiTayo Testing Guide

## Automated Test Suites

Run the full automated test suite:

```bash
npm test
```

Individual test commands:
- `npm run test:validation` — Zod schemas, input normalization, PostgREST filter-injection guards, file-signature checks (`tests/validation.test.mjs`)
- `npm run test:verification` — Phase 5 PDF/OCR extraction, deterministic rules, prompt-injection fencing, Gemini client parsing (`tests/verification.test.mjs`)
- `npm run test:phase6` — Knowledge chunker, file detection, 8-tool registry authorization, system prompt grounding, Gemini embedding/chat clients (`tests/phase6.test.mjs`)
- `npm run test:phase7` — Departmental routing rule evaluator and review/decision Zod schemas (`tests/phase7.test.mjs`)
- `npm run test:phase8` — Workflow stage progress calculation, safe notification URL validation, preference schemas (`tests/phase8.test.mjs`)
- `npm run test:phase9` — Summary metrics, chart series, internal vs. external department performance, calendar-day processing times, CSV formula escaping, PDF generation (`tests/phase9.test.mjs`)
- `npm run test:phase10` — Rate limiter, secret hygiene scan (`src/`), security headers check (`tests/phase10.test.mjs`)
- `npm run test:db` — Full SQL migrations and RLS/RPC enforcement tests on PGlite (`supabase/tests/rls.test.mjs`)

## Static Analysis & Build

```bash
npm run typecheck
npm run lint
npm run build
```

## Notes on Test Environment
- `test:verification` and `test:phase6` use mock/fake AI HTTP handlers so they run deterministically offline without consuming Gemini quota.
- `test:db` runs all 18 SQL migrations against PGlite with a `double precision[]` cosine-distance shim for `pgvector`. Live hosted Supabase `pgvector`, Storage, and Realtime WebSockets should be verified manually after applying migrations.
