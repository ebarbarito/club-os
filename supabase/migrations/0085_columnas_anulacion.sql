-- Aplica la parte de columnas de 0057 que había quedado sin correr en la
-- base (ya aplicada el 28/12): ledger.anulado y proveedor_pagos.receipt_number.
-- Sin ellas fallaban en silencio el control de saldo al pagar a proveedores,
-- la anulación de movimientos y la cuenta de sueldos de Empleados.
alter table ledger add column if not exists anulado boolean not null default false;
alter table proveedor_pagos add column if not exists receipt_number integer;
