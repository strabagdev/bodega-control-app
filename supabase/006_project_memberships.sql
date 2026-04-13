create table if not exists public.project_memberships (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('project_admin', 'project_user')),
  status text not null default 'active' check (status in ('active', 'disabled')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (project_id, user_id)
);

create index if not exists project_memberships_project_idx
  on public.project_memberships (project_id, status);

create index if not exists project_memberships_user_idx
  on public.project_memberships (user_id, status);

drop trigger if exists set_project_memberships_updated_at on public.project_memberships;
create trigger set_project_memberships_updated_at
before update on public.project_memberships
for each row
execute procedure public.set_current_timestamp_updated_at();
