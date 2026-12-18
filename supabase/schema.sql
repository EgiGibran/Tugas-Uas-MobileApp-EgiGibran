-- TaskFlow | Run once in the SQL Editor of a new Supabase project.
-- The whole installation rolls back on error.
begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (name ~ '[^[:space:]]'),
  avatar_url text,
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (name ~ '[^[:space:]]'),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon text not null default 'briefcase' check (icon in
    ('briefcase','heart','book','bag','dumbbell','sparkles','code','wallet','plane','coffee')),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null,
  title text not null check (title ~ '[^[:space:]]'),
  description text not null default '',
  priority text not null default 'medium' check (priority in ('high','medium','low')),
  status text not null default 'todo' check (status in ('todo','in_progress','done')),
  due_date timestamptz not null check (isfinite(due_date)),
  history jsonb not null default '[]'::jsonb check (jsonb_typeof(history) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint tasks_owned_category foreign key (user_id, category_id)
    references public.categories(user_id, id) on delete no action,
  constraint tasks_completion_matches_status check ((status = 'done') = (completed_at is not null))
);

-- The categories unique constraint already indexes user_id first.
create index tasks_by_category on public.tasks (user_id, category_id);
create index tasks_by_status on public.tasks (user_id, status);
create index tasks_by_deadline on public.tasks (user_id, due_date);

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.tasks enable row level security;

create policy profiles_owner on public.profiles for all to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy categories_owner on public.categories for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy tasks_owner on public.tasks for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Revoke Supabase default table grants before granting individual writable columns.
revoke all on public.profiles, public.categories, public.tasks from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant select, delete on public.categories, public.tasks to authenticated;
grant insert (id, name, avatar_url), update (name, avatar_url)
  on public.profiles to authenticated;
grant insert (user_id, name, color, icon), update (name, color, icon)
  on public.categories to authenticated;
grant insert (user_id, category_id, title, description, priority, status, due_date),
      update (category_id, title, description, priority, status, due_date)
  on public.tasks to authenticated;

create function public.taskflow_touch_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.taskflow_touch_profile();

-- Profile creation is insert-only. A later login or a repeated initialization
-- must never restore a previous name or remove an uploaded photo.
create function public.taskflow_init_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(
    nullif(regexp_replace(new.raw_user_meta_data ->> 'name', '^[[:space:]]+|[[:space:]]+$', '', 'g'), ''),
    nullif(regexp_replace(split_part(new.email, '@', 1), '^[[:space:]]+|[[:space:]]+$', '', 'g'), ''),
    'User'))
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger taskflow_profile_created after insert on auth.users
  for each row execute function public.taskflow_init_profile();

insert into public.profiles (id, name)
select id, coalesce(
  nullif(regexp_replace(raw_user_meta_data ->> 'name', '^[[:space:]]+|[[:space:]]+$', '', 'g'), ''),
  nullif(regexp_replace(split_part(email, '@', 1), '^[[:space:]]+|[[:space:]]+$', '', 'g'), ''),
  'User')
from auth.users on conflict (id) do nothing;

create function public.taskflow_track_task() returns trigger
language plpgsql set search_path = '' as $$
declare
  event_time timestamptz := clock_timestamp();
  changed text[];
begin
  new.updated_at := event_time;
  if tg_op = 'INSERT' then
    new.created_at := event_time;
    new.completed_at := case when new.status = 'done' then event_time end;
    new.history := jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid(), 'timestamp', event_time, 'action', 'created', 'detail', new.status
    ));
    return new;
  end if;

  -- Start from the locked row, even for writers with broader privileges.
  new.created_at := old.created_at;
  new.history := old.history;
  new.completed_at := case
    when new.status <> 'done' then null
    when old.status = 'done' then old.completed_at
    else event_time end;

  changed := array_remove(array[
    case when new.title is distinct from old.title then 'title' end,
    case when new.description is distinct from old.description then 'description' end,
    case when new.category_id is distinct from old.category_id then 'category' end,
    case when new.priority is distinct from old.priority then 'priority' end,
    case when new.due_date is distinct from old.due_date then 'deadline' end
  ], null);
  if cardinality(changed) > 0 then
    new.history := new.history || jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid(), 'timestamp', event_time, 'action', 'edited',
      'detail', array_to_string(changed, ', ')
    ));
  end if;
  if new.status is distinct from old.status then
    new.history := new.history || jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid(), 'timestamp', event_time, 'action', 'status_changed',
      'detail', old.status || ' -> ' || new.status
    ));
  end if;
  return new;
end;
$$;
create trigger tasks_track before insert or update on public.tasks
  for each row execute function public.taskflow_track_task();

revoke execute on function public.taskflow_init_profile(), public.taskflow_touch_profile(),
  public.taskflow_track_task() from public, anon, authenticated;

-- Public photo downloads, authenticated object operations only in <uid>/...
insert into storage.buckets (id, name, public, allowed_mime_types)
values ('avatars', 'avatars', true, array['image/jpeg','image/png','image/webp','image/heic','image/heif']);

create policy taskflow_avatar_owner on storage.objects
  for all to authenticated
  using (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid()::text)
  )
  with check (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

commit;
