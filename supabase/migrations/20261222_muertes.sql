-- Registro unificado de muertes de caballos (eutanasia y muerte natural).
-- Un caballo puede tener una sola muerte registrada.

create table if not exists public.muertes (
  id               uuid primary key default gen_random_uuid(),
  horse_id         uuid not null references public.horses(id),
  fecha            date not null,
  tipo             text not null check (tipo in ('natural', 'eutanasia')),
  euthanasia_id    uuid references public.euthanasia(id),
  referencia       text,
  notas            text,
  registrado_por   uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  constraint muertes_horse_unique unique (horse_id),
  constraint muertes_eutanasia_link check (
    (tipo = 'eutanasia') = (euthanasia_id is not null)
  )
);

-- Historial: cada eutanasia existente pasa a ser una muerte de tipo 'eutanasia'.
insert into public.muertes (horse_id, fecha, tipo, euthanasia_id, notas, registrado_por, created_at)
select e.horse_id, e.fecha, 'eutanasia', e.id, e.motivo, e.created_by, coalesce(e.created_at, now())
from public.euthanasia e
on conflict (horse_id) do nothing;

alter table public.muertes enable row level security;

create policy muertes_select on public.muertes
  for select to authenticated
  using (true);

-- Solo se inserta, nunca se edita ni se borra desde la app (auditoría).
create policy muertes_insert on public.muertes
  for insert to authenticated
  with check (
    (auth.jwt() ->> 'email') = 'admin@admin.com'
    or exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid()
        and (
          ur.role in ('admin', 'director')
          or (ur.role = 'death_registrar' and tipo = 'natural')
          or (ur.role = 'euthanasia' and tipo = 'eutanasia')
        )
    )
  );

-- Registra la muerte y marca al caballo como fallecido en una sola transacción.
-- Usa SECURITY INVOKER: las políticas RLS del usuario que llama siguen aplicando.
create or replace function public.register_death(
  p_horse_id                uuid,
  p_tipo                    text,
  p_fecha                   date,
  p_motivo                  text,
  p_notas                   text,
  p_referencia              text,
  p_vet_name                text,
  p_fecha_ultima_carrera    date,
  p_propietario_notificado  boolean,
  p_attachment_url          text
) returns uuid
language plpgsql
as $$
declare
  v_euth   uuid;
  v_muerte uuid;
begin
  if p_tipo = 'eutanasia' then
    insert into public.euthanasia (
      horse_id, vet_name, fecha, motivo, propietario_notificado,
      attachment_url, fecha_ultima_carrera, created_by
    ) values (
      p_horse_id, p_vet_name, p_fecha, p_motivo, coalesce(p_propietario_notificado, false),
      p_attachment_url, p_fecha_ultima_carrera, auth.uid()
    ) returning id into v_euth;
  end if;

  insert into public.muertes (horse_id, fecha, tipo, euthanasia_id, referencia, notas, registrado_por)
  values (p_horse_id, p_fecha, p_tipo, v_euth, p_referencia, coalesce(p_notas, p_motivo), auth.uid())
  returning id into v_muerte;

  update public.horses set status = 'deceased' where id = p_horse_id;

  return v_muerte;
end;
$$;

revoke execute on function public.register_death(uuid, text, date, text, text, text, text, date, boolean, text) from public, anon;
grant execute on function public.register_death(uuid, text, date, text, text, text, text, date, boolean, text) to authenticated;
