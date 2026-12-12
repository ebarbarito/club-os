-- Green Level: las genéticas vuelven a manejarse por gramo.
-- El 07/12 (15:20 a 15:26) el stock de dispensa de las genéticas se pasó a
-- "paquetes de 5 g" y desde entonces se cargó precio y cantidad por paquete
-- (precio = 5 × precio por gramo). Esto lo vuelve a gramos:
--   * Precio de catálogo: precio de 5 g / 5 (ej. 60.000 → 12.000 por gramo).
--   * Stock dispensa: paquetes × 5 (lo que hay hoy, contado en paquetes).
--     Queda un ajuste en el historial ("Vuelta a gramos").
--   * Renglones de dispensa cargados por paquete (precio ≥ 30.000): cantidad
--     × 5 y precio / 5; el importe de cada renglón no cambia.
-- Stock general no se toca (está en 0 y nunca se pasó a paquetes).

do $$
declare
  v_tenant uuid := (select id from tenants where slug = 'greenlevel');
  v_ahora timestamptz := now();
  r record;
begin
  -- 1. Stock dispensa de las genéticas convertidas el 07/12 (las del ajuste
  --    "PAQUETES DE 5 G" / "nueva" de ese día), con constancia en el historial.
  for r in
    select st.strain_id, s.name, st.grams
      from stock st
      join strains s on s.id = st.strain_id
     where s.tenant_id = v_tenant and s.item_type = 'genetica'
       and exists (
         select 1 from audit_log a
          where a.tenant_id = v_tenant and a.entity_type = 'stock_dispensa' and a.entity_id = s.id
            and a.created_at >= '2026-12-07' and a.created_at < '2026-12-08'
       )
  loop
    update stock set grams = r.grams * 5 where strain_id = r.strain_id;
    if r.grams <> 0 then
      insert into stock_movements (tenant_id, strain_id, type, quantity, note, created_at)
        values (v_tenant, r.strain_id, 'ajuste', r.grams * 4, 'Vuelta a gramos (paquetes de 5 g × 5)', v_ahora);
      insert into audit_log (tenant_id, entity_type, entity_id, change_type, description, reason, created_at)
        values (v_tenant, 'stock_dispensa', r.strain_id, 'edicion',
                'Ajuste de stock dispensa — ' || r.name || ': ' || r.grams || ' → ' || r.grams * 5,
                'Vuelta a gramos (paquetes de 5 g × 5)', v_ahora);
    end if;
  end loop;

  -- 2. Renglones de dispensa cargados por paquete de 5 g.
  update dispensa_items di
     set quantity = di.quantity * 5,
         unit_price = di.unit_price / 5
    from strains s
   where s.id = di.strain_id and s.tenant_id = v_tenant and s.item_type = 'genetica'
     and di.unit_price >= 30000;

  -- 3. Precio de catálogo por gramo.
  update strains
     set price_per_gram = price_per_gram / 5
   where tenant_id = v_tenant and item_type = 'genetica' and price_per_gram >= 30000;
end $$;
