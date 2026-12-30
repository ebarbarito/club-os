'use client';

import { useState, useTransition, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { money, fmtDate } from '@/lib/format';
import { PaymentSplitEditor, newPaymentLine, type PaymentAccount, type PaymentLine } from '@/components/payment-split';
import { createPagoComprobante } from '../../../actions';

// Formatea en USD
function fmtUSD(n: number) {
  return 'USD ' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
// Saldo mostrado al usuario (en la moneda original del comprobante)
function displaySaldo(comp: ComprobantePendiente) {
  return comp.moneda === 'USD' ? comp.saldo / (comp.tipo_cambio || 1) : comp.saldo;
}
// Monto visual → monto que se guarda en saldo (misma unidad que comp.saldo)
function montoToSend(montoDisplay: number, comp: ComprobantePendiente) {
  // Para datos históricos USD: saldo está en ARS, tipo_cambio > 1 → multiplicar
  // Para datos nuevos USD: saldo en USD, tipo_cambio = 1 → sin cambio
  return comp.moneda === 'USD' ? montoDisplay * (comp.tipo_cambio || 1) : montoDisplay;
}

const inputCls = 'w-full rounded-lg border border-line-2 px-3 py-2 text-sm outline-none focus:border-accent';
const labelCls = 'block text-xs font-medium text-text-soft mb-1';

type ComprobantePendiente = {
  id: string;
  tipo: 'factura' | 'nota_credito';
  fecha: string;
  punto_venta: string;
  numero: string;
  total: number;
  saldo: number;      // en la moneda original del comprobante
  moneda: 'ARS' | 'USD';
  tipo_cambio: number;
};

type Seleccion = {
  checked: boolean;
  monto: string;
};

function initSelecciones(
  comprobantes: ComprobantePendiente[],
  defaultMonto: (c: ComprobantePendiente) => number,
): Record<string, Seleccion> {
  return Object.fromEntries(
    comprobantes.map((c) => [c.id, { checked: false, monto: String(defaultMonto(c)) }]),
  );
}

export function PagoForm({
  proveedorId,
  proveedorName,
  facturas,
  notasCredito,
  accounts,
}: {
  proveedorId: string;
  proveedorName: string;
  facturas: ComprobantePendiente[];
  notasCredito: ComprobantePendiente[];
  accounts: PaymentAccount[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [fecha, setFecha] = useState(new Date().toISOString().split('T')[0]);
  const [notas, setNotas] = useState('');
  // De qué caja sale el pago: hay que elegirlo siempre que haya un pago.
  const [caja, setCaja] = useState<'diaria' | 'general' | ''>('');
  // Pago de facturas en dólares: cuenta en USD y cotización (para el valor en pesos).
  const cuentasUSD = accounts.filter((a) => a.currency !== 'ARS');
  const [usdCuentaId, setUsdCuentaId] = useState(cuentasUSD[0]?.id ?? '');
  const [usdCotizacion, setUsdCotizacion] = useState(String(cuentasUSD[0]?.exchange_rate || 1));

  // Facturas seleccionadas — iniciadas con todas chequeadas
  const [selFacturas, setSelFacturas] = useState<Record<string, Seleccion>>(() =>
    Object.fromEntries(
      facturas.map((c) => [c.id, { checked: false, monto: '' }]),
    ),
  );

  // NCs seleccionadas — iniciadas sin checkear; monto = -saldo (el crédito disponible positivo)
  const [selNCs, setSelNCs] = useState<Record<string, Seleccion>>(() =>
    initSelecciones(notasCredito, (c) => Math.abs(c.saldo)),
  );

  const [payments, setPayments] = useState<PaymentLine[]>(() => [newPaymentLine(accounts)]);

  // ── Totales ─────────────────────────────────────────────────────────────────

  // Totales en ARS (facturas ARS checked)
  const totalFacturasARS = useMemo(
    () => facturas
      .filter((c) => c.moneda === 'ARS' && selFacturas[c.id]?.checked)
      .reduce((sum, c) => sum + (Number(selFacturas[c.id].monto) || 0), 0),
    [selFacturas, facturas],
  );
  // Totales en USD (facturas USD checked, display en USD)
  const totalFacturasUSD = useMemo(
    () => facturas
      .filter((c) => c.moneda === 'USD' && selFacturas[c.id]?.checked)
      .reduce((sum, c) => sum + (Number(selFacturas[c.id].monto) || 0), 0),
    [selFacturas, facturas],
  );

  const totalNCs = useMemo(
    () =>
      Object.values(selNCs)
        .filter((s: Seleccion) => s.checked)
        .reduce((sum: number, s: Seleccion) => sum + (Number(s.monto) || 0), 0),
    [selNCs],
  );

  // Compat: totalFacturas en ARS (para validación del pago en efectivo ARS)
  const totalFacturas = totalFacturasARS;
  // Lo que debe pagarse en efectivo/transferencia (solo ARS)
  const totalEfectivo = Math.max(0, totalFacturasARS - totalNCs);

  const totalPagos = payments.reduce(
    (sum: number, l: PaymentLine) => sum + (Number(l.amount) || 0) * (Number(l.exchangeRate) || 1),
    0,
  );

  // ── Facturas: check all ──────────────────────────────────────────────────────

  const checkedFacturasCount = Object.values(selFacturas).filter((s: Seleccion) => s.checked).length;
  const allFacturasChecked = checkedFacturasCount === facturas.length;
  const someFacturasChecked = checkedFacturasCount > 0 && !allFacturasChecked;

  function toggleAllFacturas() {
    setSelFacturas((prev: Record<string, Seleccion>) => {
      const next = { ...prev };
      const shouldCheck = !allFacturasChecked;
      for (const id of Object.keys(next)) next[id] = { ...next[id], checked: shouldCheck };
      return next;
    });
  }

  function toggleFactura(id: string) {
    setSelFacturas((prev: Record<string, Seleccion>) => ({
      ...prev,
      [id]: { ...prev[id], checked: !prev[id].checked },
    }));
  }

  function setMontoFactura(id: string, value: string) {
    setSelFacturas((prev: Record<string, Seleccion>) => ({ ...prev, [id]: { ...prev[id], monto: value } }));
  }

  // ── NCs: toggle ─────────────────────────────────────────────────────────────

  function toggleNC(id: string) {
    setSelNCs((prev: Record<string, Seleccion>) => ({
      ...prev,
      [id]: { ...prev[id], checked: !prev[id].checked },
    }));
  }

  function setMontoNC(id: string, value: string) {
    setSelNCs((prev: Record<string, Seleccion>) => ({ ...prev, [id]: { ...prev[id], monto: value } }));
  }

  // ── Submit ──────────────────────────────────────────────────────────────────

  function submit() {
    setError(null);

    const facturaItems = facturas
      .filter((c) => selFacturas[c.id]?.checked)
      .map((c) => ({
        comprobante_id: c.id,
        monto: montoToSend(Number(selFacturas[c.id].monto) || 0, c),
        tipo: 'factura' as const,
      }))
      .filter((item) => item.monto > 0);

    const ncItems = notasCredito
      .filter((c) => selNCs[c.id]?.checked)
      .map((c) => ({ comprobante_id: c.id, monto: Number(selNCs[c.id].monto) || 0, tipo: 'nota_credito' as const }))
      .filter((item) => item.monto > 0);

    if (facturaItems.length === 0) {
      setError('Seleccioná al menos una factura con monto mayor a cero');
      return;
    }

    // Validar NCs no excedan disponible
    for (const item of ncItems) {
      const nc = notasCredito.find((c) => c.id === item.comprobante_id);
      if (nc && item.monto > Math.abs(nc.saldo)) {
        setError(`Nota de crédito ${nc.punto_venta}-${nc.numero}: el monto aplicado (${money(item.monto)}) supera el crédito disponible (${money(Math.abs(nc.saldo))})`);
        return;
      }
    }

    // Si hay pago en efectivo, validar que los medios de pago coincidan
    if (totalEfectivo > 0) {
      const diff = Math.abs(totalEfectivo - totalPagos);
      if (diff > 1) {
        setError(
          `El total de los medios de pago (${money(totalPagos)}) no coincide con el efectivo a pagar (${money(totalEfectivo)})`,
        );
        return;
      }
      if (totalPagos <= 0) {
        setError('Ingresá los montos en las formas de pago');
        return;
      }
    }

    const hayPago = totalEfectivo > 0 || totalFacturasUSD > 0;
    if (totalFacturasUSD > 0) {
      if (!usdCuentaId) {
        setError('Elegí de qué cuenta en dólares sale el pago');
        return;
      }
      if (!(Number(usdCotizacion) > 0)) {
        setError('Cargá la cotización del dólar');
        return;
      }
    }
    if (hayPago && !caja) {
      setError('Elegí de qué caja sale el pago: caja diaria o caja general');
      return;
    }

    const pagosARS =
      totalEfectivo > 0
        ? payments
            .filter((p: PaymentLine) => p.accountId && Number(p.amount) > 0)
            .map((p: PaymentLine) => ({
              account_id: p.accountId,
              amount: (Number(p.amount) || 0) * (Number(p.exchangeRate) || 1),
              exchange_rate: Number(p.exchangeRate) || 1,
            }))
        : [];
    // Dólares: amount va en pesos (USD × cotización); en caja descuenta los USD.
    const pagosUSD =
      totalFacturasUSD > 0
        ? [{ account_id: usdCuentaId, amount: totalFacturasUSD * Number(usdCotizacion), exchange_rate: Number(usdCotizacion) }]
        : [];

    startTransition(async () => {
      const res = await createPagoComprobante(proveedorId, {
        fecha,
        total: totalEfectivo,   // solo el efectivo real
        notas,
        impacta_caja: caja === 'diaria',
        items: [...facturaItems, ...ncItems],
        payments: [...pagosARS, ...pagosUSD],
      });

      if (res?.error) { setError(res.error); return; }
      router.replace(`/panel/proveedores/${proveedorId}`);
      router.refresh();
    });
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <p className="text-xs text-text-mute mb-1">
          ←{' '}
          <a href={`/panel/proveedores/${proveedorId}`} className="hover:text-accent">
            Volver a {proveedorName}
          </a>
        </p>
        <h1 className="font-display text-2xl font-bold text-text">Registrar pago</h1>
        <p className="text-text-soft text-sm">{proveedorName}</p>
      </div>

      {/* Fecha */}
      <div className="rounded-xl border border-line-2 bg-surface p-4 max-w-xs">
        <label className={labelCls}>Fecha *</label>
        <input
          type="date"
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
          className={inputCls}
        />
      </div>

      {/* Comprobantes a cancelar */}
      <div className="rounded-xl border border-line-2 overflow-hidden">
        <div className="bg-surface-2 px-4 py-2 border-b border-line">
          <p className="text-xs font-semibold text-text-soft uppercase tracking-wide">
            Facturas a cancelar
          </p>
        </div>

        {facturas.length === 0 ? (
          <div className="p-8 text-center text-text-soft text-sm">
            No hay facturas con saldo pendiente.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-2/50 text-text-soft text-xs">
                <th className="px-4 py-2 text-left w-8">
                  <input
                    type="checkbox"
                    checked={allFacturasChecked}
                    ref={(el) => { if (el) el.indeterminate = someFacturasChecked; }}
                    onChange={toggleAllFacturas}
                    className="cursor-pointer"
                  />
                </th>
                <th className="px-4 py-2 text-left font-medium">Fecha</th>
                <th className="px-4 py-2 text-left font-medium">Nro.</th>
                <th className="px-4 py-2 text-right font-medium">Total</th>
                <th className="px-4 py-2 text-right font-medium">Saldo pendiente</th>
                <th className="px-4 py-2 text-right font-medium">Monto a pagar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {facturas.map((comp) => {
                const sel = selFacturas[comp.id];
                const nro = `${comp.punto_venta}-${comp.numero}`;
                return (
                  <tr
                    key={comp.id}
                    className={`transition-colors ${sel.checked ? 'bg-accent/5' : 'opacity-50'}`}
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={sel.checked}
                        onChange={() => toggleFactura(comp.id)}
                        className="cursor-pointer"
                      />
                    </td>
                    <td className="px-4 py-3 text-text-soft tabular-nums">{fmtDate(comp.fecha)}</td>
                    <td className="px-4 py-3 font-mono text-xs text-text">{nro}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-red font-medium">
                      {comp.moneda === 'USD' ? fmtUSD(comp.total) : money(comp.total)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-red">
                      {comp.moneda === 'USD' ? fmtUSD(displaySaldo(comp)) : money(comp.saldo)}
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min="0"
                        max={displaySaldo(comp)}
                        step="0.01"
                        value={sel.monto}
                        onChange={(e) => setMontoFactura(comp.id, e.target.value)}
                        disabled={!sel.checked}
                        placeholder={comp.moneda === 'USD' ? 'USD' : ''}
                        className="w-full rounded-lg border border-line-2 px-2 py-1 text-sm outline-none focus:border-accent text-right tabular-nums disabled:opacity-40"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-line bg-surface-2 text-sm font-semibold">
                <td className="px-4 py-2" colSpan={4} />
                <td className="px-4 py-2 text-right text-text-soft text-xs">Total facturas</td>
                <td className="px-4 py-2 text-right tabular-nums text-red">
                  <span className="flex flex-col items-end gap-0.5">
                    {totalFacturasARS > 0 && <span>{money(totalFacturasARS)}</span>}
                    {totalFacturasUSD > 0 && <span>{fmtUSD(totalFacturasUSD)}</span>}
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      {/* Notas de crédito disponibles */}
      {notasCredito.length > 0 && (
        <div className="rounded-xl border border-emerald-600/30 overflow-hidden">
          <div className="bg-emerald-50 dark:bg-emerald-900/20 px-4 py-2 border-b border-emerald-600/20">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wide">
              Notas de crédito disponibles
            </p>
            <p className="text-xs text-text-mute mt-0.5">
              Podés aplicar créditos del proveedor para reducir el importe a pagar en efectivo.
            </p>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-2/50 text-text-soft text-xs">
                <th className="px-4 py-2 text-left w-8" />
                <th className="px-4 py-2 text-left font-medium">Fecha</th>
                <th className="px-4 py-2 text-left font-medium">Nro.</th>
                <th className="px-4 py-2 text-right font-medium">Total NC</th>
                <th className="px-4 py-2 text-right font-medium">Crédito disponible</th>
                <th className="px-4 py-2 text-right font-medium">Monto a aplicar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {notasCredito.map((nc) => {
                const sel = selNCs[nc.id];
                const nro = `${nc.punto_venta}-${nc.numero}`;
                const credito = Math.abs(nc.saldo);
                return (
                  <tr
                    key={nc.id}
                    className={`transition-colors ${sel.checked ? 'bg-emerald-600/5' : 'opacity-50'}`}
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={sel.checked}
                        onChange={() => toggleNC(nc.id)}
                        className="cursor-pointer"
                      />
                    </td>
                    <td className="px-4 py-3 text-text-soft tabular-nums">{fmtDate(nc.fecha)}</td>
                    <td className="px-4 py-3 font-mono text-xs text-text">{nro}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
                      {money(nc.total)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                      {money(credito)}
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min="0"
                        max={credito}
                        step="0.01"
                        value={sel.monto}
                        onChange={(e) => setMontoNC(nc.id, e.target.value)}
                        disabled={!sel.checked}
                        className="w-full rounded-lg border border-line-2 px-2 py-1 text-sm outline-none focus:border-accent text-right tabular-nums disabled:opacity-40"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {totalNCs > 0 && (
              <tfoot>
                <tr className="border-t border-line bg-emerald-50 dark:bg-emerald-900/20 text-sm font-semibold">
                  <td className="px-4 py-2" colSpan={4} />
                  <td className="px-4 py-2 text-right text-text-soft text-xs">Total NC aplicadas</td>
                  <td className="px-4 py-2 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                    − {money(totalNCs)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      {/* Resumen antes de pago */}
      {(totalFacturasARS > 0 || totalFacturasUSD > 0 || totalNCs > 0) && (
        <div className="rounded-xl border border-line-2 bg-surface-2 px-4 py-3 space-y-1 text-sm">
          {totalFacturasARS > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-text-soft">
                {totalNCs > 0 ? `ARS: ${money(totalFacturasARS)} − NC ${money(totalNCs)} =` : 'Total a pagar (ARS):'}
              </span>
              <span className={`text-lg font-bold tabular-nums ${totalEfectivo > 0 ? 'text-text' : 'text-emerald-600'}`}>
                {totalEfectivo > 0 ? money(totalEfectivo) : `${money(Math.abs(totalEfectivo))} a favor`}
              </span>
            </div>
          )}
          {totalFacturasUSD > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-text-soft">Total a pagar (USD):</span>
              <span className="text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {fmtUSD(totalFacturasUSD)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Forma de pago — solo si hay efectivo a pagar */}
      {totalEfectivo > 0 && (
        <div className="rounded-xl border border-line-2 bg-surface p-4 space-y-3">
          <p className="text-xs font-semibold text-text-soft uppercase tracking-wide">Forma de pago</p>
          <PaymentSplitEditor accounts={accounts} lines={payments} onChange={setPayments} />

          {totalEfectivo > 0 && Math.abs(totalEfectivo - totalPagos) > 1 && (
            <p className="text-xs text-amber-600 bg-amber-50 dark:bg-amber-900/20 rounded-lg px-3 py-2">
              Diferencia: {money(Math.abs(totalEfectivo - totalPagos))} —{' '}
              el total de formas de pago debe coincidir con {money(totalEfectivo)}.
            </p>
          )}
        </div>
      )}

      {totalEfectivo === 0 && totalFacturas > 0 && totalNCs >= totalFacturas && (
        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-600/30 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400">
          Las notas de crédito cubren el total de las facturas seleccionadas. No es necesario registrar pago en efectivo.
        </div>
      )}

      {/* Pago en dólares (facturas en USD) */}
      {totalFacturasUSD > 0 && (
        <div className="rounded-xl border border-line-2 bg-surface p-4 space-y-3">
          <p className="text-xs font-semibold text-text-soft uppercase tracking-wide">Pago en dólares</p>
          {cuentasUSD.length === 0 ? (
            <p className="text-sm text-red">No hay ninguna cuenta en dólares activa (Configuración → Cuentas).</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className={labelCls}>Sale de la cuenta</label>
                <select
                  value={usdCuentaId}
                  onChange={(e) => {
                    setUsdCuentaId(e.target.value);
                    const cta = cuentasUSD.find((a) => a.id === e.target.value);
                    if (cta) setUsdCotizacion(String(cta.exchange_rate || 1));
                  }}
                  className={inputCls}
                >
                  {cuentasUSD.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Monto (USD)</label>
                <p className="rounded-lg border border-line-2 bg-surface-2 px-3 py-2 text-sm font-semibold tabular-nums">
                  {fmtUSD(totalFacturasUSD)}
                </p>
              </div>
              <div>
                <label className={labelCls}>Cotización (para el valor en pesos)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={usdCotizacion}
                  onChange={(e) => setUsdCotizacion(e.target.value)}
                  className={inputCls}
                />
                <p className="text-text-mute text-xs mt-1">≈ {money(totalFacturasUSD * (Number(usdCotizacion) || 0))}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* De qué caja sale el pago */}
      {(totalEfectivo > 0 || totalFacturasUSD > 0) && (
        <div className="rounded-xl border border-line-2 bg-surface p-4">
          <p className="mb-2 text-xs font-semibold text-text-soft uppercase tracking-wide">¿De qué caja sale el pago?</p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { v: 'diaria', t: 'Caja diaria', d: 'Descuenta del turno abierto del día' },
                { v: 'general', t: 'Caja general', d: 'Descuenta de la caja general' },
              ] as const
            ).map((o) => (
              <button
                key={o.v}
                type="button"
                onClick={() => setCaja(o.v)}
                className={`flex-1 min-w-48 rounded-lg border-2 px-4 py-2.5 text-left ${
                  caja === o.v ? 'border-accent bg-accent/5' : 'border-line-2 hover:border-accent/50'
                }`}
              >
                <span className="block text-sm font-semibold text-text">
                  {caja === o.v ? '● ' : '○ '}
                  {o.t}
                </span>
                <span className="block text-xs text-text-mute">{o.d}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Notas */}
      <div>
        <label className={labelCls}>Notas / observaciones</label>
        <textarea
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          rows={2}
          className={inputCls}
          placeholder="Opcional"
        />
      </div>

      {error && <p className="text-red text-sm">{error}</p>}

      <div className="flex gap-3">
        <a
          href={`/panel/proveedores/${proveedorId}`}
          className="flex-1 rounded-lg border border-line-2 text-text-soft text-sm font-semibold py-2.5 text-center hover:border-accent hover:text-accent"
        >
          Cancelar
        </a>
        <button
          type="button"
          onClick={submit}
          disabled={pending || (facturas.length === 0 && notasCredito.length === 0)}
          className="flex-1 rounded-lg bg-accent text-white font-semibold text-sm py-2.5 disabled:opacity-60"
        >
          {pending
            ? 'Guardando…'
            : (totalFacturasARS > 0 || totalFacturasUSD > 0)
            ? `Registrar pago${[totalEfectivo > 0 ? money(totalEfectivo) : '', totalFacturasUSD > 0 ? fmtUSD(totalFacturasUSD) : ''].filter(Boolean).map(s => ` − ${s}`).join('')}`
            : 'Registrar pago'}
        </button>
      </div>
    </div>
  );
}
