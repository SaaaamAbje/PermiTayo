-- Permitayo, Phase 6: security, RLS, functions and audit for Knowledge Base & Agentic AI.

-- ---------------------------------------------------------------------------
-- Storage RLS for 'knowledge-sources' (administrators only)
-- ---------------------------------------------------------------------------
create policy "Administrators upload knowledge sources"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'knowledge-sources'
    and (select public.is_admin())
  );

create policy "Administrators read knowledge sources"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'knowledge-sources'
    and (select public.is_admin())
  );

create policy "Administrators delete knowledge sources"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'knowledge-sources'
    and (select public.is_admin())
  );

-- ---------------------------------------------------------------------------
-- Privileges: revoke everything, grant back minimally
-- ---------------------------------------------------------------------------
revoke all on public.knowledge_sources from public, anon, authenticated;
revoke all on public.knowledge_source_versions from public, anon, authenticated;
revoke all on public.knowledge_chunks from public, anon, authenticated;
revoke all on public.ai_conversations from public, anon, authenticated;
revoke all on public.ai_messages from public, anon, authenticated;
revoke all on public.ai_agent_runs from public, anon, authenticated;
revoke all on public.ai_agent_actions from public, anon, authenticated;
revoke all on public.ai_retrieval_logs from public, anon, authenticated;

grant select on public.knowledge_sources to authenticated;
grant select on public.knowledge_source_versions to authenticated;
grant select on public.knowledge_chunks to authenticated;

grant select, insert on public.ai_conversations to authenticated;
grant update (conversation_title, conversation_status) on public.ai_conversations to authenticated;
grant select, insert on public.ai_messages to authenticated;

grant select on public.ai_agent_runs to authenticated;
grant select on public.ai_agent_actions to authenticated;
grant select on public.ai_retrieval_logs to authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS on all Phase 6 tables
-- ---------------------------------------------------------------------------
alter table public.knowledge_sources enable row level security;
alter table public.knowledge_source_versions enable row level security;
alter table public.knowledge_chunks enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_agent_runs enable row level security;
alter table public.ai_agent_actions enable row level security;
alter table public.ai_retrieval_logs enable row level security;

-- ---------------------------------------------------------------------------
-- RLS Policies
-- ---------------------------------------------------------------------------

-- knowledge_sources: admins see all; active authenticated users see ONLY published.
create policy "Admins read all knowledge sources"
  on public.knowledge_sources for select to authenticated
  using ((select public.is_admin()));

create policy "Authenticated users read published knowledge sources"
  on public.knowledge_sources for select to authenticated
  using (
    status = 'published'
    and (select public.current_app_role()) is not null
  );

-- knowledge_source_versions: admins only
create policy "Admins read knowledge source versions"
  on public.knowledge_source_versions for select to authenticated
  using ((select public.is_admin()));

-- knowledge_chunks: admins only (applicants use match_knowledge_chunks RPC)
create policy "Admins read knowledge chunks"
  on public.knowledge_chunks for select to authenticated
  using ((select public.is_admin()));

-- ai_conversations: strictly owner-only
create policy "Users read own AI conversations"
  on public.ai_conversations for select to authenticated
  using (
    user_id = (select auth.uid())
    and (select public.current_app_role()) is not null
  );

create policy "Users create own AI conversations"
  on public.ai_conversations for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select public.current_app_role()) is not null
  );

create policy "Users update own AI conversations"
  on public.ai_conversations for update to authenticated
  using (
    user_id = (select auth.uid())
    and (select public.current_app_role()) is not null
  )
  with check (
    user_id = (select auth.uid())
    and (select public.current_app_role()) is not null
  );

-- ai_messages: strictly owner-only via conversation ownership
create policy "Users read own AI messages"
  on public.ai_messages for select to authenticated
  using (
    exists (
      select 1 from public.ai_conversations c
      where c.id = conversation_id
        and c.user_id = (select auth.uid())
    )
    and (select public.current_app_role()) is not null
  );

create policy "Users insert own AI messages"
  on public.ai_messages for insert to authenticated
  with check (
    exists (
      select 1 from public.ai_conversations c
      where c.id = conversation_id
        and c.user_id = (select auth.uid())
    )
    and (select public.current_app_role()) is not null
  );

-- ai_agent_runs, ai_agent_actions, ai_retrieval_logs: admins read-only
create policy "Admins read AI agent runs"
  on public.ai_agent_runs for select to authenticated
  using ((select public.is_admin()));

create policy "Admins read AI agent actions"
  on public.ai_agent_actions for select to authenticated
  using ((select public.is_admin()));

create policy "Admins read AI retrieval logs"
  on public.ai_retrieval_logs for select to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Append-only / immutability guards on audit & history tables
-- ---------------------------------------------------------------------------
create or replace function public.guard_append_only_ai_record()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Historical AI records cannot be modified or deleted.' using errcode = '42501';
end;
$$;

create trigger ai_messages_append_only
  before update or delete on public.ai_messages
  for each row execute function public.guard_append_only_ai_record();

create trigger ai_agent_actions_append_only
  before update or delete on public.ai_agent_actions
  for each row execute function public.guard_append_only_ai_record();

create trigger ai_retrieval_logs_append_only
  before update or delete on public.ai_retrieval_logs
  for each row execute function public.guard_append_only_ai_record();

create trigger knowledge_source_versions_append_only
  before update or delete on public.knowledge_source_versions
  for each row execute function public.guard_append_only_ai_record();

create trigger ai_agent_runs_no_delete
  before delete on public.ai_agent_runs
  for each row execute function public.guard_append_only_ai_record();

-- ---------------------------------------------------------------------------
-- Knowledge Base RPCs (administrators only)
-- ---------------------------------------------------------------------------
create or replace function public.create_knowledge_source(
  p_title text,
  p_description text,
  p_source_type text,
  p_category text,
  p_source_filename text default null,
  p_storage_path text default null,
  p_content_reference text default null,
  p_raw_content text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_id uuid;
begin
  if v_actor is null or not public.is_admin() then
    raise exception 'Only administrators can create knowledge sources.' using errcode = '42501';
  end if;

  insert into public.knowledge_sources (
    title, description, source_type, category,
    source_filename, storage_path, content_reference, raw_content,
    status, created_by
  )
  values (
    btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''),
    p_source_type, p_category,
    nullif(btrim(coalesce(p_source_filename, '')), ''),
    nullif(btrim(coalesce(p_storage_path, '')), ''),
    nullif(btrim(coalesce(p_content_reference, '')), ''),
    p_raw_content,
    'draft', v_actor
  )
  returning id into v_id;

  perform public.write_audit_log(
    v_actor, 'knowledge.created', 'knowledge_source', v_id,
    'Created knowledge source: ' || btrim(p_title) || '.'
  );
  return v_id;
end;
$$;

create or replace function public.update_knowledge_source(
  p_source_id uuid,
  p_title text,
  p_description text,
  p_category text,
  p_content_reference text default null,
  p_raw_content text default null,
  p_source_filename text default null,
  p_storage_path text default null,
  p_bump_version boolean default false,
  p_change_summary text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_row public.knowledge_sources%rowtype;
  v_new_version integer;
begin
  if v_actor is null or not public.is_admin() then
    raise exception 'Only administrators can update knowledge sources.' using errcode = '42501';
  end if;

  select * into v_row from public.knowledge_sources where id = p_source_id for update;
  if not found then
    raise exception 'Knowledge source not found.' using errcode = 'P0002';
  end if;

  v_new_version := v_row.version;
  if p_bump_version then
    insert into public.knowledge_source_versions (
      knowledge_source_id, version, title, description, source_type, category,
      source_filename, content_reference, status, chunk_count, changed_by, change_summary
    )
    values (
      v_row.id, v_row.version, v_row.title, v_row.description, v_row.source_type, v_row.category,
      v_row.source_filename, v_row.content_reference, v_row.status, v_row.chunk_count,
      v_actor, coalesce(nullif(btrim(coalesce(p_change_summary, '')), ''), 'Updated source content')
    )
    on conflict (knowledge_source_id, version) do nothing;
    v_new_version := v_row.version + 1;
  end if;

  update public.knowledge_sources
  set
    title = btrim(p_title),
    description = nullif(btrim(coalesce(p_description, '')), ''),
    category = p_category,
    content_reference = nullif(btrim(coalesce(p_content_reference, '')), ''),
    raw_content = coalesce(p_raw_content, raw_content),
    source_filename = coalesce(nullif(btrim(coalesce(p_source_filename, '')), ''), source_filename),
    storage_path = coalesce(nullif(btrim(coalesce(p_storage_path, '')), ''), storage_path),
    version = v_new_version,
    status = case when p_bump_version or p_raw_content is distinct from v_row.raw_content or p_storage_path is not null then 'draft' else status end,
    processing_error = case when p_bump_version or p_raw_content is distinct from v_row.raw_content or p_storage_path is not null then null else processing_error end
  where id = p_source_id;

  perform public.write_audit_log(
    v_actor, 'knowledge.updated', 'knowledge_source', p_source_id,
    'Updated knowledge source: ' || btrim(p_title) || ' (v' || v_new_version || ').'
  );
end;
$$;

create or replace function public.start_knowledge_source_processing(p_source_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_row public.knowledge_sources%rowtype;
begin
  if v_actor is null or not public.is_admin() then
    raise exception 'Only administrators can process knowledge sources.' using errcode = '42501';
  end if;
  select * into v_row from public.knowledge_sources where id = p_source_id for update;
  if not found then
    raise exception 'Knowledge source not found.' using errcode = 'P0002';
  end if;

  update public.knowledge_sources
  set status = 'processing', processing_error = null
  where id = p_source_id;
end;
$$;

create or replace function public.save_knowledge_source_chunks(
  p_source_id uuid,
  p_chunks jsonb,
  p_embedding_model text,
  p_extracted_text text default null
)
returns integer
language plpgsql
security definer
set search_path = 'public, extensions'
as $$
declare
  v_actor uuid := (select auth.uid());
  v_row public.knowledge_sources%rowtype;
  v_count integer := 0;
  v_item jsonb;
  v_vec_text text;
begin
  if v_actor is null or not public.is_admin() then
    raise exception 'Only administrators can save knowledge chunks.' using errcode = '42501';
  end if;
  select * into v_row from public.knowledge_sources where id = p_source_id for update;
  if not found then
    raise exception 'Knowledge source not found.' using errcode = 'P0002';
  end if;
  if p_chunks is null or jsonb_typeof(p_chunks) <> 'array' or jsonb_array_length(p_chunks) = 0 then
    raise exception 'At least one chunk is required.' using errcode = '22023';
  end if;

  delete from public.knowledge_chunks where knowledge_source_id = p_source_id;

  for v_item in select * from jsonb_array_elements(p_chunks)
  loop
    v_vec_text := v_item ->> 'embedding';
    insert into public.knowledge_chunks (
      knowledge_source_id, chunk_index, content, embedding, page_number, section_heading, metadata
    )
    values (
      p_source_id,
      (v_item ->> 'chunk_index')::integer,
      v_item ->> 'content',
      case when v_vec_text is not null and v_vec_text <> '' then v_vec_text::vector(768) else null end,
      nullif(v_item ->> 'page_number', '')::integer,
      nullif(v_item ->> 'section_heading', ''),
      coalesce(v_item -> 'metadata', '{}'::jsonb)
    );
    v_count := v_count + 1;
  end loop;

  update public.knowledge_sources
  set
    status = 'pending_approval',
    chunk_count = v_count,
    embedding_model = p_embedding_model,
    raw_content = coalesce(p_extracted_text, raw_content),
    processing_error = null
  where id = p_source_id;

  perform public.write_audit_log(
    v_actor, 'knowledge.processed', 'knowledge_source', p_source_id,
    'Processed knowledge source into ' || v_count || ' chunks.'
  );
  return v_count;
end;
$$;

create or replace function public.fail_knowledge_source_processing(p_source_id uuid, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or not public.is_admin() then
    raise exception 'Only administrators can update processing status.' using errcode = '42501';
  end if;
  update public.knowledge_sources
  set status = 'processing_failed', processing_error = left(coalesce(p_error, 'Processing failed.'), 1000)
  where id = p_source_id;

  perform public.write_audit_log(
    v_actor, 'knowledge.processing_failed', 'knowledge_source', p_source_id,
    'Knowledge source processing failed: ' || left(coalesce(p_error, 'Unknown error'), 200)
  );
end;
$$;

create or replace function public.publish_knowledge_source(p_source_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_row public.knowledge_sources%rowtype;
begin
  if v_actor is null or not public.is_admin() then
    raise exception 'Only administrators can publish knowledge sources.' using errcode = '42501';
  end if;
  select * into v_row from public.knowledge_sources where id = p_source_id for update;
  if not found then
    raise exception 'Knowledge source not found.' using errcode = 'P0002';
  end if;
  if v_row.chunk_count <= 0 then
    raise exception 'Process the knowledge source into chunks before publishing.' using errcode = '22023';
  end if;
  if v_row.status not in ('pending_approval', 'draft', 'archived') then
    raise exception 'This knowledge source cannot be published from its current status.' using errcode = '22023';
  end if;

  update public.knowledge_sources
  set status = 'published', approved_by = v_actor, published_at = now()
  where id = p_source_id;

  insert into public.knowledge_source_versions (
    knowledge_source_id, version, title, description, source_type, category,
    source_filename, content_reference, status, chunk_count, changed_by, change_summary
  )
  values (
    v_row.id, v_row.version, v_row.title, v_row.description, v_row.source_type, v_row.category,
    v_row.source_filename, v_row.content_reference, 'published', v_row.chunk_count,
    v_actor, 'Published v' || v_row.version
  )
  on conflict (knowledge_source_id, version) do update set status = 'published', changed_by = v_actor;

  perform public.write_audit_log(
    v_actor, 'knowledge.published', 'knowledge_source', p_source_id,
    'Published knowledge source: ' || v_row.title || ' (v' || v_row.version || ').'
  );
end;
$$;

create or replace function public.archive_knowledge_source(p_source_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_row public.knowledge_sources%rowtype;
begin
  if v_actor is null or not public.is_admin() then
    raise exception 'Only administrators can archive knowledge sources.' using errcode = '42501';
  end if;
  select * into v_row from public.knowledge_sources where id = p_source_id for update;
  if not found then
    raise exception 'Knowledge source not found.' using errcode = 'P0002';
  end if;

  update public.knowledge_sources
  set status = 'archived'
  where id = p_source_id;

  perform public.write_audit_log(
    v_actor, 'knowledge.archived', 'knowledge_source', p_source_id,
    'Archived knowledge source: ' || v_row.title || '.'
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Semantic retrieval RPC: strictly published sources only
-- ---------------------------------------------------------------------------
create or replace function public.match_knowledge_chunks(
  p_query_embedding vector(768),
  p_match_threshold double precision default 0.50,
  p_match_count integer default 5,
  p_category text default null
)
returns table (
  chunk_id uuid,
  knowledge_source_id uuid,
  source_title text,
  source_category text,
  source_type text,
  source_version integer,
  content_reference text,
  chunk_index integer,
  content text,
  page_number integer,
  section_heading text,
  similarity double precision
)
language sql
stable
security definer
set search_path = 'public, extensions'
as $$
  select
    kc.id as chunk_id,
    ks.id as knowledge_source_id,
    ks.title as source_title,
    ks.category as source_category,
    ks.source_type as source_type,
    ks.version as source_version,
    ks.content_reference,
    kc.chunk_index,
    kc.content,
    kc.page_number,
    kc.section_heading,
    (1.0 - (kc.embedding <=> p_query_embedding))::double precision as similarity
  from public.knowledge_chunks kc
  join public.knowledge_sources ks on ks.id = kc.knowledge_source_id
  where public.current_app_role() is not null
    and ks.status = 'published'
    and kc.embedding is not null
    and (p_category is null or ks.category = p_category)
    and (1.0 - (kc.embedding <=> p_query_embedding)) >= p_match_threshold
  order by kc.embedding <=> p_query_embedding asc
  limit least(greatest(coalesce(p_match_count, 5), 1), 15)
$$;

-- ---------------------------------------------------------------------------
-- AI Agent Execution & Retrieval Logging RPCs (server-side under user session)
-- ---------------------------------------------------------------------------
create or replace function public.start_ai_agent_run(
  p_conversation_id uuid,
  p_provider text,
  p_model text,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_id uuid;
begin
  if v_actor is null or public.current_app_role() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_conversation_id is not null and not exists (
    select 1 from public.ai_conversations c where c.id = p_conversation_id and c.user_id = v_actor
  ) then
    raise exception 'Conversation not found.' using errcode = '42501';
  end if;

  insert into public.ai_agent_runs (user_id, conversation_id, run_status, provider, model, execution_metadata)
  values (v_actor, p_conversation_id, 'running', p_provider, p_model, coalesce(p_metadata, '{}'::jsonb))
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.log_ai_agent_action(
  p_run_id uuid,
  p_tool_name text,
  p_input jsonb,
  p_output jsonb,
  p_status text,
  p_error text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_id uuid;
begin
  if v_actor is null or not exists (
    select 1 from public.ai_agent_runs r where r.id = p_run_id and r.user_id = v_actor
  ) then
    raise exception 'Agent run not found.' using errcode = '42501';
  end if;

  insert into public.ai_agent_actions (agent_run_id, tool_name, input_metadata, output_metadata, execution_status, error_message)
  values (p_run_id, p_tool_name, coalesce(p_input, '{}'::jsonb), coalesce(p_output, '{}'::jsonb), p_status, left(p_error, 1000))
  returning id into v_id;

  update public.ai_agent_runs
  set tool_calls_count = tool_calls_count + 1
  where id = p_run_id;

  return v_id;
end;
$$;

create or replace function public.complete_ai_agent_run(
  p_run_id uuid,
  p_status text,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or not exists (
    select 1 from public.ai_agent_runs r where r.id = p_run_id and r.user_id = v_actor
  ) then
    raise exception 'Agent run not found.' using errcode = '42501';
  end if;

  update public.ai_agent_runs
  set
    run_status = p_status,
    execution_metadata = execution_metadata || coalesce(p_metadata, '{}'::jsonb),
    completed_at = now()
  where id = p_run_id;
end;
$$;

create or replace function public.log_ai_retrieval(
  p_conversation_id uuid,
  p_message_id uuid,
  p_chunk_ids uuid[],
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_id uuid;
begin
  if v_actor is null or public.current_app_role() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_conversation_id is not null and not exists (
    select 1 from public.ai_conversations c where c.id = p_conversation_id and c.user_id = v_actor
  ) then
    raise exception 'Conversation not found.' using errcode = '42501';
  end if;

  insert into public.ai_retrieval_logs (conversation_id, message_id, retrieved_chunk_ids, retrieval_metadata)
  values (p_conversation_id, p_message_id, coalesce(p_chunk_ids, '{}'::uuid[]), coalesce(p_metadata, '{}'::jsonb))
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants for RPCs
-- ---------------------------------------------------------------------------
revoke all on function public.create_knowledge_source(text, text, text, text, text, text, text, text) from public, anon;
revoke all on function public.update_knowledge_source(uuid, text, text, text, text, text, text, text, boolean, text) from public, anon;
revoke all on function public.start_knowledge_source_processing(uuid) from public, anon;
revoke all on function public.save_knowledge_source_chunks(uuid, jsonb, text, text) from public, anon;
revoke all on function public.fail_knowledge_source_processing(uuid, text) from public, anon;
revoke all on function public.publish_knowledge_source(uuid) from public, anon;
revoke all on function public.archive_knowledge_source(uuid) from public, anon;
revoke all on function public.match_knowledge_chunks(vector, double precision, integer, text) from public, anon;
revoke all on function public.start_ai_agent_run(uuid, text, text, jsonb) from public, anon;
revoke all on function public.log_ai_agent_action(uuid, text, jsonb, jsonb, text, text) from public, anon;
revoke all on function public.complete_ai_agent_run(uuid, text, jsonb) from public, anon;
revoke all on function public.log_ai_retrieval(uuid, uuid, uuid[], jsonb) from public, anon;

grant execute on function public.create_knowledge_source(text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.update_knowledge_source(uuid, text, text, text, text, text, text, text, boolean, text) to authenticated;
grant execute on function public.start_knowledge_source_processing(uuid) to authenticated;
grant execute on function public.save_knowledge_source_chunks(uuid, jsonb, text, text) to authenticated;
grant execute on function public.fail_knowledge_source_processing(uuid, text) to authenticated;
grant execute on function public.publish_knowledge_source(uuid) to authenticated;
grant execute on function public.archive_knowledge_source(uuid) to authenticated;
grant execute on function public.match_knowledge_chunks(vector, double precision, integer, text) to authenticated;
grant execute on function public.start_ai_agent_run(uuid, text, text, jsonb) to authenticated;
grant execute on function public.log_ai_agent_action(uuid, text, jsonb, jsonb, text, text) to authenticated;
grant execute on function public.complete_ai_agent_run(uuid, text, jsonb) to authenticated;
grant execute on function public.log_ai_retrieval(uuid, uuid, uuid[], jsonb) to authenticated;
