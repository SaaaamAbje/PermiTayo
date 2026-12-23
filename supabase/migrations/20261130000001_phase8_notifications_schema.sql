-- Permitayo, Phase 8: Application Tracking & Notification System (schema).
-- Tables: notifications, notification_preferences.
-- Security (grants, RLS, triggers, RPCs, realtime) is in the next migration.

-- ---------------------------------------------------------------------------
-- notifications: per-user event notifications
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references public.profiles (id) on delete cascade,
  application_id uuid references public.permit_applications (id) on delete cascade,
  notification_type text not null
    constraint notifications_type_allowed check (
      notification_type in (
        'application_update',
        'document_verification',
        'review_assignment',
        'action_required',
        'deadline_reminder',
        'account_security'
      )
    ),
  category text not null
    constraint notifications_category_allowed check (
      category in ('application_updates', 'review_assignments', 'action_required')
    ),
  title text not null
    constraint notifications_title_length check (char_length(btrim(title)) between 2 and 200),
  message text not null
    constraint notifications_message_length check (char_length(btrim(message)) between 2 and 1000),
  action_url text
    constraint notifications_action_url_safe check (
      action_url is null or (action_url like '/dashboard/%' and action_url not like '%://%')
    ),
  dedupe_key text
    constraint notifications_dedupe_length check (dedupe_key is null or char_length(dedupe_key) <= 200),
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index notifications_recipient_created_idx
  on public.notifications (recipient_user_id, created_at desc);

create index notifications_recipient_unread_idx
  on public.notifications (recipient_user_id, is_read, created_at desc)
  where not is_read;

create unique index notifications_dedupe_idx
  on public.notifications (recipient_user_id, dedupe_key)
  where dedupe_key is not null;

comment on table public.notifications is
  'Server-generated notifications for authorized recipients. Users can only read and mark their own notifications as read.';

-- ---------------------------------------------------------------------------
-- notification_preferences: per-user configurable notification settings
-- ---------------------------------------------------------------------------
create table public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  application_status_updates boolean not null default true,
  document_verification_updates boolean not null default true,
  review_assignments boolean not null default true,
  correction_requests boolean not null default true,
  deadline_reminders boolean not null default true,
  updated_at timestamptz not null default now()
);

create trigger notification_preferences_set_updated_at
  before update on public.notification_preferences
  for each row execute function public.set_updated_at();

comment on table public.notification_preferences is
  'Per-user notification preferences. Non-critical notifications respect these flags; security notifications are always delivered.';
