-- Curado: etapa nueva entre secado y stock.
--
--   … → Flora → Secado → Curado → Stock
--
-- * Del secado el lote pasa entero a curado, de una sola vez ("Pasar a curado").
-- * La manicura se hace desde curado: cada carga del día suma la flor al stock
--   general en el momento (igual que antes en secado).
-- * "Terminar curado" cierra el lote con lo manicurado.
-- Las manicuras que ya se habían cargado en secado siguen siendo del lote y
-- pasan con él a curado.

alter table salas drop constraint if exists salas_tipo_chk;
alter table salas add constraint salas_tipo_chk
  check (tipo in ('madres', 'vege', 'flora', 'secado', 'curado'));

alter table lotes drop constraint if exists lotes_estado_check;
alter table lotes add constraint lotes_estado_check
  check (estado in ('esquejes', 'vege', 'flora', 'secado', 'curado', 'cerrado'));

alter table lotes add column if not exists curado_inicio date;

alter table cultivo_movimientos drop constraint if exists cultivo_movimientos_tipo_check;
alter table cultivo_movimientos add constraint cultivo_movimientos_tipo_check
  check (tipo in ('alta', 'mover', 'descarte', 'cosecha', 'curado', 'stock', 'ajuste', 'derivar', 'proceso'));

-- Una sala de curado por club que ya tenga sala de secado.
insert into salas (tenant_id, name, tipo, etapa, orden)
select distinct s.tenant_id, 'Curado', 'curado', 'secado'::sala_etapa, 6
  from salas s
 where s.tipo = 'secado'
   and not exists (select 1 from salas c where c.tenant_id = s.tenant_id and c.tipo = 'curado');

-- Pase del lote entero de secado a curado.
create or replace function lote_a_curado(p_lote_id uuid, p_sala_curado uuid)
returns void
language plpgsql as $$
declare
  v_tenant uuid := current_tenant_id();
  v_lote lotes;
  v_cur salas;
  r record;
begin
  select * into v_lote from lotes where id = p_lote_id for update;
  if v_lote.id is null then raise exception 'Lote inexistente'; end if;
  if v_lote.estado <> 'secado' then raise exception 'El lote % no está en secado', v_lote.codigo; end if;
  select * into v_cur from salas where id = p_sala_curado;
  if v_cur.id is null or v_cur.tipo <> 'curado' then raise exception 'Elegí una sala de curado'; end if;

  for r in
    select strain_id, sum(plants)::int as plants from sala_strains
     where lote_id = p_lote_id group by strain_id
  loop
    insert into cultivo_movimientos (tenant_id, tipo, sala_origen_id, sala_destino_id, lote_id, strain_id, plantas)
      values (v_tenant, 'curado', v_lote.sala_id, p_sala_curado, p_lote_id, r.strain_id, r.plants);
  end loop;
  if not found then raise exception 'El lote no tiene plantas cargadas'; end if;

  update sala_strains set sala_id = p_sala_curado, ingreso_at = hoy_ar() where lote_id = p_lote_id;
  update lotes set estado = 'curado', curado_inicio = hoy_ar(), sala_id = p_sala_curado where id = p_lote_id;
end;
$$;

-- Manicura del día: ahora desde curado.
create or replace function lote_manicura(
  p_lote_id uuid,
  p_items jsonb,
  p_fecha date default null,
  p_operario text default null,
  p_nota text default null
) returns int
language plpgsql as $$
declare
  v_tenant uuid := current_tenant_id();
  v_lote lotes;
  v_item jsonb;
  v_strain uuid;
  v_seco numeric;
  v_trim numeric;
  v_plantas int;
  v_fecha date := coalesce(p_fecha, hoy_ar());
  v_fecha_txt text;
  v_count int := 0;
begin
  select * into v_lote from lotes where id = p_lote_id for update;
  if v_lote.id is null then raise exception 'Lote inexistente'; end if;
  if v_lote.estado <> 'curado' then
    raise exception 'El lote % no está en curado: la manicura se carga desde la sala de curado', v_lote.codigo;
  end if;
  if v_fecha > hoy_ar() then raise exception 'La fecha no puede ser futura'; end if;
  v_fecha_txt := to_char(v_fecha, 'DD/MM');

  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_strain := (v_item->>'strain_id')::uuid;
    v_seco := coalesce(nullif(v_item->>'peso_seco', '')::numeric, 0);
    v_trim := nullif(nullif(v_item->>'peso_trim', '')::numeric, 0);
    v_plantas := nullif(nullif(v_item->>'plantas', '')::int, 0);
    if v_seco < 0 or coalesce(v_trim, 0) < 0 then raise exception 'Los pesos no pueden ser negativos'; end if;
    if v_seco = 0 and v_trim is null then continue; end if;
    if not exists (select 1 from sala_strains where lote_id = p_lote_id and strain_id = v_strain) then
      raise exception 'Esa genética no está en el lote %', v_lote.codigo;
    end if;

    insert into lote_manicuras (tenant_id, lote_id, strain_id, fecha, peso_seco, peso_trim, plantas, operario, nota)
      values (v_tenant, p_lote_id, v_strain, v_fecha, v_seco, v_trim, v_plantas, nullif(trim(p_operario), ''), nullif(p_nota, ''));

    insert into lote_pesajes (tenant_id, lote_id, strain_id, plantas, peso_seco, peso_trim)
      values (
        v_tenant, p_lote_id, v_strain,
        coalesce((select sum(plants)::int from sala_strains where lote_id = p_lote_id and strain_id = v_strain), 0),
        v_seco, v_trim
      )
      on conflict (lote_id, strain_id) do update
        set peso_seco = coalesce(lote_pesajes.peso_seco, 0) + excluded.peso_seco,
            peso_trim = case when excluded.peso_trim is null then lote_pesajes.peso_trim
                             else coalesce(lote_pesajes.peso_trim, 0) + excluded.peso_trim end;

    if v_seco > 0 then
      perform adjust_stock_general(v_strain, 'add', v_seco, 'Manicura lote ' || v_lote.codigo || ' · ' || v_fecha_txt);
    end if;

    insert into cultivo_movimientos (tenant_id, tipo, sala_origen_id, lote_id, strain_id, plantas, gramos, nota)
      values (
        v_tenant, 'stock', v_lote.sala_id, p_lote_id, v_strain, v_plantas, v_seco,
        'Manicura ' || v_fecha_txt
          || coalesce(' · ' || nullif(trim(p_operario), ''), '')
          || case when v_trim is not null then ' · trim ' || v_trim || ' g' else '' end
          || coalesce(' · ' || nullif(p_nota, ''), '')
      );
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then raise exception 'Cargá el peso de al menos una genética'; end if;
  return v_count;
end;
$$;

-- Fin del curado: el lote sale de la sala con lo manicurado y se cierra.
create or replace function lote_terminar_curado(p_lote_id uuid)
returns void
language plpgsql as $$
declare
  v_lote lotes;
begin
  select * into v_lote from lotes where id = p_lote_id for update;
  if v_lote.id is null then raise exception 'Lote inexistente'; end if;
  if v_lote.estado <> 'curado' then raise exception 'El lote % no está en curado', v_lote.codigo; end if;
  if not exists (select 1 from lote_pesajes where lote_id = p_lote_id and coalesce(peso_seco, 0) > 0) then
    raise exception 'Cargá al menos una manicura antes de terminar el curado';
  end if;

  update lote_pesajes lp set plantas = s.plants
    from (select strain_id, sum(plants)::int as plants from sala_strains where lote_id = p_lote_id group by strain_id) s
    where lp.lote_id = p_lote_id and lp.strain_id = s.strain_id;

  insert into cultivo_movimientos (tenant_id, tipo, sala_origen_id, lote_id, nota)
    values (current_tenant_id(), 'stock', v_lote.sala_id, p_lote_id, 'Fin del curado y la manicura');

  delete from sala_strains where lote_id = p_lote_id;
  update lotes set estado = 'cerrado', cerrado_at = now(), sala_id = null where id = p_lote_id;
end;
$$;

-- El lote ya no se cierra desde secado: pasa a curado.
drop function if exists lote_terminar_secado(uuid);

-- Anular una carga de manicura mientras el lote siga abierto (secado o curado).
create or replace function lote_manicura_anular(p_id uuid, p_motivo text)
returns void
language plpgsql as $$
declare
  v_man lote_manicuras;
  v_lote lotes;
  v_strain text;
  v_disp numeric;
begin
  if nullif(trim(p_motivo), '') is null then raise exception 'Indicá el motivo de la anulación'; end if;
  select * into v_man from lote_manicuras where id = p_id for update;
  if v_man.id is null then raise exception 'Carga inexistente'; end if;
  if v_man.anulada_at is not null then raise exception 'Esta carga ya está anulada'; end if;
  select * into v_lote from lotes where id = v_man.lote_id;
  if v_lote.estado not in ('secado', 'curado') then
    raise exception 'El lote % ya se cerró: la carga no se puede anular desde acá', v_lote.codigo;
  end if;
  select name into v_strain from strains where id = v_man.strain_id;

  if v_man.peso_seco > 0 then
    select grams into v_disp from stock_general where tenant_id = v_man.tenant_id and strain_id = v_man.strain_id for update;
    if coalesce(v_disp, 0) < v_man.peso_seco then
      raise exception 'En stock general de % quedan % g y la carga sumó % g (ya se envió a dispensa). Ajustá el stock antes de anular.',
        v_strain, coalesce(v_disp, 0), v_man.peso_seco;
    end if;
    perform adjust_stock_general(
      v_man.strain_id, 'remove', v_man.peso_seco,
      'Anulación manicura lote ' || v_lote.codigo || ' · ' || to_char(v_man.fecha, 'DD/MM') || ' · ' || trim(p_motivo)
    );
  end if;

  update lote_pesajes
    set peso_seco = greatest(0, coalesce(peso_seco, 0) - v_man.peso_seco),
        peso_trim = case when v_man.peso_trim is null then peso_trim
                         else nullif(greatest(0, coalesce(peso_trim, 0) - v_man.peso_trim), 0) end
    where lote_id = v_man.lote_id and strain_id = v_man.strain_id;

  update lote_manicuras
    set anulada_at = now(), anulada_by = auth.uid(), anulada_motivo = trim(p_motivo)
    where id = p_id;

  insert into cultivo_movimientos (tenant_id, tipo, sala_origen_id, lote_id, strain_id, plantas, gramos, nota)
    values (
      v_man.tenant_id, 'ajuste', v_lote.sala_id, v_man.lote_id, v_man.strain_id, v_man.plantas, -v_man.peso_seco,
      'Anulada la manicura del ' || to_char(v_man.fecha, 'DD/MM') || ' · ' || trim(p_motivo)
    );
end;
$$;
