-- Permitayo, Phase 6: Municipal Knowledge Base, RAG (pgvector), and Agentic AI (schema).
-- Tables: knowledge_sources, knowledge_source_versions, knowledge_chunks,
--         ai_conversations, ai_messages, ai_agent_runs, ai_agent_actions, ai_retrieval_logs.
-- Storage: private bucket 'knowledge-sources' for uploaded PDF/TXT/Markdown files.
-- Security (grants, RLS, triggers, RPCs) is in the next migration.

-- Enable pgvector for semantic similarity search on knowledge chunks.
create extension if not exists vector;

-- ---------------------------------------------------------------------------
-- Storage bucket for municipal knowledge source files (private)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'knowledge-sources',
  'knowledge-sources',
  false,
  10485760,
  array['application/pdf', 'text/plain', 'text/markdown']
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- knowledge_sources: approved municipal documents & articles
-- ---------------------------------------------------------------------------
create table public.knowledge_sources (
  id uuid primary key default gen_random_uuid(),
  title text not null
    constraint knowledge_sources_title_length check (char_length(btrim(title)) between 3 and 200),
  description text
    constraint knowledge_sources_description_length check (description is null or char_length(description) <= 2000),
  source_type text not null
    constraint knowledge_sources_type_allowed check (
      source_type in (
        'pdf',
        'txt',
        'markdown',
        'article',
        'procedure',
        'requirement_reference',
        'citizens_charter',
        'faq',
        'policy'
      )
    ),
  category text not null default 'other'
    constraint knowledge_sources_category_allowed check (
      category in (
        'business_permits',
        'requirements',
        'application_procedures',
        'fees_and_payments',
        'municipal_policies',
        'faq',
        'citizens_charter',
        'other'
      )
    ),
  source_filename text
    constraint knowledge_sources_filename_length check (source_filename is null or char_length(source_filename) <= 255),
  storage_path text unique,
  content_reference text
    constraint knowledge_sources_reference_length check (content_reference is null or char_length(content_reference) <= 500),
  -- Raw text for manual articles or extracted preview; kept out of public applicant queries.
  raw_content text
    constraint knowledge_sources_raw_content_length check (raw_content is null or char_length(raw_content) <= 200000),
  version integer not null default 1
    constraint knowledge_sources_version_positive check (version >= 1),
  status text not null default 'draft'
    constraint knowledge_sources_status_allowed check (
      status in ('draft', 'processing', 'pending_approval', 'published', 'archived', 'processing_failed')
    ),
  processing_error text
    constraint knowledge_sources_error_length check (processing_error is null or char_length(processing_error) <= 1000),
  chunk_count integer not null default 0
    constraint knowledge_sources_chunk_count_nonneg check (chunk_count >= 0),
  embedding_model text
    constraint knowledge_sources_embedding_model_length check (embedding_model is null or char_length(embedding_model) <= 100),
  created_by uuid references public.profiles (id) on delete set null,
  approved_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

create index knowledge_sources_status_idx on public.knowledge_sources (status, category);
create index knowledge_sources_updated_idx on public.knowledge_sources (updated_at desc);

create trigger knowledge_sources_set_updated_at
  before update on public.knowledge_sources
  for each row execute function public.set_updated_at();

comment on table public.knowledge_sources is
  'Municipal knowledge documents and articles. Only status = published sources may be retrieved for applicant AI responses.';

-- ---------------------------------------------------------------------------
-- knowledge_source_versions: version history snapshots
-- ---------------------------------------------------------------------------
create table public.knowledge_source_versions (
  id uuid primary key default gen_random_uuid(),
  knowledge_source_id uuid not null references public.knowledge_sources (id) on delete cascade,
  version integer not null
    constraint knowledge_source_versions_positive check (version >= 1),
  title text not null,
  description text,
  source_type text not null,
  category text not null,
  source_filename text,
  content_reference text,
  status text not null,
  chunk_count integer not null default 0,
  changed_by uuid references public.profiles (id) on delete set null,
  change_summary text,
  created_at timestamptz not null default now(),
  constraint knowledge_source_versions_key unique (knowledge_source_id, version)
);

create index knowledge_source_versions_source_idx on public.knowledge_source_versions (knowledge_source_id, version desc);

-- ---------------------------------------------------------------------------
-- knowledge_chunks: processed text chunks and 768-dim embeddings
-- ---------------------------------------------------------------------------
create table public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  knowledge_source_id uuid not null references public.knowledge_sources (id) on delete cascade,
  chunk_index integer not null
    constraint knowledge_chunks_index_nonneg check (chunk_index >= 0),
  content text not null
    constraint knowledge_chunks_content_length check (char_length(btrim(content)) between 1 and 10000),
  embedding vector(768),
  page_number integer
    constraint knowledge_chunks_page_positive check (page_number is null or page_number >= 1),
  section_heading text
    constraint knowledge_chunks_heading_length check (section_heading is null or char_length(section_heading) <= 300),
  metadata jsonb not null default '{}'::jsonb
    constraint knowledge_chunks_metadata_object check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  constraint knowledge_chunks_source_index_key unique (knowledge_source_id, chunk_index)
);

create index knowledge_chunks_source_idx on public.knowledge_chunks (knowledge_source_id, chunk_index);
create index knowledge_chunks_embedding_hnsw_idx
  on public.knowledge_chunks using hnsw (embedding vector_cosine_ops);

comment on table public.knowledge_chunks is
  'Processed text chunks and embeddings for knowledge_sources. Searched via match_knowledge_chunks() restricted to published sources.';

-- ---------------------------------------------------------------------------
-- ai_conversations & ai_messages
-- ---------------------------------------------------------------------------
create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  conversation_title text not null default 'New conversation'
    constraint ai_conversations_title_length check (char_length(btrim(conversation_title)) between 1 and 200),
  conversation_status text not null default 'active'
    constraint ai_conversations_status_allowed check (conversation_status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index ai_conversations_user_idx on public.ai_conversations (user_id, updated_at desc);

create trigger ai_conversations_set_updated_at
  before update on public.ai_conversations
  for each row execute function public.set_updated_at();

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  role text not null
    constraint ai_messages_role_allowed check (role in ('user', 'assistant', 'system')),
  content text not null
    constraint ai_messages_content_length check (char_length(btrim(content)) between 1 and 40000),
  message_metadata jsonb not null default '{}'::jsonb
    constraint ai_messages_metadata_object check (jsonb_typeof(message_metadata) = 'object'),
  created_at timestamptz not null default now()
);

create index ai_messages_conversation_idx on public.ai_messages (conversation_id, created_at asc);

-- ---------------------------------------------------------------------------
-- ai_agent_runs, ai_agent_actions, ai_retrieval_logs (audit & monitoring)
-- ---------------------------------------------------------------------------
create table public.ai_agent_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid references public.ai_conversations (id) on delete set null,
  run_status text not null default 'running'
    constraint ai_agent_runs_status_allowed check (run_status in ('running', 'completed', 'failed', 'timed_out')),
  provider text not null
    constraint ai_agent_runs_provider_length check (char_length(btrim(provider)) between 1 and 60),
  model text not null
    constraint ai_agent_runs_model_length check (char_length(btrim(model)) between 1 and 100),
  tool_calls_count integer not null default 0
    constraint ai_agent_runs_tool_count_nonneg check (tool_calls_count >= 0),
  execution_metadata jsonb not null default '{}'::jsonb
    constraint ai_agent_runs_metadata_object check (jsonb_typeof(execution_metadata) = 'object'),
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create index ai_agent_runs_started_idx on public.ai_agent_runs (started_at desc);
create index ai_agent_runs_status_idx on public.ai_agent_runs (run_status, started_at desc);
create index ai_agent_runs_user_idx on public.ai_agent_runs (user_id, started_at desc);

create table public.ai_agent_actions (
  id uuid primary key default gen_random_uuid(),
  agent_run_id uuid not null references public.ai_agent_runs (id) on delete cascade,
  tool_name text not null
    constraint ai_agent_actions_tool_length check (char_length(btrim(tool_name)) between 1 and 100),
  input_metadata jsonb not null default '{}'::jsonb
    constraint ai_agent_actions_input_object check (jsonb_typeof(input_metadata) = 'object'),
  output_metadata jsonb not null default '{}'::jsonb
    constraint ai_agent_actions_output_object check (jsonb_typeof(output_metadata) = 'object'),
  execution_status text not null
    constraint ai_agent_actions_status_allowed check (execution_status in ('succeeded', 'failed', 'denied')),
  error_message text
    constraint ai_agent_actions_error_length check (error_message is null or char_length(error_message) <= 1000),
  created_at timestamptz not null default now()
);

create index ai_agent_actions_run_idx on public.ai_agent_actions (agent_run_id, created_at asc);
create index ai_agent_actions_tool_idx on public.ai_agent_actions (tool_name, execution_status);

create table public.ai_retrieval_logs (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.ai_conversations (id) on delete set null,
  message_id uuid references public.ai_messages (id) on delete set null,
  retrieved_chunk_ids uuid[] not null default '{}'::uuid[],
  retrieval_metadata jsonb not null default '{}'::jsonb
    constraint ai_retrieval_logs_metadata_object check (jsonb_typeof(retrieval_metadata) = 'object'),
  created_at timestamptz not null default now()
);

create index ai_retrieval_logs_created_idx on public.ai_retrieval_logs (created_at desc);
create index ai_retrieval_logs_conversation_idx on public.ai_retrieval_logs (conversation_id, created_at desc);
