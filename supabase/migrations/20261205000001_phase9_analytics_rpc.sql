-- Permitayo, Phase 9: Administrative Dashboards and Reports (analytics RPC).
-- Returns aggregate application counts without exposing draft contents or PII.

create or replace function public.get_analytics_overview_counts()
returns table (
  total_applications bigint,
  draft_applications bigint,
  total_businesses bigint,
  total_applicants bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := public.current_app_role();
begin
  if v_role is null or v_role not in ('administrator', 'bplo_personnel') then
    raise exception 'Only administrators and BPLO personnel can access system-wide analytics.' using errcode = '42501';
  end if;

  return query
  select
    (select count(*) from public.permit_applications)::bigint as total_applications,
    (select count(*) from public.permit_applications where application_status = 'draft')::bigint as draft_applications,
    (select count(*) from public.business_establishments)::bigint as total_businesses,
    (select count(*) from public.profiles where role = 'applicant')::bigint as total_applicants;
end;
$$;

revoke all on function public.get_analytics_overview_counts() from public, anon;
grant execute on function public.get_analytics_overview_counts() to authenticated;
