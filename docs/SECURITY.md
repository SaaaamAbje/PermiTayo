# PermiTayo Security Architecture

## 1. Authentication & Role-Based Access Control
- **Server-side verification (`src/lib/auth/dal.ts`):** Every Server Component and Server Action calls `getCurrentUser()`, `requireUser()`, or `requireRole()` which validates the session against Supabase Auth (`supabase.auth.getUser()`) and loads `role` and `account_status` directly from `public.profiles`. Client-supplied roles or JWT metadata are never trusted.
- **Public registration lockdown:** Self-registration (`/register`) always assigns `role = 'applicant'` via database signup trigger, regardless of metadata.
- **Inactive/suspended accounts:** `current_app_role()` returns `NULL` when `account_status <> 'active'`, blocking all RLS-protected operations.

## 2. Supabase Row Level Security (RLS) & Storage
- **Minimal grants:** Privileges are revoked from `public`, `anon`, and `authenticated` and granted back at the table/column level.
- **Private Storage buckets:**
  - `permit-documents` (private): Applicants upload only to `{applicant_id}/{application_id}/{requirement_id}/{uuid}.{ext}` when `document_upload_allowed()` returns true. BPLO personnel and assigned department staff read files only for submitted/assigned applications.
  - `knowledge-sources` (private): Restricted exclusively to active `administrator` accounts.
- **Append-only audit & history tables:** `audit_logs`, `application_status_history`, `document_review_history`, `departmental_reviews`, `routing_history`, `ai_messages`, `ai_agent_actions`, `ai_retrieval_logs`, and `knowledge_source_versions` block `UPDATE` and `DELETE` via database triggers.
- **Confidentiality:** `document_extracted_text` is readable only by `bplo_personnel`. `departmental_reviews` (containing `internal_remarks`) is never readable by `applicant` accounts.

## 3. AI, RAG & Agentic Safeguards
- **Server-only credentials:** `GEMINI_API_KEY` is read exclusively on the server and sent via the `x-goog-api-key` header. `SUPABASE_SERVICE_ROLE_KEY` is never imported or used by the Next.js web app (only by `scripts/create-admin.mjs`).
- **Advisory AI only:** Neither Phase 5 document verification nor Phase 6 AI assistant tools can approve, reject, or issue permits, or alter official document statuses.
- **Prompt injection defense:** Document text and knowledge chunks are fenced as untrusted data; tool calls are validated against `TOOL_REGISTRY` and Zod schemas with bounded iterations (`MAX_TOOL_CALLS_PER_RUN = 5`, `AGENT_RUN_TIMEOUT_MS = 45000`).
- **Rate limiting:** `sendAssistantMessageAction` enforces a per-user sliding-window rate limit (`src/lib/security/rate-limit.ts`).

## 4. HTTP & Export Security
- `next.config.ts` sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
- CSV exports neutralize formula-injection prefixes (`=`, `+`, `-`, `@`, tab, CR).
- Notification `action_url` values are constrained at the database and UI layers to internal `/dashboard/...` paths.

## 5. Known Limitations
- In-memory rate limiting (`src/lib/security/rate-limit.ts`) is per serverless instance; for multi-instance strict enforcement, pair with an external store (e.g., Upstash Redis) if needed in production.
- Automated RLS tests run against PGlite; hosted Supabase behavior should be verified after applying migrations.
