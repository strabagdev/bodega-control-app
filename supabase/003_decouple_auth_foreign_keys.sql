alter table public.platform_settings
  drop constraint if exists platform_settings_initialized_by_fkey;

alter table public.platform_settings
  add constraint platform_settings_initialized_by_fkey
  foreign key (initialized_by)
  references public.profiles(id)
  on delete set null;

alter table public.profiles
  drop constraint if exists profiles_id_fkey;
