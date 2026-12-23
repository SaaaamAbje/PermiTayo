# PermiTayo Deployment Guide (Vercel + Supabase)

## 1. Prerequisites
- A Supabase project (PostgreSQL with `pgvector` enabled).
- A Google AI Studio API key (`GEMINI_API_KEY`) for Phase 5 OCR/analysis and Phase 6 embeddings/assistant.
- A Vercel project connected to the GitHub repository.

## 2. Database Setup (Supabase)
Apply migrations in order using the Supabase SQL Editor:
- **New empty project:** Run `supabase/setup-all.sql` once.
- **Upgrading an existing project:** Run each unapplied `supabase/phaseN-upgrade.sql` file in order (`phase3-upgrade.sql` through `phase9-upgrade.sql`).

Verify Supabase Auth settings:
- Configure **Site URL** and **Redirect URLs** to include `https://<your-domain>/auth/confirm`.
- Ensure Realtime is enabled for `notifications` and `permit_applications` (included in `phase8-upgrade.sql`).

## 3. Environment Variables (Vercel)
Set these in **Vercel → Project Settings → Environment Variables**:

| Variable | Visibility | Required | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Yes | Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Yes | Supabase `anon` / publishable key |
| `NEXT_PUBLIC_SITE_URL` | Public | Yes | Production URL (e.g. `https://permitayo.vercel.app`) |
| `GEMINI_API_KEY` | **Server-only** | Yes (for AI) | Never prefix with `NEXT_PUBLIC_` |
| `GEMINI_MODEL` | Server-only | No | Defaults to `gemini-2.5-flash` |
| `GEMINI_EMBEDDING_MODEL` | Server-only | No | Defaults to `gemini-embedding-001` |

Leave `SUPABASE_SERVICE_ROLE_KEY` **unset** on Vercel; it is only used locally by `npm run provision:admin`.

## 4. Provision First Administrator
Run once from a trusted local machine with `.env.local` configured:

```bash
npm run provision:admin -- --email admin@example.com --name "System Administrator"
```

## 5. Production Build & Deploy
- Build command: `npm run build`
- Trigger a Vercel deployment after configuring all environment variables.
