-- Compatible with existing notification/comment/co-host tables. Safe to rerun.
-- Requires the sidequest, collaboration, follow, edit-access and email migrations.
begin;

create or replace function public.notification_types() returns setof text
language sql immutable set search_path = '' as $$
  values ('project_like'), ('user_follow'), ('project_comment'),
    ('sidequest_comment'), ('cohost_invite'), ('collaboration_request'),
    ('collaboration_accepted'), ('collaboration_declined'),
    ('sidequest_updated'), ('sidequest_cancelled'), ('sidequest_reminder');
$$;
revoke all on function public.notification_types() from public, anon;
grant execute on function public.notification_types() to authenticated;

create or replace function public.notification_actor_name(p_actor_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select nullif(btrim(u.raw_user_meta_data->>'display_name'), '') from auth.users u
      where u.id = p_actor_id and jsonb_typeof(u.raw_user_meta_data->'display_name') = 'string'),
    (select nullif(btrim(p.username), '') from public.profiles p where p.id = p_actor_id),
    'A hobbyist');
$$;
revoke all on function public.notification_actor_name(uuid) from public, anon, authenticated;

alter table public.sidequests add column if not exists cancelled_at timestamptz;
alter table public.notifications
  alter column actor_id drop not null,
  add column if not exists sidequest_id uuid,
  add column if not exists sidequest_title text,
  add column if not exists sidequest_starts_at timestamptz,
  add column if not exists sidequest_location text,
  add column if not exists event_key text,
  add column if not exists deliver_in_app boolean not null default true,
  add column if not exists deliver_email boolean not null default true,
  drop constraint if exists notifications_type_check,
  drop constraint if exists notifications_event_fields_check,
  add constraint notifications_type_check check (type in (
    'project_like', 'user_follow', 'project_comment', 'sidequest_comment',
    'cohost_invite', 'collaboration_request', 'collaboration_accepted',
    'collaboration_declined', 'sidequest_updated', 'sidequest_cancelled',
    'sidequest_reminder')),
  add constraint notifications_event_fields_check check (
    -- Legacy alerts have no event key and may lack title snapshots. They must
    -- remain readable/markable without rewriting their historical contents.
    event_key is null or (type = 'user_follow' and actor_id is not null)
    or (type in ('project_like', 'project_comment', 'collaboration_request',
                'collaboration_accepted', 'collaboration_declined')
        and actor_id is not null and project_id is not null and project_title is not null)
    or (type in ('sidequest_comment', 'cohost_invite', 'sidequest_updated',
                'sidequest_cancelled', 'sidequest_reminder') and sidequest_title is not null)
  ) not valid;

-- The deployed schema already contains sidequest columns and may use a
-- NO ACTION foreign key. Replace only that link; keep every notification.
do $$
declare existing record;
begin
  for existing in
    select c.conname from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.conrelid = 'public.notifications'::regclass and c.contype = 'f'
      and a.attname = 'sidequest_id' and array_length(c.conkey, 1) = 1
  loop
    execute format('alter table public.notifications drop constraint %I', existing.conname);
  end loop;
end;
$$;
alter table public.notifications add constraint notifications_sidequest_id_fkey
  foreign key (sidequest_id) references public.sidequests(id) on delete set null;
create unique index if not exists notifications_event_key_unique
  on public.notifications(event_key);
create index if not exists notifications_sidequest on public.notifications(sidequest_id);

create table if not exists public.notification_preferences (
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in (
    'project_like', 'user_follow', 'project_comment', 'sidequest_comment',
    'cohost_invite', 'collaboration_request', 'collaboration_accepted',
    'collaboration_declined', 'sidequest_updated', 'sidequest_cancelled',
    'sidequest_reminder')),
  in_app boolean not null default true,
  email boolean not null default true,
  primary key (user_id, type)
);
alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from public, anon, authenticated;
grant select on public.notification_preferences to authenticated;
drop policy if exists notification_preferences_read_self on public.notification_preferences;
create policy notification_preferences_read_self on public.notification_preferences
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.get_notification_preferences()
returns table(type text, in_app boolean, email boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to view notification preferences.' using errcode = '42501';
  end if;
  return query select t, coalesce(p.in_app, true), coalesce(p.email, true)
    from public.notification_types() t
    left join public.notification_preferences p on p.user_id = auth.uid() and p.type = t;
end;
$$;

create or replace function public.save_notification_preferences(p_preferences jsonb, p_user_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from p_user_id then
    raise exception 'Sign in to change notification preferences.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_preferences) is distinct from 'array' then
    raise exception 'Choose valid notification preferences.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_preferences) not between 1 and 11
     or exists (select 1 from jsonb_array_elements(p_preferences) v
       where jsonb_typeof(v) is distinct from 'object'
         or coalesce(v->>'type', '') not in (select public.notification_types())
         or jsonb_typeof(v->'in_app') is distinct from 'boolean'
         or jsonb_typeof(v->'email') is distinct from 'boolean')
     or (select count(distinct v->>'type') from jsonb_array_elements(p_preferences) v)
        <> jsonb_array_length(p_preferences) then
    raise exception 'Choose valid notification preferences.' using errcode = '22023';
  end if;
  insert into public.notification_preferences(user_id, type, in_app, email)
    select auth.uid(), v->>'type', (v->>'in_app')::boolean, (v->>'email')::boolean
    from jsonb_array_elements(p_preferences) v
    on conflict (user_id, type) do update set in_app = excluded.in_app, email = excluded.email;
  return true;
end;
$$;
revoke all on function public.get_notification_preferences() from public, anon;
revoke all on function public.save_notification_preferences(jsonb, uuid) from public, anon;
grant execute on function public.get_notification_preferences() to authenticated;
grant execute on function public.save_notification_preferences(jsonb, uuid) to authenticated;

-- Apply preferences to legacy like/follow triggers as well as the new events.
create or replace function public.apply_notification_preferences() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select coalesce(p.in_app, true), coalesce(p.email, true)
    into new.deliver_in_app, new.deliver_email
    from (select 1) seed left join public.notification_preferences p
      on p.user_id = new.recipient_id and p.type = new.type;
  if not new.deliver_in_app and not new.deliver_email then return null; end if;
  return new;
end;
$$;
revoke all on function public.apply_notification_preferences() from public, anon, authenticated;
drop trigger if exists apply_notification_preferences on public.notifications;
create trigger apply_notification_preferences before insert on public.notifications
  for each row execute function public.apply_notification_preferences();

create or replace function public.queue_notification_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.dismissed_at is null and new.deliver_email then
    insert into public.notification_email_outbox(notification_id) values (new.id)
      on conflict (notification_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.queue_notification_email() from public, anon, authenticated;
drop trigger if exists queue_notification_email on public.notifications;
create trigger queue_notification_email after insert on public.notifications
  for each row execute function public.queue_notification_email();

-- Only trusted triggers and the reminder scheduler may emit notifications.
create or replace function public.emit_notification(
  recipient uuid, actor uuid, event_type text, project uuid default null,
  sidequest uuid default null, deduplication_key text default null
) returns integer language plpgsql security definer set search_path = '' as $$
declare inserted integer;
begin
  if recipient is null or recipient = actor
     or not exists (select 1 from public.profiles where id = recipient) then return 0; end if;
  insert into public.notifications(recipient_id, actor_id, type, actor_name,
    project_id, project_title, sidequest_id, sidequest_title, sidequest_starts_at,
    sidequest_location, event_key)
  values (recipient, actor, event_type,
    case when actor is null then 'SideQuest' else public.notification_actor_name(actor) end,
    project, (select title from public.projects where id = project),
    sidequest, (select title from public.sidequests where id = sidequest),
    (select starts_at from public.sidequests where id = sidequest),
    (select location from public.sidequests where id = sidequest), deduplication_key)
  on conflict (event_key) do nothing;
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;
revoke all on function public.emit_notification(uuid, uuid, text, uuid, uuid, text)
  from public, anon, authenticated;

-- These tables were previously expected by the UI but had no checked-in schema.
create table if not exists public.project_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create table if not exists public.sidequest_comments (
  id uuid primary key default gen_random_uuid(),
  sidequest_id uuid not null references public.sidequests(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create table if not exists public.sidequest_cohosts (
  sidequest_id uuid not null references public.sidequests(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (sidequest_id, user_id)
);
create index if not exists project_comments_item_created on public.project_comments(project_id, created_at);
create index if not exists sidequest_comments_item_created on public.sidequest_comments(sidequest_id, created_at);
create index if not exists sidequest_rsvps_attendee on public.sidequest_rsvps(attendee_id, sidequest_id);

alter table public.project_comments enable row level security;
alter table public.sidequest_comments enable row level security;
alter table public.sidequest_cohosts enable row level security;
revoke all on public.project_comments, public.sidequest_comments, public.sidequest_cohosts
  from public, anon, authenticated;
grant select, delete on public.project_comments, public.sidequest_comments, public.sidequest_cohosts to authenticated;
grant insert(project_id, author_id, body) on public.project_comments to authenticated;
grant insert(sidequest_id, author_id, body) on public.sidequest_comments to authenticated;
grant insert(sidequest_id, user_id) on public.sidequest_cohosts to authenticated;
drop policy if exists project_comments_visible on public.project_comments;
create policy project_comments_visible on public.project_comments for select to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id));
drop policy if exists project_comments_create_self on public.project_comments;
create policy project_comments_create_self on public.project_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and exists (select 1 from public.projects p where p.id = project_id));
drop policy if exists project_comments_delete_self on public.project_comments;
create policy project_comments_delete_self on public.project_comments for delete to authenticated
  using (author_id = (select auth.uid()));
drop policy if exists sidequest_comments_visible on public.sidequest_comments;
create policy sidequest_comments_visible on public.sidequest_comments for select to authenticated
  using (exists (select 1 from public.sidequests s where s.id = sidequest_id));
drop policy if exists sidequest_comments_create_self on public.sidequest_comments;
create policy sidequest_comments_create_self on public.sidequest_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and exists (select 1 from public.sidequests s where s.id = sidequest_id));
drop policy if exists sidequest_comments_delete_self on public.sidequest_comments;
create policy sidequest_comments_delete_self on public.sidequest_comments for delete to authenticated
  using (author_id = (select auth.uid()));
drop policy if exists sidequest_cohosts_visible on public.sidequest_cohosts;
create policy sidequest_cohosts_visible on public.sidequest_cohosts for select to authenticated
  using (exists (select 1 from public.sidequests s where s.id = sidequest_id));
drop policy if exists sidequest_cohosts_add_owner on public.sidequest_cohosts;
create policy sidequest_cohosts_add_owner on public.sidequest_cohosts for insert to authenticated
  with check (user_id <> (select auth.uid()) and exists (
    select 1 from public.sidequests s where s.id = sidequest_id
      and s.host_id = (select auth.uid()) and s.cancelled_at is null and s.starts_at > now()));
drop policy if exists sidequest_cohosts_remove_owner on public.sidequest_cohosts;
create policy sidequest_cohosts_remove_owner on public.sidequest_cohosts for delete to authenticated
  using (user_id = (select auth.uid()) or exists (
    select 1 from public.sidequests s where s.id = sidequest_id and s.host_id = (select auth.uid())));

create or replace function public.notify_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare recipient uuid;
begin
  if tg_op = 'DELETE' then
    update public.notifications set dismissed_at = now()
      where event_key like 'comment:' || old.id::text || ':%' and dismissed_at is null;
    return old;
  end if;
  if tg_table_name = 'project_comments' then
    perform public.emit_notification(
      (select author_id from public.projects where id = new.project_id),
      new.author_id, 'project_comment', new.project_id, null, 'comment:' || new.id::text || ':owner');
  else
    for recipient in
      select host_id from public.sidequests where id = new.sidequest_id
      union select user_id from public.sidequest_cohosts where sidequest_id = new.sidequest_id
    loop
      perform public.emit_notification(recipient, new.author_id, 'sidequest_comment', null,
        new.sidequest_id, 'comment:' || new.id::text || ':' || recipient::text);
    end loop;
  end if;
  return new;
end;
$$;
revoke all on function public.notify_comment() from public, anon, authenticated;
drop trigger if exists project_comment_notification on public.project_comments;
create trigger project_comment_notification after insert or delete on public.project_comments
  for each row execute function public.notify_comment();
drop trigger if exists sidequest_comment_notification on public.sidequest_comments;
create trigger sidequest_comment_notification after insert or delete on public.sidequest_comments
  for each row execute function public.notify_comment();

create or replace function public.notify_cohost() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.notifications set dismissed_at = now()
      where type = 'cohost_invite' and sidequest_id = old.sidequest_id
        and recipient_id = old.user_id and dismissed_at is null;
    return old;
  end if;
  perform public.emit_notification(new.user_id,
    (select host_id from public.sidequests where id = new.sidequest_id),
    'cohost_invite', null, new.sidequest_id);
  return new;
end;
$$;
revoke all on function public.notify_cohost() from public, anon, authenticated;
-- Replace the deployed trigger and the name used by the earlier draft.
-- Keep the old function definition; only its superseded trigger is detached.
drop trigger if exists cohost_notification on public.sidequest_cohosts;
drop trigger if exists sidequest_cohost_notification on public.sidequest_cohosts;
create trigger sidequest_cohost_notification after insert or delete on public.sidequest_cohosts
  for each row execute function public.notify_cohost();

create or replace function public.notify_collaboration() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.emit_notification(new.owner_id, new.requester_id, 'collaboration_request',
      new.project_id, null, 'collaboration:' || new.id::text || ':request');
  elsif old.status = 'pending' and new.status in ('accepted', 'declined') then
    perform public.emit_notification(new.requester_id, new.owner_id, 'collaboration_' || new.status,
      new.project_id, null, 'collaboration:' || new.id::text || ':' || new.status);
  end if;
  return new;
end;
$$;
revoke all on function public.notify_collaboration() from public, anon, authenticated;
-- prepare_collaboration_request is the existing validation trigger; leave it
-- untouched. Replace only the notification emitter, adding response events.
drop trigger if exists collaboration_notification on public.collaboration_requests;
drop trigger if exists collaboration_request_notification on public.collaboration_requests;
create trigger collaboration_request_notification after insert or update of status on public.collaboration_requests
  for each row execute function public.notify_collaboration();

create or replace function public.guard_sidequest_lifecycle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.cancelled_at is not null and new is distinct from old then
    raise exception 'This sidequest has been cancelled.' using errcode = '22023';
  end if;
  if new.cancelled_at is distinct from old.cancelled_at and auth.uid() is distinct from old.host_id then
    raise exception 'Only the primary host can cancel a sidequest.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_sidequest_lifecycle() from public, anon, authenticated;
drop trigger if exists guard_sidequest_lifecycle on public.sidequests;
create trigger guard_sidequest_lifecycle before update on public.sidequests
  for each row execute function public.guard_sidequest_lifecycle();

create or replace function public.cancel_sidequest(p_sidequest_id uuid)
returns public.sidequests language plpgsql security definer set search_path = '' as $$
declare result public.sidequests;
begin
  select * into result from public.sidequests
    where id = p_sidequest_id and host_id = auth.uid() for update;
  if not found then
    raise exception 'Only the primary host can cancel this sidequest.' using errcode = '42501';
  end if;
  if result.cancelled_at is not null then return result; end if;
  if result.ends_at <= now() then
    raise exception 'This sidequest has already ended.' using errcode = '22023';
  end if;
  update public.sidequests set cancelled_at = now() where id = p_sidequest_id returning * into result;
  return result;
end;
$$;
revoke all on function public.cancel_sidequest(uuid) from public, anon;
grant execute on function public.cancel_sidequest(uuid) to authenticated;

create or replace function public.notify_sidequest_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare recipient uuid; event_type text;
begin
  if new.cancelled_at is distinct from old.cancelled_at then event_type := 'sidequest_cancelled';
  elsif row(new.title, new.description, new.starts_at, new.ends_at, new.location, new.hobby, new.skill_level)
    is distinct from row(old.title, old.description, old.starts_at, old.ends_at, old.location, old.hobby, old.skill_level)
    and new.ends_at > now() then event_type := 'sidequest_updated';
  else return new;
  end if;
  if new.cancelled_at is not null or new.starts_at is distinct from old.starts_at then
    update public.notifications set dismissed_at = now()
      where type = 'sidequest_reminder' and sidequest_id = new.id and dismissed_at is null;
  else
    -- A queued reminder must not email an outdated title or meeting place.
    update public.notifications set sidequest_title = new.title, sidequest_location = new.location
      where type = 'sidequest_reminder' and sidequest_id = new.id and dismissed_at is null;
  end if;
  for recipient in
    select attendee_id from public.sidequest_rsvps where sidequest_id = new.id
    union select user_id from public.sidequest_cohosts where sidequest_id = new.id
    union select new.host_id
  loop
    perform public.emit_notification(recipient, coalesce(auth.uid(), new.host_id), event_type, null, new.id);
  end loop;
  return new;
end;
$$;
revoke all on function public.notify_sidequest_change() from public, anon, authenticated;
drop trigger if exists sidequest_change_notification on public.sidequests;
create trigger sidequest_change_notification after update on public.sidequests
  for each row execute function public.notify_sidequest_change();

-- Lock the event while joining so an RSVP cannot race with cancellation.
create or replace function public.check_sidequest_rsvp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.sidequests where id = new.sidequest_id
    and starts_at > now() and cancelled_at is null for share;
  if not found then
    raise exception 'This sidequest is no longer available to join.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.check_sidequest_rsvp() from public, anon, authenticated;
drop trigger if exists check_sidequest_rsvp on public.sidequest_rsvps;
create trigger check_sidequest_rsvp before insert on public.sidequest_rsvps
  for each row execute function public.check_sidequest_rsvp();
drop trigger if exists check_sidequest_cohost on public.sidequest_cohosts;
create trigger check_sidequest_cohost before insert on public.sidequest_cohosts
  for each row execute function public.check_sidequest_rsvp();

create or replace function public.dismiss_departed_sidequest_reminders() returns trigger
language plpgsql security definer set search_path = '' as $$
declare departing_user uuid;
begin
  if tg_table_name = 'sidequest_rsvps' then departing_user := old.attendee_id;
  else departing_user := old.user_id; end if;
  if not exists (
    select 1 from public.sidequests s where s.id = old.sidequest_id
      and (s.host_id = departing_user
        or exists (select 1 from public.sidequest_rsvps r where r.sidequest_id = s.id and r.attendee_id = departing_user)
        or exists (select 1 from public.sidequest_cohosts c where c.sidequest_id = s.id and c.user_id = departing_user))
  ) then
    update public.notifications set dismissed_at = now() where type = 'sidequest_reminder'
      and sidequest_id = old.sidequest_id and recipient_id = departing_user and dismissed_at is null;
  end if;
  return old;
end;
$$;
revoke all on function public.dismiss_departed_sidequest_reminders() from public, anon, authenticated;
drop trigger if exists rsvp_reminder_cleanup on public.sidequest_rsvps;
create trigger rsvp_reminder_cleanup after delete on public.sidequest_rsvps
  for each row execute function public.dismiss_departed_sidequest_reminders();
drop trigger if exists cohost_reminder_cleanup on public.sidequest_cohosts;
create trigger cohost_reminder_cleanup after delete on public.sidequest_cohosts
  for each row execute function public.dismiss_departed_sidequest_reminders();

create or replace function public.enqueue_due_sidequest_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare item record; affected integer := 0;
begin
  -- A lock serializes concurrent scheduler calls; event keys make retries safe.
  if not pg_try_advisory_xact_lock(612020001) then return 0; end if;
  for item in
    select s.id, s.starts_at, recipient.id recipient_id,
      case when s.starts_at <= now() + interval '1 hour' then 'hour' else 'day' end reminder_window
    from public.sidequests s
    cross join lateral (
      select s.host_id id
      union select r.attendee_id from public.sidequest_rsvps r where r.sidequest_id = s.id
      union select c.user_id from public.sidequest_cohosts c where c.sidequest_id = s.id
    ) recipient
    where s.cancelled_at is null and s.starts_at > now() and s.starts_at <= now() + interval '24 hours'
      and coalesce((select p.in_app or p.email from public.notification_preferences p
        where p.user_id = recipient.id and p.type = 'sidequest_reminder'), true)
      and not exists (select 1 from public.notifications n where n.event_key =
        'reminder:' || s.id::text || ':' || recipient.id::text || ':' || extract(epoch from s.starts_at)::text || ':' ||
        case when s.starts_at <= now() + interval '1 hour' then 'hour' else 'day' end)
    order by s.starts_at, s.id, recipient.id limit 500 for share of s
  loop
    affected := affected + public.emit_notification(item.recipient_id, null, 'sidequest_reminder', null, item.id,
      'reminder:' || item.id::text || ':' || item.recipient_id::text || ':' || extract(epoch from item.starts_at)::text || ':' || item.reminder_window);
  end loop;
  return affected;
end;
$$;
revoke all on function public.enqueue_due_sidequest_reminders() from public, anon, authenticated;
grant execute on function public.enqueue_due_sidequest_reminders() to service_role;

create or replace function public.mark_notifications_read(p_notification_id uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare changed integer;
begin
  if auth.uid() is null then raise exception 'Sign in to read notifications.' using errcode = '42501'; end if;
  update public.notifications set read_at = now()
    where recipient_id = auth.uid() and deliver_in_app and dismissed_at is null and read_at is null
      and (p_notification_id is null or id = p_notification_id);
  get diagnostics changed = row_count;
  return changed;
end;
$$;

-- Recheck opt-outs and reminder validity before claiming any queued email.
create or replace function public.claim_notification_email() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare job public.notification_email_outbox%rowtype; payload jsonb;
begin
  update public.notification_email_outbox o set status = 'cancelled', locked_at = null,
    lease_token = null, last_error = 'notification_or_recipient_unavailable'
  where (o.status = 'pending' or (o.status = 'processing' and o.locked_at < clock_timestamp() - interval '5 minutes'))
    and not exists (
      select 1 from public.notifications n join auth.users u on u.id = n.recipient_id
      left join public.notification_preferences p on p.user_id = n.recipient_id and p.type = n.type
      where n.id = o.notification_id and n.dismissed_at is null and n.deliver_email and coalesce(p.email, true)
        and u.email_confirmed_at is not null and nullif(btrim(u.email), '') is not null
        and (n.type <> 'sidequest_reminder' or exists (
          select 1 from public.sidequests s where s.id = n.sidequest_id and s.cancelled_at is null
            and s.starts_at > now() and s.starts_at = n.sidequest_starts_at
            and (s.host_id = n.recipient_id or exists (
              select 1 from public.sidequest_rsvps r where r.sidequest_id = s.id and r.attendee_id = n.recipient_id)
              or exists (select 1 from public.sidequest_cohosts c where c.sidequest_id = s.id and c.user_id = n.recipient_id))
        ))
    );
  update public.notification_email_outbox set status = 'failed', locked_at = null,
    lease_token = null, last_error = 'attempt_limit_reached'
    where attempts >= 8 and (status = 'pending' or (status = 'processing' and locked_at < clock_timestamp() - interval '5 minutes'));
  select * into job from public.notification_email_outbox
    where attempts < 8 and ((status = 'pending' and available_at <= clock_timestamp())
      or (status = 'processing' and locked_at < clock_timestamp() - interval '5 minutes'))
    order by available_at, notification_id limit 1 for update skip locked;
  if not found then return null; end if;
  update public.notification_email_outbox set status = 'processing', attempts = attempts + 1,
    locked_at = clock_timestamp(), lease_token = gen_random_uuid()
    where notification_id = job.notification_id returning * into job;
  select jsonb_build_object('notification_id', n.id, 'lease_token', job.lease_token,
    'recipient_email', u.email, 'type', n.type, 'actor_id', n.actor_id, 'actor_name', n.actor_name,
    'project_id', n.project_id, 'project_title', n.project_title, 'sidequest_id', n.sidequest_id,
    'sidequest_title', n.sidequest_title, 'sidequest_starts_at', n.sidequest_starts_at,
    'sidequest_location', n.sidequest_location, 'created_at', n.created_at)
    into payload from public.notifications n join auth.users u on u.id = n.recipient_id
    where n.id = job.notification_id;
  return payload;
end;
$$;

-- CREATE OR REPLACE preserves privileges for an existing function; explicitly
-- enforce them too so a database with tables but missing RPCs stays private.
revoke all on function public.claim_notification_email() from public, anon, authenticated;
grant execute on function public.claim_notification_email() to service_role;
revoke all on function public.mark_notifications_read(uuid) from public, anon;
grant execute on function public.mark_notifications_read(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
