begin;
create table if not exists public.store_settings (
 id boolean primary key default true check(id),
 name text not null check(length(trim(name)) between 1 and 60),
 city text not null check(length(trim(city)) between 1 and 80),
 intro text not null default '' check(length(intro)<=250),
 whatsapp text not null default '' check(whatsapp='' or whatsapp ~ '^573[0-9]{9}$'),
 pickup text not null default '' check(length(pickup)<=500),
 delivery_note text not null default '' check(length(delivery_note)<=500)
);
alter table public.store_settings enable row level security;
drop policy if exists "Public store settings" on public.store_settings;
create policy "Public store settings" on public.store_settings for select to anon,authenticated using(true);
drop policy if exists "Admin edits store settings" on public.store_settings;
create policy "Admin edits store settings" on public.store_settings for all to authenticated using((select public.is_admin())) with check((select public.is_admin()));
revoke all on public.store_settings from anon,authenticated;
grant select on public.store_settings to anon,authenticated;
grant insert,update on public.store_settings to authenticated;
commit;
