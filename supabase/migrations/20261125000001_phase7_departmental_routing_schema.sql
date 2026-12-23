-- Permitayo, Phase 7: Departmental Routing and Review Workflow (schema).
-- Extends departments and permit_applications, and adds:
--   routing_rules, application_department_assignments, departmental_reviews, routing_history.
-- Security (grants, RLS, triggers, RPCs) is in the next migration.

-- ---------------------------------------------------------------------------
-- Extend departments with contact info & external agency flag
-- ---------------------------------------------------------------------------
alter table public.departments
  add column if not exists contact_info text
    constraint departments_contact_info_length check (contact_info is null or char_length(contact_info) <= 300),
  add column if not exists is_external_agency boolean not null default false;

-- ---------------------------------------------------------------------------
-- Extend permit_applications statuses & final decision metadata
-- ---------------------------------------------------------------------------
alter table public.permit_applications
  drop constraint if exists permit_applications_status_allowed,
  drop constraint if exists permit_applications_state_consistency;

alter table public.permit_applications
  add column if not exists final_decision_by uuid references public.profiles (id) on delete set null,
  add column if not exists final_decision_at timestamptz,
  add column if not exists final_decision_remarks text
    constraint permit_applications_final_remarks_length check (
      final_decision_remarks is null or char_length(final_decision_remarks) <= 2000
    );

alter table public.permit_applications
  add constraint permit_applications_status_allowed check (
    application_status in (
      'draft',
      'submitted',
      'initial_bplo_review',
      'for_departmental_review',
      'department_review_in_progress',
      'pending_department_clarification',
      'pending_applicant_action',
      'departmental_review_completed',
      'for_final_bplo_review',
      'returned_for_correction',
      'approved',
      'rejected',
      'cancelled'
    )
  ),
  add constraint permit_applications_state_consistency check (
    (application_status = 'draft' and reference_number is null and submitted_at is null and cancelled_at is null)
    or (application_status = 'cancelled' and cancelled_at is not null)
    or (
      application_status in (
        'submitted',
        'initial_bplo_review',
        'for_departmental_review',
        'department_review_in_progress',
        'pending_department_clarification',
        'pending_applicant_action',
        'departmental_review_completed',
        'for_final_bplo_review',
        'returned_for_correction',
        'approved',
        'rejected'
      )
      and reference_number is not null
      and submitted_at is not null
      and cancelled_at is null
    )
  );

-- ---------------------------------------------------------------------------
-- routing_rules: configurable departmental routing rules
-- ---------------------------------------------------------------------------
create table public.routing_rules (
  id uuid primary key default gen_random_uuid(),
  rule_name text not null
    constraint routing_rules_name_length check (char_length(btrim(rule_name)) between 3 and 160),
  description text
    constraint routing_rules_description_length check (description is null or char_length(description) <= 1000),
  permit_type_id uuid not null references public.permit_types (id) on delete restrict,
  business_category text
    constraint routing_rules_category_length check (business_category is null or char_length(business_category) <= 120),
  department_id uuid not null references public.departments (id) on delete restrict,
  conditions jsonb not null default '{}'::jsonb
    constraint routing_rules_conditions_object check (jsonb_typeof(conditions) = 'object'),
  is_required boolean not null default true,
  review_sequence integer not null default 1
    constraint routing_rules_sequence_range check (review_sequence between 1 and 50),
  review_group text not null default 'default'
    constraint routing_rules_group_length check (char_length(btrim(review_group)) between 1 and 60),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index routing_rules_permit_type_idx on public.routing_rules (permit_type_id, is_active, review_sequence);
create index routing_rules_department_idx on public.routing_rules (department_id, is_active);

create trigger routing_rules_set_updated_at
  before update on public.routing_rules
  for each row execute function public.set_updated_at();

comment on table public.routing_rules is
  'Configurable rules mapping permit types and business attributes to reviewing departments.';

-- ---------------------------------------------------------------------------
-- application_department_assignments: departmental review assignments
-- ---------------------------------------------------------------------------
create table public.application_department_assignments (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.permit_applications (id) on delete restrict,
  department_id uuid not null references public.departments (id) on delete restrict,
  assigned_to uuid references public.profiles (id) on delete set null,
  assigned_by uuid references public.profiles (id) on delete set null,
  routing_rule_id uuid references public.routing_rules (id) on delete set null,
  review_sequence integer not null default 1
    constraint assignments_sequence_range check (review_sequence between 1 and 50),
  review_group text not null default 'default'
    constraint assignments_group_length check (char_length(btrim(review_group)) between 1 and 60),
  is_required boolean not null default true,
  priority text not null default 'normal'
    constraint assignments_priority_allowed check (priority in ('low', 'normal', 'high', 'urgent')),
  target_date date,
  assignment_status text not null default 'pending'
    constraint assignments_status_allowed check (
      assignment_status in (
        'pending',
        'in_progress',
        'recommended_for_clearance',
        'needs_clarification',
        'requires_correction',
        'not_recommended',
        'completed',
        'removed'
      )
    ),
  assigned_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index assignments_active_app_dept_key
  on public.application_department_assignments (application_id, department_id)
  where assignment_status <> 'removed';

create index assignments_application_idx on public.application_department_assignments (application_id, review_sequence);
create index assignments_department_idx on public.application_department_assignments (department_id, assignment_status);
create index assignments_assignee_idx on public.application_department_assignments (assigned_to, assignment_status);

create trigger application_department_assignments_set_updated_at
  before update on public.application_department_assignments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- departmental_reviews: append-only review submissions per assignment
-- ---------------------------------------------------------------------------
create table public.departmental_reviews (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.application_department_assignments (id) on delete restrict,
  reviewed_by uuid not null references public.profiles (id) on delete restrict,
  review_outcome text not null
    constraint departmental_reviews_outcome_allowed check (
      review_outcome in (
        'recommended_for_clearance',
        'needs_clarification',
        'requires_correction',
        'not_recommended',
        'completed'
      )
    ),
  findings text not null
    constraint departmental_reviews_findings_length check (char_length(btrim(findings)) between 3 and 4000),
  recommendations text
    constraint departmental_reviews_recommendations_length check (recommendations is null or char_length(recommendations) <= 2000),
  internal_remarks text
    constraint departmental_reviews_internal_remarks_length check (internal_remarks is null or char_length(internal_remarks) <= 2000),
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index departmental_reviews_assignment_idx on public.departmental_reviews (assignment_id, submitted_at desc);

comment on table public.departmental_reviews is
  'Departmental review submissions. Contains internal_remarks which must never be exposed to applicants.';

-- ---------------------------------------------------------------------------
-- routing_history: append-only audit trail of routing & assignment changes
-- ---------------------------------------------------------------------------
create table public.routing_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.permit_applications (id) on delete restrict,
  action text not null
    constraint routing_history_action_length check (char_length(btrim(action)) between 2 and 100),
  previous_assignment jsonb,
  new_assignment jsonb,
  performed_by uuid references public.profiles (id) on delete set null,
  remarks text
    constraint routing_history_remarks_length check (remarks is null or char_length(remarks) <= 1000),
  created_at timestamptz not null default now()
);

create index routing_history_app_idx on public.routing_history (application_id, created_at desc);
