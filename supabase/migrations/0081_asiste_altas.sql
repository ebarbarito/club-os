-- Quién aparece en la tablet como responsable que acompaña un alta.
-- Por defecto todo el equipo; se puede sacar a alguien (ej. una cuenta
-- técnica) sin tocar su acceso al panel.
alter table profiles add column if not exists asiste_altas boolean not null default true;

update profiles p
   set asiste_altas = false
  from tenants t
 where t.id = p.tenant_id and t.slug = 'greenlevel' and p.name = 'Ezequiel Barbarito';

select p.name, p.asiste_altas from profiles p join tenants t on t.id = p.tenant_id where t.slug = 'greenlevel' order by 1;
