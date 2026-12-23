-- Permitayo, Phase 8: security, RLS, notification generation triggers, RPCs, and Realtime.

-- ---------------------------------------------------------------------------
-- Privileges: revoke everything, grant back minimally
-- ---------------------------------------------------------------------------
revoke all on public.notifications from public, anon, authenticated;
revoke all on public.notification_preferences from public, anon, authenticated;

grant select on public.notifications to authenticated;
grant update (is_read, read_at) on public.notifications to authenticated;

grant select, insert, update on public.notification_preferences to authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS
-- ---------------------------------------------------------------------------
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;

-- ---------------------------------------------------------------------------
-- RLS Policies
-- ---------------------------------------------------------------------------
create policy "Users read own notifications"
  on public.notifications for select to authenticated
  using (
    recipient_user_id = (select auth.uid())
    and (select public.current_app_role()) is not null
  );

create policy "Users update own notifications"
  on public.notifications for update to authenticated
  using (
    recipient_user_id = (select auth.uid())
    and (select public.current_app_role()) is not null
  )
  with check (
    recipient_user_id = (select auth.uid())
    and (select public.current_app_role()) is not null
  );

create policy "Users read own notification preferences"
  on public.notification_preferences for select to authenticated
  using (
    user_id = (select auth.uid())
    and (select public.current_app_role()) is not null
  );

create policy "Users insert own notification preferences"
  on public.notification_preferences for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select public.current_app_role()) is not null
  );

create policy "Users update own notification preferences"
  on public.notification_preferences for update to authenticated
  using (
    user_id = (select auth.uid())
    and (select public.current_app_role()) is not null
  )
  with check (
    user_id = (select auth.uid())
    and (select public.current_app_role()) is not null
  );

-- ---------------------------------------------------------------------------
-- Internal helper: create notification respecting preferences & idempotency
-- ---------------------------------------------------------------------------
create or replace function public.emit_notification(
  p_recipient uuid,
  p_application_id uuid,
  p_type text,
  p_category text,
  p_title text,
  p_message text,
  p_action_url text default null,
  p_dedupe_key text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefs public.notification_preferences%rowtype;
  v_allowed boolean := true;
  v_safe_url text := null;
begin
  if p_recipient is null then
    return;
  end if;

  if p_action_url is not null and p_action_url like '/dashboard/%' and p_action_url not like '%://%' then
    v_safe_url := p_action_url;
  end if;

  -- Respect user preferences for non-critical notifications; account_security is never suppressed.
  if p_type <> 'account_security' then
    select * into v_prefs from public.notification_preferences where user_id = p_recipient;
    if found then
      case p_type
        when 'application_update' then v_allowed := v_prefs.application_status_updates;
        when 'document_verification' then v_allowed := v_prefs.document_verification_updates;
        when 'review_assignment' then v_allowed := v_prefs.review_assignments;
        when 'action_required' then v_allowed := v_prefs.correction_requests;
        when 'deadline_reminder' then v_allowed := v_prefs.deadline_reminders;
        else v_allowed := true;
      end case;
    end if;
  end if;

  if not v_allowed then
    return;
  end if;

  insert into public.notifications (
    recipient_user_id, application_id, notification_type, category,
    title, message, action_url, dedupe_key
  )
  values (
    p_recipient, p_application_id, p_type, p_category,
    left(btrim(p_title), 200),
    left(btrim(p_message), 1000),
    v_safe_url,
    left(p_dedupe_key, 200)
  )
  on conflict (recipient_user_id, dedupe_key) where dedupe_key is not null do nothing;
end;
$$;

-- ---------------------------------------------------------------------------
-- Trigger 1: Application status changes -> Applicant & BPLO notifications
-- ---------------------------------------------------------------------------
create or replace function public.notify_on_application_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref text := coalesce(new.reference_number, 'Draft');
  v_staff record;
  v_is_action boolean;
begin
  if new.application_status is not distinct from old.application_status then
    return new;
  end if;

  v_is_action := new.application_status in ('pending_applicant_action', 'returned_for_correction');

  -- Notify applicant (never expose internal remarks)
  if new.application_status <> 'draft' then
    perform public.emit_notification(
      new.applicant_id,
      new.id,
      case when v_is_action then 'action_required' else 'application_update' end,
      case when v_is_action then 'action_required' else 'application_updates' end,
      case new.application_status
        when 'submitted' then 'Application ' || v_ref || ' submitted'
        when 'approved' then 'Application ' || v_ref || ' approved'
        when 'rejected' then 'Application ' || v_ref || ' decision recorded'
        when 'returned_for_correction' then 'Action required: ' || v_ref || ' returned for correction'
        when 'pending_applicant_action' then 'Action required on ' || v_ref
        else 'Status updated for ' || v_ref
      end,
      'Your permit application ' || v_ref || ' status is now ' || replace(new.application_status, '_', ' ') || '.',
      '/dashboard/applicant/tracking/' || new.id::text,
      'app_status:' || new.id::text || ':' || new.application_status || ':' || extract(epoch from new.updated_at)::bigint::text
    );
  end if;

  -- Notify active BPLO personnel on submission or departmental review completion
  if new.application_status in ('submitted', 'departmental_review_completed') then
    for v_staff in
      select id from public.profiles
      where role = 'bplo_personnel' and account_status = 'active'
    loop
      perform public.emit_notification(
        v_staff.id,
        new.id,
        'application_update',
        'application_updates',
        case when new.application_status = 'submitted'
          then 'New application submitted: ' || v_ref
          else 'Departmental reviews completed: ' || v_ref
        end,
        case when new.application_status = 'submitted'
          then coalesce(new.business_name, 'An applicant') || ' submitted application ' || v_ref || ' for initial BPLO review.'
          else 'All mandatory departmental reviews for ' || v_ref || ' are complete and ready for final BPLO assessment.'
        end,
        case when new.application_status = 'submitted'
          then '/dashboard/bplo/applications/' || new.id::text || '/routing'
          else '/dashboard/bplo/applications/' || new.id::text || '/final-review'
        end,
        'bplo_app:' || new.id::text || ':' || new.application_status
      );
    end loop;
  end if;

  return new;
end;
$$;

create trigger permit_applications_notify_status
  after update on public.permit_applications
  for each row execute function public.notify_on_application_status_change();

-- ---------------------------------------------------------------------------
-- Trigger 2: Document upload/resubmission & review status -> Applicant, BPLO, Dept
-- ---------------------------------------------------------------------------
create or replace function public.notify_on_document_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.permit_applications%rowtype;
  v_ref text;
  v_staff record;
begin
  select * into v_app from public.permit_applications where id = new.application_id;
  if not found or v_app.application_status = 'draft' then
    return new;
  end if;

  v_ref := coalesce(v_app.reference_number, 'Application');

  if tg_op = 'INSERT' and new.submission_version > 1 then
    for v_staff in
      select id from public.profiles where role = 'bplo_personnel' and account_status = 'active'
    loop
      perform public.emit_notification(
        v_staff.id,
        v_app.id,
        'document_verification',
        'application_updates',
        'Document resubmitted for ' || v_ref,
        'An applicant uploaded a new version (v' || new.submission_version || ') of a required document for ' || v_ref || '.',
        '/dashboard/bplo/applications/' || v_app.id::text || '/documents',
        'doc_resub_bplo:' || new.id::text
      );
    end loop;

    for v_staff in
      select distinct dm.profile_id as id
      from public.application_department_assignments ada
      join public.department_members dm on dm.department_id = ada.department_id
      join public.profiles p on p.id = dm.profile_id
      where ada.application_id = v_app.id
        and ada.assignment_status <> 'removed'
        and p.account_status = 'active'
        and (ada.assigned_to is null or ada.assigned_to = dm.profile_id)
    loop
      perform public.emit_notification(
        v_staff.id,
        v_app.id,
        'document_verification',
        'review_assignments',
        'Updated document for ' || v_ref,
        'An updated supporting document was submitted for assigned application ' || v_ref || '.',
        '/dashboard/department/applications/' || v_app.id::text,
        'doc_resub_dept:' || new.id::text || ':' || v_staff.id::text
      );
    end loop;
  end if;

  if tg_op = 'UPDATE' and new.document_status is distinct from old.document_status then
    if new.document_status = 'needs_resubmission' then
      perform public.emit_notification(
        v_app.applicant_id,
        v_app.id,
        'action_required',
        'action_required',
        'Document needs resubmission (' || v_ref || ')',
        'A supporting document for ' || v_ref || ' requires resubmission. Open your application documents to upload a replacement.',
        '/dashboard/applicant/applications/' || v_app.id::text || '/documents',
        'doc_needs_resub:' || new.id::text || ':' || new.updated_at::text
      );
    elsif new.document_status = 'accepted' then
      perform public.emit_notification(
        v_app.applicant_id,
        v_app.id,
        'document_verification',
        'application_updates',
        'Document accepted (' || v_ref || ')',
        'A supporting document for ' || v_ref || ' has been accepted by BPLO personnel.',
        '/dashboard/applicant/tracking/' || v_app.id::text,
        'doc_accepted:' || new.id::text
      );
    end if;
  end if;

  return new;
end;
$$;

create trigger application_documents_notify_change
  after insert or update on public.application_documents
  for each row execute function public.notify_on_document_change();

-- ---------------------------------------------------------------------------
-- Trigger 3: AI verification completion -> Applicant simplified notification
-- ---------------------------------------------------------------------------
create or replace function public.notify_on_verification_result()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.application_documents%rowtype;
  v_app public.permit_applications%rowtype;
begin
  if new.processing_status is not distinct from old.processing_status then
    return new;
  end if;
  if new.processing_status not in ('completed', 'failed') then
    return new;
  end if;

  select * into v_doc from public.application_documents where id = new.application_document_id;
  if not found then
    return new;
  end if;
  select * into v_app from public.permit_applications where id = v_doc.application_id;
  if not found or v_app.application_status = 'draft' then
    return new;
  end if;

  perform public.emit_notification(
    v_app.applicant_id,
    v_app.id,
    'document_verification',
    'application_updates',
    'Automated document check finished (' || coalesce(v_app.reference_number, 'Application') || ')',
    'Automated verification for an uploaded document has completed and is ready for BPLO review.',
    '/dashboard/applicant/tracking/' || v_app.id::text,
    'verif_done:' || new.id::text || ':' || new.processing_status
  );

  return new;
end;
$$;

create trigger document_verification_notify_done
  after update on public.document_verification_results
  for each row execute function public.notify_on_verification_result();

-- ---------------------------------------------------------------------------
-- Trigger 4: Departmental assignment / reassignment -> Dept staff & Heads
-- ---------------------------------------------------------------------------
create or replace function public.notify_on_department_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.permit_applications%rowtype;
  v_dept_name text;
  v_member record;
  v_ref text;
begin
  select * into v_app from public.permit_applications where id = new.application_id;
  select department_name into v_dept_name from public.departments where id = new.department_id;
  v_ref := coalesce(v_app.reference_number, 'Application');

  if tg_op = 'INSERT' and new.assignment_status <> 'removed' then
    if new.assigned_to is not null then
      perform public.emit_notification(
        new.assigned_to,
        new.application_id,
        'review_assignment',
        'review_assignments',
        'New review assigned: ' || v_ref,
        'Application ' || v_ref || ' has been assigned to you for ' || coalesce(v_dept_name, 'departmental') || ' review.',
        '/dashboard/department/applications/' || new.application_id::text,
        'assign_new:' || new.id::text || ':' || new.assigned_to::text
      );
    end if;

    for v_member in
      select dm.profile_id, p.role
      from public.department_members dm
      join public.profiles p on p.id = dm.profile_id
      where dm.department_id = new.department_id
        and p.account_status = 'active'
        and p.role in ('department_personnel', 'department_head')
        and (new.assigned_to is null or p.role = 'department_head')
    loop
      perform public.emit_notification(
        v_member.profile_id,
        new.application_id,
        'review_assignment',
        'review_assignments',
        case when v_member.role = 'department_head'
          then 'Department assignment for oversight: ' || v_ref
          else 'New department review: ' || v_ref
        end,
        'Application ' || v_ref || ' was routed to ' || coalesce(v_dept_name, 'your department') || '.',
        case when v_member.role = 'department_head'
          then '/dashboard/department-head/applications/' || new.application_id::text
          else '/dashboard/department/applications/' || new.application_id::text
        end,
        'assign_dept:' || new.id::text || ':' || v_member.profile_id::text
      );
    end loop;
  elsif tg_op = 'UPDATE' and new.assigned_to is distinct from old.assigned_to and new.assigned_to is not null then
    perform public.emit_notification(
      new.assigned_to,
      new.application_id,
      'review_assignment',
      'review_assignments',
      'Application reassigned to you: ' || v_ref,
      'You have been assigned to review ' || v_ref || ' for ' || coalesce(v_dept_name, 'your department') || '.',
      '/dashboard/department/applications/' || new.application_id::text,
      'assign_re:' || new.id::text || ':' || new.assigned_to::text || ':' || extract(epoch from new.updated_at)::bigint::text
    );
  end if;

  return new;
end;
$$;

create trigger application_department_assignments_notify
  after insert or update on public.application_department_assignments
  for each row execute function public.notify_on_department_assignment();

-- ---------------------------------------------------------------------------
-- Trigger 5: Departmental clarification/correction -> BPLO notification
-- ---------------------------------------------------------------------------
create or replace function public.notify_on_departmental_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assign public.application_department_assignments%rowtype;
  v_app public.permit_applications%rowtype;
  v_dept_name text;
  v_staff record;
begin
  if new.review_outcome not in ('needs_clarification', 'requires_correction', 'not_recommended') then
    return new;
  end if;

  select * into v_assign from public.application_department_assignments where id = new.assignment_id;
  select * into v_app from public.permit_applications where id = v_assign.application_id;
  select department_name into v_dept_name from public.departments where id = v_assign.department_id;

  for v_staff in
    select id from public.profiles where role = 'bplo_personnel' and account_status = 'active'
  loop
    perform public.emit_notification(
      v_staff.id,
      v_app.id,
      'action_required',
      'action_required',
      'Departmental finding on ' || coalesce(v_app.reference_number, 'Application'),
      coalesce(v_dept_name, 'A department') || ' recorded outcome "' || replace(new.review_outcome, '_', ' ') || '" for ' || coalesce(v_app.reference_number, 'application') || '.',
      '/dashboard/bplo/applications/' || v_app.id::text || '/final-review',
      'dept_rev:' || new.id::text || ':' || v_staff.id::text
    );
  end loop;

  return new;
end;
$$;

create trigger departmental_reviews_notify_bplo
  after insert on public.departmental_reviews
  for each row execute function public.notify_on_departmental_review();

-- ---------------------------------------------------------------------------
-- User RPCs: Mark read, Mark all read, Save preferences
-- ---------------------------------------------------------------------------
create or replace function public.mark_notification_read(p_notification_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or public.current_app_role() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  update public.notifications
  set is_read = true, read_at = coalesce(read_at, now())
  where id = p_notification_id and recipient_user_id = v_actor;
end;
$$;

create or replace function public.mark_all_notifications_read()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_count integer;
begin
  if v_actor is null or public.current_app_role() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  update public.notifications
  set is_read = true, read_at = now()
  where recipient_user_id = v_actor and not is_read;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.upsert_notification_preferences(
  p_application_status_updates boolean,
  p_document_verification_updates boolean,
  p_review_assignments boolean,
  p_correction_requests boolean,
  p_deadline_reminders boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or public.current_app_role() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  insert into public.notification_preferences (
    user_id, application_status_updates, document_verification_updates,
    review_assignments, correction_requests, deadline_reminders
  )
  values (
    v_actor,
    coalesce(p_application_status_updates, true),
    coalesce(p_document_verification_updates, true),
    coalesce(p_review_assignments, true),
    coalesce(p_correction_requests, true),
    coalesce(p_deadline_reminders, true)
  )
  on conflict (user_id) do update set
    application_status_updates = excluded.application_status_updates,
    document_verification_updates = excluded.document_verification_updates,
    review_assignments = excluded.review_assignments,
    correction_requests = excluded.correction_requests,
    deadline_reminders = excluded.deadline_reminders;

  perform public.write_audit_log(
    v_actor, 'notification_preferences.updated', 'notification_preferences', v_actor,
    'Updated notification preferences.'
  );
end;
$$;

revoke all on function public.emit_notification(uuid, uuid, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.mark_notification_read(uuid) from public, anon;
revoke all on function public.mark_all_notifications_read() from public, anon;
revoke all on function public.upsert_notification_preferences(boolean, boolean, boolean, boolean, boolean) from public, anon;

grant execute on function public.mark_notification_read(uuid) to authenticated;
grant execute on function public.mark_all_notifications_read() to authenticated;
grant execute on function public.upsert_notification_preferences(boolean, boolean, boolean, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Enable Supabase Realtime publication when available
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.notifications;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.permit_applications;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
