-- Permitayo, Phase 7: security, RLS, functions and audit for Departmental Routing & Review.

-- ---------------------------------------------------------------------------
-- Privileges: revoke everything, grant back minimally
-- ---------------------------------------------------------------------------
revoke all on public.routing_rules from public, anon, authenticated;
revoke all on public.application_department_assignments from public, anon, authenticated;
revoke all on public.departmental_reviews from public, anon, authenticated;
revoke all on public.routing_history from public, anon, authenticated;

grant select on public.routing_rules to authenticated;
grant select on public.application_department_assignments to authenticated;
grant select on public.departmental_reviews to authenticated;
grant select on public.routing_history to authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS
-- ---------------------------------------------------------------------------
alter table public.routing_rules enable row level security;
alter table public.application_department_assignments enable row level security;
alter table public.departmental_reviews enable row level security;
alter table public.routing_history enable row level security;

-- ---------------------------------------------------------------------------
-- Helper: can department staff view this application?
-- ---------------------------------------------------------------------------
create or replace function public.department_can_view_application(p_application uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.application_department_assignments ada
    where ada.application_id = p_application
      and ada.assignment_status <> 'removed'
      and ada.department_id in (select public.my_department_ids())
  )
$$;

create or replace function public.department_can_view_business(p_business uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.permit_applications a
    join public.application_department_assignments ada on ada.application_id = a.id
    where a.business_id = p_business
      and a.application_status <> 'draft'
      and ada.assignment_status <> 'removed'
      and ada.department_id in (select public.my_department_ids())
  )
$$;

create or replace function public.applicant_owns_application(p_application uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.permit_applications a
    where a.id = p_application
      and a.applicant_id = (select auth.uid())
  )
$$;

-- ---------------------------------------------------------------------------
-- Extend RLS on existing tables for assigned department staff
-- ---------------------------------------------------------------------------
create policy "Department staff read assigned applications"
  on public.permit_applications for select to authenticated
  using (
    (select public.current_app_role()) in ('department_personnel', 'department_head')
    and application_status <> 'draft'
    and public.department_can_view_application(id)
  );

create policy "Department staff read assigned businesses"
  on public.business_establishments for select to authenticated
  using (
    (select public.current_app_role()) in ('department_personnel', 'department_head')
    and public.department_can_view_business(id)
  );

create policy "Department staff read assigned application documents"
  on public.application_documents for select to authenticated
  using (
    (select public.current_app_role()) in ('department_personnel', 'department_head')
    and public.department_can_view_application(application_id)
  );

create policy "Department staff read verification summaries of assigned documents"
  on public.document_verification_results for select to authenticated
  using (
    (select public.current_app_role()) in ('department_personnel', 'department_head')
    and exists (
      select 1 from public.application_documents d
      where d.id = application_document_id
        and public.department_can_view_application(d.application_id)
    )
  );

create policy "Department staff read status history of assigned applications"
  on public.application_status_history for select to authenticated
  using (
    (select public.current_app_role()) in ('department_personnel', 'department_head')
    and public.department_can_view_application(application_id)
  );

create policy "Department staff read files of assigned applications"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'permit-documents'
    and (select public.current_app_role()) in ('department_personnel', 'department_head')
    and (storage.foldername(name))[2] is not null
    and public.department_can_view_application(((storage.foldername(name))[2])::uuid)
  );

-- ---------------------------------------------------------------------------
-- RLS Policies on Phase 7 tables
-- ---------------------------------------------------------------------------

-- routing_rules: admins & BPLO read all; active rules readable by staff
create policy "Staff read routing rules"
  on public.routing_rules for select to authenticated
  using (
    (select public.current_app_role()) in ('administrator', 'bplo_personnel')
  );

-- application_department_assignments:
--   BPLO & admins read all;
--   department staff & heads read only their own department's assignments;
--   applicants read only high-level status of their own application's active assignments (via UI/queries).
create policy "BPLO and admins read all assignments"
  on public.application_department_assignments for select to authenticated
  using ((select public.current_app_role()) in ('bplo_personnel', 'administrator'));

create policy "Department staff read own department assignments"
  on public.application_department_assignments for select to authenticated
  using (
    (select public.current_app_role()) in ('department_personnel', 'department_head')
    and department_id in (select public.my_department_ids())
  );

create policy "Applicants read own application assignments"
  on public.application_department_assignments for select to authenticated
  using (
    (select public.current_app_role()) = 'applicant'
    and public.applicant_owns_application(application_id)
  );

-- departmental_reviews: strictly BPLO, admins, and the assigned department's staff/head.
-- Applicants NEVER read departmental_reviews (protects internal_remarks).
create policy "BPLO and admins read all departmental reviews"
  on public.departmental_reviews for select to authenticated
  using ((select public.current_app_role()) in ('bplo_personnel', 'administrator'));

create policy "Department staff read own department reviews"
  on public.departmental_reviews for select to authenticated
  using (
    (select public.current_app_role()) in ('department_personnel', 'department_head')
    and exists (
      select 1 from public.application_department_assignments ada
      where ada.id = assignment_id
        and ada.department_id in (select public.my_department_ids())
    )
  );

-- routing_history: BPLO, admins, and department staff for assigned apps
create policy "BPLO and admins read routing history"
  on public.routing_history for select to authenticated
  using ((select public.current_app_role()) in ('bplo_personnel', 'administrator'));

create policy "Department staff read routing history of assigned apps"
  on public.routing_history for select to authenticated
  using (
    (select public.current_app_role()) in ('department_personnel', 'department_head')
    and public.department_can_view_application(application_id)
  );

-- ---------------------------------------------------------------------------
-- Append-only guards for departmental_reviews and routing_history
-- ---------------------------------------------------------------------------
create or replace function public.guard_append_only_phase7()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Historical departmental review and routing records cannot be modified or deleted.' using errcode = '42501';
end;
$$;

create trigger departmental_reviews_append_only
  before update or delete on public.departmental_reviews
  for each row execute function public.guard_append_only_phase7();

create trigger routing_history_append_only
  before update or delete on public.routing_history
  for each row execute function public.guard_append_only_phase7();

-- ---------------------------------------------------------------------------
-- Update document_upload_allowed to support returned_for_correction / pending_applicant_action
-- ---------------------------------------------------------------------------
create or replace function public.document_upload_allowed(p_application uuid, p_requirement uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.permit_applications a
    join public.permit_requirements r on r.id = p_requirement
    where a.id = p_application
      and a.applicant_id = (select auth.uid())
      and public.current_app_role() = 'applicant'
      and r.permit_type_id = a.permit_type_id
      and r.is_active
      and (
        a.application_status = 'draft'
        or (
          a.application_status in ('submitted', 'initial_bplo_review', 'pending_applicant_action', 'returned_for_correction')
          and (
            not exists (
              select 1 from public.application_documents d
              where d.application_id = a.id and d.requirement_id = r.id and d.is_current
            )
            or exists (
              select 1 from public.application_documents d
              where d.application_id = a.id and d.requirement_id = r.id and d.is_current
                and d.document_status = 'needs_resubmission'
            )
          )
        )
      )
  )
$$;

-- ---------------------------------------------------------------------------
-- Admin Department Management RPCs
-- ---------------------------------------------------------------------------
create or replace function public.admin_upsert_department(
  p_id uuid default null,
  p_name text default null,
  p_code text default null,
  p_description text default null,
  p_contact_info text default null,
  p_is_external_agency boolean default false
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
    raise exception 'Only administrators can manage departments.' using errcode = '42501';
  end if;

  if p_id is null then
    insert into public.departments (department_name, department_code, description, contact_info, is_external_agency, is_active)
    values (
      btrim(p_name),
      upper(btrim(p_code)),
      nullif(btrim(coalesce(p_description, '')), ''),
      nullif(btrim(coalesce(p_contact_info, '')), ''),
      coalesce(p_is_external_agency, false),
      true
    )
    returning id into v_id;

    perform public.write_audit_log(
      v_actor, 'department.created', 'department', v_id,
      'Created department: ' || btrim(p_name) || ' (' || upper(btrim(p_code)) || ').'
    );
    return v_id;
  else
    update public.departments
    set
      department_name = btrim(p_name),
      department_code = upper(btrim(p_code)),
      description = nullif(btrim(coalesce(p_description, '')), ''),
      contact_info = nullif(btrim(coalesce(p_contact_info, '')), ''),
      is_external_agency = coalesce(p_is_external_agency, false)
    where id = p_id;

    if not found then
      raise exception 'Department not found.' using errcode = 'P0002';
    end if;

    perform public.write_audit_log(
      v_actor, 'department.updated', 'department', p_id,
      'Updated department: ' || btrim(p_name) || ' (' || upper(btrim(p_code)) || ').'
    );
    return p_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin Routing Rules RPCs
-- ---------------------------------------------------------------------------
create or replace function public.admin_upsert_routing_rule(
  p_id uuid default null,
  p_rule_name text default null,
  p_description text default null,
  p_permit_type_id uuid default null,
  p_business_category text default null,
  p_department_id uuid default null,
  p_conditions jsonb default '{}'::jsonb,
  p_is_required boolean default true,
  p_review_sequence integer default 1,
  p_review_group text default 'default',
  p_is_active boolean default true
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
    raise exception 'Only administrators can manage routing rules.' using errcode = '42501';
  end if;

  if p_id is null then
    insert into public.routing_rules (
      rule_name, description, permit_type_id, business_category, department_id,
      conditions, is_required, review_sequence, review_group, is_active, created_by
    )
    values (
      btrim(p_rule_name),
      nullif(btrim(coalesce(p_description, '')), ''),
      p_permit_type_id,
      nullif(btrim(coalesce(p_business_category, '')), ''),
      p_department_id,
      coalesce(p_conditions, '{}'::jsonb),
      coalesce(p_is_required, true),
      coalesce(p_review_sequence, 1),
      coalesce(nullif(btrim(coalesce(p_review_group, '')), ''), 'default'),
      coalesce(p_is_active, true),
      v_actor
    )
    returning id into v_id;

    perform public.write_audit_log(
      v_actor, 'routing_rule.created', 'routing_rule', v_id,
      'Created routing rule: ' || btrim(p_rule_name) || '.'
    );
    return v_id;
  else
    update public.routing_rules
    set
      rule_name = btrim(p_rule_name),
      description = nullif(btrim(coalesce(p_description, '')), ''),
      permit_type_id = p_permit_type_id,
      business_category = nullif(btrim(coalesce(p_business_category, '')), ''),
      department_id = p_department_id,
      conditions = coalesce(p_conditions, '{}'::jsonb),
      is_required = coalesce(p_is_required, true),
      review_sequence = coalesce(p_review_sequence, 1),
      review_group = coalesce(nullif(btrim(coalesce(p_review_group, '')), ''), 'default'),
      is_active = coalesce(p_is_active, true)
    where id = p_id;

    if not found then
      raise exception 'Routing rule not found.' using errcode = 'P0002';
    end if;

    perform public.write_audit_log(
      v_actor, 'routing_rule.updated', 'routing_rule', p_id,
      'Updated routing rule: ' || btrim(p_rule_name) || '.'
    );
    return p_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- BPLO Routing & Assignment RPCs
-- ---------------------------------------------------------------------------
create or replace function public.bplo_assign_department(
  p_application_id uuid,
  p_department_id uuid,
  p_assigned_to uuid default null,
  p_routing_rule_id uuid default null,
  p_review_sequence integer default 1,
  p_review_group text default 'default',
  p_is_required boolean default true,
  p_priority text default 'normal',
  p_target_date date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_app public.permit_applications%rowtype;
  v_dept public.departments%rowtype;
  v_id uuid;
begin
  if v_actor is null or public.current_app_role() is distinct from 'bplo_personnel' then
    raise exception 'Only BPLO personnel can route applications.' using errcode = '42501';
  end if;

  select * into v_app from public.permit_applications where id = p_application_id for update;
  if not found or v_app.application_status in ('draft', 'cancelled', 'approved', 'rejected') then
    raise exception 'This application cannot be routed in its current status.' using errcode = '22023';
  end if;

  select * into v_dept from public.departments where id = p_department_id;
  if not found or not v_dept.is_active then
    raise exception 'Selected department is not active.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.application_department_assignments
    where application_id = p_application_id and department_id = p_department_id and assignment_status <> 'removed'
  ) then
    raise exception 'This department already has an active assignment for this application.' using errcode = '23505';
  end if;

  insert into public.application_department_assignments (
    application_id, department_id, assigned_to, assigned_by, routing_rule_id,
    review_sequence, review_group, is_required, priority, target_date, assignment_status
  )
  values (
    p_application_id, p_department_id, p_assigned_to, v_actor, p_routing_rule_id,
    coalesce(p_review_sequence, 1), coalesce(nullif(btrim(coalesce(p_review_group, '')), ''), 'default'),
    coalesce(p_is_required, true), coalesce(p_priority, 'normal'), p_target_date, 'pending'
  )
  returning id into v_id;

  if v_app.application_status in ('submitted', 'initial_bplo_review', 'returned_for_correction', 'pending_applicant_action') then
    perform set_config('permitayo.status_remarks', 'Routed to ' || v_dept.department_name || '.', true);
    update public.permit_applications
    set application_status = 'for_departmental_review'
    where id = p_application_id;
  end if;

  insert into public.routing_history (application_id, action, new_assignment, performed_by, remarks)
  values (
    p_application_id,
    'assignment.created',
    jsonb_build_object('assignment_id', v_id, 'department_id', p_department_id, 'department_code', v_dept.department_code, 'priority', p_priority),
    v_actor,
    'Assigned to ' || v_dept.department_name || '.'
  );

  perform public.write_audit_log(
    v_actor, 'routing.assigned', 'permit_application', p_application_id,
    'Routed application ' || v_app.reference_number || ' to ' || v_dept.department_code || '.'
  );

  return v_id;
end;
$$;

create or replace function public.bplo_remove_assignment(
  p_assignment_id uuid,
  p_remarks text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_row public.application_department_assignments%rowtype;
begin
  if v_actor is null or public.current_app_role() is distinct from 'bplo_personnel' then
    raise exception 'Only BPLO personnel can remove assignments.' using errcode = '42501';
  end if;

  select * into v_row from public.application_department_assignments where id = p_assignment_id for update;
  if not found or v_row.assignment_status = 'removed' then
    raise exception 'Assignment not found.' using errcode = 'P0002';
  end if;

  update public.application_department_assignments
  set assignment_status = 'removed'
  where id = p_assignment_id;

  insert into public.routing_history (application_id, action, previous_assignment, performed_by, remarks)
  values (
    v_row.application_id,
    'assignment.removed',
    jsonb_build_object('assignment_id', v_row.id, 'department_id', v_row.department_id, 'previous_status', v_row.assignment_status),
    v_actor,
    coalesce(nullif(btrim(coalesce(p_remarks, '')), ''), 'Assignment removed by BPLO.')
  );

  perform public.write_audit_log(
    v_actor, 'routing.assignment_removed', 'application_department_assignment', p_assignment_id,
    'Removed departmental assignment.'
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Department Reviewer & Department Head RPCs
-- ---------------------------------------------------------------------------
create or replace function public.reassign_department_reviewer(
  p_assignment_id uuid,
  p_reviewer_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role text := public.current_app_role();
  v_row public.application_department_assignments%rowtype;
begin
  if v_actor is null or v_role not in ('bplo_personnel', 'department_head') then
    raise exception 'Only BPLO personnel or department heads can assign reviewers.' using errcode = '42501';
  end if;

  select * into v_row from public.application_department_assignments where id = p_assignment_id for update;
  if not found or v_row.assignment_status = 'removed' then
    raise exception 'Assignment not found.' using errcode = 'P0002';
  end if;

  if v_role = 'department_head' and v_row.department_id not in (select public.my_head_department_ids()) then
    raise exception 'You can only assign reviewers within your own department.' using errcode = '42501';
  end if;

  if p_reviewer_id is not null and not exists (
    select 1 from public.department_members dm
    where dm.profile_id = p_reviewer_id and dm.department_id = v_row.department_id
  ) then
    raise exception 'Selected user is not a member of this department.' using errcode = '22023';
  end if;

  update public.application_department_assignments
  set assigned_to = p_reviewer_id
  where id = p_assignment_id;

  insert into public.routing_history (application_id, action, previous_assignment, new_assignment, performed_by, remarks)
  values (
    v_row.application_id,
    'assignment.reviewer_changed',
    jsonb_build_object('assigned_to', v_row.assigned_to),
    jsonb_build_object('assigned_to', p_reviewer_id),
    v_actor,
    'Reviewer updated.'
  );

  perform public.write_audit_log(
    v_actor, 'routing.reviewer_reassigned', 'application_department_assignment', p_assignment_id,
    'Reassigned departmental reviewer.'
  );
end;
$$;

create or replace function public.department_start_review(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role text := public.current_app_role();
  v_row public.application_department_assignments%rowtype;
  v_app public.permit_applications%rowtype;
begin
  if v_actor is null or v_role not in ('department_personnel', 'department_head') then
    raise exception 'Only department personnel can start a review.' using errcode = '42501';
  end if;

  select * into v_row from public.application_department_assignments where id = p_assignment_id for update;
  if not found or v_row.assignment_status = 'removed' then
    raise exception 'Assignment not found.' using errcode = 'P0002';
  end if;

  if v_row.department_id not in (select public.my_department_ids()) then
    raise exception 'You cannot access assignments for another department.' using errcode = '42501';
  end if;

  -- Enforce sequential stages: cannot start stage N if any required stage < N is still pending/in_progress.
  if exists (
    select 1 from public.application_department_assignments prev
    where prev.application_id = v_row.application_id
      and prev.assignment_status in ('pending', 'in_progress', 'needs_clarification', 'requires_correction')
      and prev.is_required
      and prev.review_sequence < v_row.review_sequence
  ) then
    raise exception 'A preceding required departmental review must be completed first.' using errcode = '22023';
  end if;

  update public.application_department_assignments
  set
    assignment_status = 'in_progress',
    assigned_to = coalesce(assigned_to, v_actor)
  where id = p_assignment_id;

  select * into v_app from public.permit_applications where id = v_row.application_id for update;
  if v_app.application_status = 'for_departmental_review' then
    perform set_config('permitayo.status_remarks', 'Departmental review started.', true);
    update public.permit_applications
    set application_status = 'department_review_in_progress'
    where id = v_row.application_id;
  end if;

  perform public.write_audit_log(
    v_actor, 'department_review.started', 'application_department_assignment', p_assignment_id,
    'Departmental review started.'
  );
end;
$$;

create or replace function public.department_submit_review(
  p_assignment_id uuid,
  p_outcome text,
  p_findings text,
  p_recommendations text default null,
  p_internal_remarks text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role text := public.current_app_role();
  v_row public.application_department_assignments%rowtype;
  v_review_id uuid;
  v_pending_required integer;
  v_needs_clarification integer;
begin
  if v_actor is null or v_role not in ('department_personnel', 'department_head') then
    raise exception 'Only department personnel can submit a review.' using errcode = '42501';
  end if;

  if p_outcome not in ('recommended_for_clearance', 'needs_clarification', 'requires_correction', 'not_recommended', 'completed') then
    raise exception 'Invalid review outcome.' using errcode = '22023';
  end if;

  if p_outcome in ('needs_clarification', 'requires_correction', 'not_recommended')
     and char_length(btrim(coalesce(p_findings, ''))) < 10 then
    raise exception 'Detailed findings (at least 10 characters) are required for this outcome.' using errcode = '22023';
  end if;

  select * into v_row from public.application_department_assignments where id = p_assignment_id for update;
  if not found or v_row.assignment_status = 'removed' then
    raise exception 'Assignment not found.' using errcode = 'P0002';
  end if;

  if v_row.department_id not in (select public.my_department_ids()) then
    raise exception 'You cannot submit reviews for another department.' using errcode = '42501';
  end if;

  insert into public.departmental_reviews (
    assignment_id, reviewed_by, review_outcome, findings, recommendations, internal_remarks
  )
  values (
    p_assignment_id, v_actor, p_outcome, btrim(p_findings),
    nullif(btrim(coalesce(p_recommendations, '')), ''),
    nullif(btrim(coalesce(p_internal_remarks, '')), '')
  )
  returning id into v_review_id;

  update public.application_department_assignments
  set
    assignment_status = p_outcome,
    assigned_to = coalesce(assigned_to, v_actor),
    completed_at = case when p_outcome in ('recommended_for_clearance', 'completed', 'not_recommended') then now() else null end
  where id = p_assignment_id;

  -- Check overall departmental completion for this application
  select count(*) into v_pending_required
  from public.application_department_assignments
  where application_id = v_row.application_id
    and is_required
    and assignment_status in ('pending', 'in_progress', 'needs_clarification', 'requires_correction');

  select count(*) into v_needs_clarification
  from public.application_department_assignments
  where application_id = v_row.application_id
    and assignment_status in ('needs_clarification', 'requires_correction');

  if v_needs_clarification > 0 then
    perform set_config('permitayo.status_remarks', 'Department requested clarification or correction.', true);
    update public.permit_applications
    set application_status = 'pending_department_clarification'
    where id = v_row.application_id
      and application_status not in ('cancelled', 'approved', 'rejected');
  elsif v_pending_required = 0 then
    perform set_config('permitayo.status_remarks', 'All mandatory departmental reviews completed; ready for final BPLO review.', true);
    update public.permit_applications
    set application_status = 'departmental_review_completed'
    where id = v_row.application_id
      and application_status not in ('cancelled', 'approved', 'rejected');
  end if;

  perform public.write_audit_log(
    v_actor, 'department_review.submitted', 'departmental_review', v_review_id,
    'Submitted departmental review with outcome: ' || p_outcome || '.'
  );

  return v_review_id;
end;
$$;

create or replace function public.head_return_departmental_review(
  p_assignment_id uuid,
  p_remarks text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_row public.application_department_assignments%rowtype;
begin
  if v_actor is null or public.current_app_role() is distinct from 'department_head' then
    raise exception 'Only department heads can return departmental reviews.' using errcode = '42501';
  end if;

  select * into v_row from public.application_department_assignments where id = p_assignment_id for update;
  if not found or v_row.assignment_status = 'removed' then
    raise exception 'Assignment not found.' using errcode = 'P0002';
  end if;

  if v_row.department_id not in (select public.my_head_department_ids()) then
    raise exception 'You can only manage reviews in your own department.' using errcode = '42501';
  end if;

  update public.application_department_assignments
  set assignment_status = 'in_progress', completed_at = null
  where id = p_assignment_id;

  insert into public.routing_history (application_id, action, previous_assignment, performed_by, remarks)
  values (
    v_row.application_id,
    'assignment.returned_by_head',
    jsonb_build_object('assignment_id', v_row.id, 'previous_status', v_row.assignment_status),
    v_actor,
    coalesce(nullif(btrim(coalesce(p_remarks, '')), ''), 'Returned to reviewer by department head.')
  );

  perform public.write_audit_log(
    v_actor, 'department_review.returned_by_head', 'application_department_assignment', p_assignment_id,
    'Department head returned review to assigned personnel.'
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- BPLO Status Transition & Final Human Decision RPCs
-- ---------------------------------------------------------------------------
create or replace function public.bplo_set_application_status(
  p_application_id uuid,
  p_status text,
  p_remarks text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_app public.permit_applications%rowtype;
  v_incomplete integer;
begin
  if v_actor is null or public.current_app_role() is distinct from 'bplo_personnel' then
    raise exception 'Only BPLO personnel can update application review status.' using errcode = '42501';
  end if;

  if p_status not in (
    'initial_bplo_review',
    'for_departmental_review',
    'pending_applicant_action',
    'for_final_bplo_review',
    'returned_for_correction',
    'approved',
    'rejected'
  ) then
    raise exception 'Invalid BPLO status transition.' using errcode = '22023';
  end if;

  select * into v_app from public.permit_applications where id = p_application_id for update;
  if not found or v_app.application_status in ('draft', 'cancelled') then
    raise exception 'Application cannot be updated in its current state.' using errcode = '22023';
  end if;

  if p_status in ('for_final_bplo_review', 'approved') then
    select count(*) into v_incomplete
    from public.application_department_assignments
    where application_id = p_application_id
      and is_required
      and assignment_status in ('pending', 'in_progress', 'needs_clarification', 'requires_correction');
    if v_incomplete > 0 then
      raise exception 'All mandatory departmental reviews must be completed before final BPLO review or approval.' using errcode = '22023';
    end if;
  end if;

  if p_status in ('returned_for_correction', 'rejected')
     and char_length(btrim(coalesce(p_remarks, ''))) < 5 then
    raise exception 'A reason or remarks must be provided.' using errcode = '22023';
  end if;

  perform set_config('permitayo.status_remarks', coalesce(nullif(btrim(coalesce(p_remarks, '')), ''), 'Updated by BPLO.'), true);

  update public.permit_applications
  set
    application_status = p_status,
    final_decision_by = case when p_status in ('approved', 'rejected') then v_actor else final_decision_by end,
    final_decision_at = case when p_status in ('approved', 'rejected') then now() else final_decision_at end,
    final_decision_remarks = case when p_status in ('approved', 'rejected') then nullif(btrim(coalesce(p_remarks, '')), '') else final_decision_remarks end
  where id = p_application_id;

  perform public.write_audit_log(
    v_actor, 'application.bplo_decision', 'permit_application', p_application_id,
    'BPLO set application ' || v_app.reference_number || ' status to ' || p_status || '.'
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants for Phase 7 RPCs
-- ---------------------------------------------------------------------------
revoke all on function public.admin_upsert_department(uuid, text, text, text, text, boolean) from public, anon;
revoke all on function public.admin_upsert_routing_rule(uuid, text, text, uuid, text, uuid, jsonb, boolean, integer, text, boolean) from public, anon;
revoke all on function public.bplo_assign_department(uuid, uuid, uuid, uuid, integer, text, boolean, text, date) from public, anon;
revoke all on function public.bplo_remove_assignment(uuid, text) from public, anon;
revoke all on function public.reassign_department_reviewer(uuid, uuid) from public, anon;
revoke all on function public.department_start_review(uuid) from public, anon;
revoke all on function public.department_submit_review(uuid, text, text, text, text) from public, anon;
revoke all on function public.head_return_departmental_review(uuid, text) from public, anon;
revoke all on function public.bplo_set_application_status(uuid, text, text) from public, anon;

grant execute on function public.admin_upsert_department(uuid, text, text, text, text, boolean) to authenticated;
grant execute on function public.admin_upsert_routing_rule(uuid, text, text, uuid, text, uuid, jsonb, boolean, integer, text, boolean) to authenticated;
grant execute on function public.bplo_assign_department(uuid, uuid, uuid, uuid, integer, text, boolean, text, date) to authenticated;
grant execute on function public.bplo_remove_assignment(uuid, text) to authenticated;
grant execute on function public.reassign_department_reviewer(uuid, uuid) to authenticated;
grant execute on function public.department_start_review(uuid) to authenticated;
grant execute on function public.department_submit_review(uuid, text, text, text, text) to authenticated;
grant execute on function public.head_return_departmental_review(uuid, text) to authenticated;
grant execute on function public.bplo_set_application_status(uuid, text, text) to authenticated;
