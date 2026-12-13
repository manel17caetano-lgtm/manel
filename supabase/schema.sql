-- Garfo Lisboa: tabela de avaliações.
-- Corre isto uma vez no Supabase: SQL Editor > New query > colar > Run.

create table if not exists public.reviews (
  id          uuid primary key default gen_random_uuid(),
  restaurant  text not null check (char_length(restaurant) between 2 and 20),   -- id do OpenStreetMap, ex. "n123456"
  rating      smallint not null check (rating between 1 and 5),
  author      text not null default 'Anónimo' check (char_length(author) between 1 and 40),
  body        text not null check (char_length(body) between 3 and 1000),
  user_id     uuid references auth.users(id) on delete set null,          -- vazio = avaliação anónima
  created_at  timestamptz not null default now()
);

create index if not exists reviews_restaurant_idx on public.reviews (restaurant, created_at desc);

alter table public.reviews enable row level security;

-- Toda a gente pode ler.
drop policy if exists "ler avaliações" on public.reviews;
create policy "ler avaliações" on public.reviews for select using (true);

-- Qualquer pessoa pode escrever: anónima (user_id vazio) ou com conta (user_id = o próprio).
drop policy if exists "escrever avaliações" on public.reviews;
create policy "escrever avaliações" on public.reviews for insert
  with check (user_id is null or user_id = auth.uid());

-- Quem tem conta pode apagar as suas.
drop policy if exists "apagar as minhas" on public.reviews;
create policy "apagar as minhas" on public.reviews for delete
  using (user_id is not null and user_id = auth.uid());

-- Média e número de avaliações por restaurante.
create or replace view public.review_stats with (security_invoker = true) as
  select restaurant, count(*)::int as n, round(avg(rating)::numeric, 2)::float as avg
  from public.reviews group by restaurant;

-- Travão simples contra spam: no máximo 5 avaliações anónimas por minuto no site todo
-- e 1 por restaurante por conta a cada 24 h.
create or replace function public.reviews_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is null then
    if (select count(*) from reviews where user_id is null and created_at > now() - interval '1 minute') >= 5 then
      raise exception 'Demasiadas avaliações anónimas, tenta daqui a um minuto.';
    end if;
  elsif exists (select 1 from reviews where user_id = new.user_id and restaurant = new.restaurant
                and created_at > now() - interval '24 hours') then
    raise exception 'Já avaliaste este restaurante nas últimas 24 horas.';
  end if;
  new.created_at := now();
  return new;
end $$;

drop trigger if exists reviews_guard on public.reviews;
create trigger reviews_guard before insert on public.reviews
  for each row execute function public.reviews_guard();
