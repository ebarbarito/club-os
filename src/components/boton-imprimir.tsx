'use client';

// Botón "Imprimir": imprime lo marcado con .print-area en la página actual
// (el resto se oculta al imprimir; ver @media print en globals.css).
export function BotonImprimir({ label = 'Imprimir', className = '' }: { label?: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={`print-hide inline-flex items-center gap-1.5 rounded-lg border border-line-2 bg-surface px-4 py-2 text-sm font-semibold text-text hover:border-accent hover:text-accent ${className}`}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2" />
        <path d="M6 14h12v7H6z" />
      </svg>
      {label}
    </button>
  );
}

// Encabezado que solo aparece en la hoja impresa.
export function EncabezadoImpresion({ club, titulo, detalle }: { club?: string | null; titulo: string; detalle?: string[] }) {
  const ahora = new Date().toLocaleString('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Argentina/Buenos_Aires',
  });
  return (
    <div className="hidden print:block mb-3 border-b border-black/20 pb-2 text-black">
      <div className="flex items-start justify-between gap-4">
        <div>
          {club && <p className="text-xs uppercase tracking-wide text-black/60">{club}</p>}
          <p className="text-lg font-bold">{titulo}</p>
          {detalle && detalle.length > 0 && <p className="text-xs text-black/70">{detalle.join(' · ')}</p>}
        </div>
        <p className="text-xs text-black/70">{ahora}</p>
      </div>
    </div>
  );
}
