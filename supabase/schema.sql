-- AgroScan Field | Tema: Monitoramento de Pragas em Lavouras
-- Execute este script no SQL Editor do Supabase.
-- O bucket é público conforme o enunciado. As gravações ficam restritas
-- à pasta cujo primeiro segmento é o ID do usuário autenticado.

create extension if not exists pgcrypto;

create table if not exists public.pragas_registros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cultura text not null,
  nivel_infestacao text not null
    check (nivel_infestacao in ('Baixo', 'Moderado', 'Alto', 'Crítico')),
  foto_url text not null,
  latitude double precision not null,
  longitude double precision not null,
  criado_em timestamptz not null default now()
);

alter table public.pragas_registros enable row level security;

drop policy if exists "Usuario visualiza proprios registros" on public.pragas_registros;
create policy "Usuario visualiza proprios registros"
  on public.pragas_registros for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Usuario insere proprio registro" on public.pragas_registros;
create policy "Usuario insere proprio registro"
  on public.pragas_registros for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Usuario atualiza proprio registro" on public.pragas_registros;
create policy "Usuario atualiza proprio registro"
  on public.pragas_registros for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Usuario exclui proprio registro" on public.pragas_registros;
create policy "Usuario exclui proprio registro"
  on public.pragas_registros for delete to authenticated
  using (auth.uid() = user_id);

-- Bucket público: permite leitura pública das URLs das imagens.
insert into storage.buckets (id, name, public)
values ('fotos-lavoura', 'fotos-lavoura', true)
on conflict (id) do update set public = true;

-- Upload somente na pasta com o UUID do próprio usuário.
drop policy if exists "Usuario envia fotos para sua pasta" on storage.objects;
create policy "Usuario envia fotos para sua pasta"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'fotos-lavoura'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Usuario atualiza fotos da sua pasta" on storage.objects;
create policy "Usuario atualiza fotos da sua pasta"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'fotos-lavoura'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'fotos-lavoura'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Usuario exclui fotos da sua pasta" on storage.objects;
create policy "Usuario exclui fotos da sua pasta"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'fotos-lavoura'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
