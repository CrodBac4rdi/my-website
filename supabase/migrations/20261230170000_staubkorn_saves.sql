-- Staubkorn: ein Spielstand je Konto
create table if not exists public.staubkorn_saves (
  user_id    uuid        primary key references auth.users(id) on delete cascade,
  -- zählt bei jedem Speichern hoch: So merkt ein Gerät, dass ein anderes schneller war
  rev        bigint      not null default 1,
  save       jsonb       not null check (jsonb_typeof(save) = 'object' and octet_length(save::text) <= 262144),
  -- der Stand, der bei „Welchen behalten?“ verloren hat
  backup     jsonb       check (backup is null or octet_length(backup::text) <= 262144),
  updated_at timestamptz not null default now()
);

alter table public.staubkorn_saves enable row level security;

drop policy if exists staubkorn_saves_select_own on public.staubkorn_saves;
drop policy if exists staubkorn_saves_insert_own on public.staubkorn_saves;
drop policy if exists staubkorn_saves_update_own on public.staubkorn_saves;
create policy staubkorn_saves_select_own on public.staubkorn_saves
  for select to authenticated using (user_id = (select auth.uid()));
create policy staubkorn_saves_insert_own on public.staubkorn_saves
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy staubkorn_saves_update_own on public.staubkorn_saves
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.staubkorn_saves from anon, authenticated;
grant select, insert, update on public.staubkorn_saves to authenticated;

create or replace function public.staubkorn_saves_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.rev := old.rev + 1;
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function public.staubkorn_saves_touch() from anon, authenticated, public;

drop trigger if exists staubkorn_saves_touch on public.staubkorn_saves;
create trigger staubkorn_saves_touch before update on public.staubkorn_saves
  for each row execute function public.staubkorn_saves_touch();
