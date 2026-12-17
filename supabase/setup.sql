-- Become It cloud save setup. Paste all of this into Supabase > SQL Editor > New query, then press Run.
create extension if not exists pgcrypto with schema extensions;

create table public.game_state (
  id text primary key,
  data jsonb not null,
  updated bigint not null,
  saved_at timestamptz not null default now()
);
create table public.game_state_history (
  hid bigserial primary key,
  id text not null,
  data jsonb not null,
  updated bigint not null,
  saved_at timestamptz not null default now()
);
create table public.sync_secret (
  only_row boolean primary key default true check (only_row),
  code text not null
);
alter table public.game_state enable row level security;
alter table public.game_state_history enable row level security;
alter table public.sync_secret enable row level security;
revoke all on public.game_state, public.game_state_history, public.sync_secret from anon, authenticated;

insert into public.sync_secret(code)
values (upper(substr(encode(extensions.gen_random_bytes(16), 'hex'), 1, 24)));

create or replace function public.bi_keep_history() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into game_state_history(id, data, updated) values (new.id, new.data, new.updated);
  delete from game_state_history
   where id = new.id and hid not in (
     select hid from game_state_history where id = new.id order by hid desc limit 30);
  return new;
end $$;
create trigger game_state_history_trg after insert or update on public.game_state
for each row execute function public.bi_keep_history();

create or replace function public.bi_code_ok(p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from sync_secret
    where code = upper(regexp_replace(coalesce(p_code,''), '[^A-Za-z0-9]', '', 'g')));
$$;

create or replace function public.bi_get(code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r game_state;
begin
  if not bi_code_ok(code) then raise exception 'bad sync code' using errcode = '28000'; end if;
  select * into r from game_state where id = 'main';
  if not found then return null; end if;
  return jsonb_build_object('data', r.data, 'updated', r.updated);
end $$;

create or replace function public.bi_put(code text, data jsonb, updated bigint) returns bigint
language plpgsql security definer set search_path = public as $$
declare cur bigint;
begin
  if not bi_code_ok(code) then raise exception 'bad sync code' using errcode = '28000'; end if;
  if data is null or jsonb_typeof(data) <> 'object' or pg_column_size(data) > 5000000 then
    raise exception 'bad data';
  end if;
  select g.updated into cur from game_state g where g.id = 'main' for update;
  if not found then
    insert into game_state(id, data, updated) values ('main', bi_put.data, bi_put.updated);
    return bi_put.updated;
  end if;
  if bi_put.updated > cur then
    update game_state g set data = bi_put.data, updated = bi_put.updated, saved_at = now() where g.id = 'main';
    return bi_put.updated;
  end if;
  return cur;
end $$;

revoke all on function public.bi_code_ok(text) from public, anon, authenticated;
revoke all on function public.bi_keep_history() from public, anon, authenticated;
revoke all on function public.bi_get(text) from public;
revoke all on function public.bi_put(text, jsonb, bigint) from public;
grant execute on function public.bi_get(text) to anon, authenticated;
grant execute on function public.bi_put(text, jsonb, bigint) to anon, authenticated;
