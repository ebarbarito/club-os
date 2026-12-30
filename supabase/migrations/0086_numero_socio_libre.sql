-- N° de socio: los socios nuevos toman el primer número libre (no el máximo + 1).
--
-- Un número queda libre cuando ningún socio activo lo usa: los socios
-- eliminados (deleted_at) conservan su número en el historial, pero ya no lo
-- ocupan. Por eso la unicidad pasa a ser solo entre socios no eliminados.

alter table members drop constraint if exists members_tenant_number_key;
create unique index if not exists members_tenant_number_activo
  on members (tenant_id, member_number) where deleted_at is null;

create or replace function assign_member_number() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  tope integer;
begin
  if new.member_number is null then
    -- Dos altas simultáneas del mismo club no pueden tomar el mismo número.
    perform pg_advisory_xact_lock(hashtext('member_number:' || new.tenant_id::text));

    select greatest(coalesce(max(member_number), 0), 0) + 1 into tope
      from members where tenant_id = new.tenant_id and deleted_at is null;

    select min(n) into new.member_number
      from generate_series(1, tope) as n
     where not exists (
       select 1 from members m
        where m.tenant_id = new.tenant_id
          and m.deleted_at is null
          and m.member_number = n
     );
  end if;
  return new;
end;
$$;

-- Green Level: baja definitiva de los socios 29, 30, 31, 32 (borradores de
-- agosto) y 46, 47 (preinscriptos), pedida el 30/12/2026. Ninguno tiene
-- dispensas, pedidos ni facturas; se borran sus cuotas sociales impagas.
-- Documentos, aceptaciones y accesos se borran en cascada.
do $$
declare
  gl uuid := (select id from tenants where slug = 'greenlevel');
  ids uuid[];
begin
  select array_agg(id) into ids from members
   where tenant_id = gl and member_number in (29, 30, 31, 32, 46, 47) and deleted_at is null;
  if ids is null then return; end if;

  if exists (select 1 from dispensas where member_id = any(ids))
     or exists (select 1 from orders where member_id = any(ids))
     or exists (select 1 from facturas where member_id = any(ids)) then
    raise exception 'Algún socio a borrar tiene dispensas, pedidos o facturas';
  end if;

  delete from cuota_social_charges where member_id = any(ids);
  delete from members where id = any(ids);
end $$;
