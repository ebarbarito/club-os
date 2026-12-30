// Recorrido del cultivo: madres y esquejes → vege → flora → secado → curado → stock.
// El lote (tanda) nace al cortar los esquejes de las madres y viaja hasta
// stock con el mismo número (migraciones 0064 y 0070). Su código sigue la
// planilla de trazabilidad: GL-CUL-013; al entrar a flora se muestra con la
// sala ("GL-CUL-013 · 420").

export type TipoSala = 'madres' | 'vege' | 'flora' | 'secado' | 'curado';

export const TIPOS_SALA: { value: TipoSala; label: string; etapa: 'vegetativo' | 'floracion' | 'secado' }[] = [
  { value: 'madres', label: 'Madres y esquejes', etapa: 'vegetativo' },
  { value: 'vege', label: 'Vegetativo', etapa: 'vegetativo' },
  { value: 'flora', label: 'Floración', etapa: 'floracion' },
  { value: 'secado', label: 'Secado', etapa: 'secado' },
  { value: 'curado', label: 'Curado y manicura', etapa: 'secado' },
];

export function tipoLabel(tipo: string) {
  return TIPOS_SALA.find((t) => t.value === tipo)?.label ?? tipo;
}

export const TIPO_COLOR: Record<string, 'green' | 'blue' | 'purple' | 'amber'> = {
  madres: 'blue',
  vege: 'green',
  flora: 'purple',
  secado: 'amber',
  curado: 'amber',
};

// A qué tipo de sala se pueden pasar las plantas desde cada tipo.
export const DESTINOS: Record<string, TipoSala[]> = {
  madres: ['vege', 'flora'],
  vege: ['flora'],
};

// Código de un lote con el prefijo del club (el mismo que arma la base).
export function codigoLote(numero: number, prefijo: string | null | undefined) {
  return `${prefijo || 'CUL'}-${String(numero).padStart(3, '0')}`;
}

// Sigla corta de una sala para el nombre del lote: "Floración Sala 3" → "S3",
// "420" → "420", "Invernadero" → "Invernadero".
export function siglaSala(nombre: string | null | undefined): string {
  if (!nombre) return '';
  const m = nombre.match(/sala\s*(\d+)/i);
  if (m) return `S${m[1]}`;
  return nombre.trim();
}

// Nombre del lote como se muestra: el código, y desde que entró a flora,
// la sala ("GL-CUL-013 · 420").
export function nombreLote(codigo: string, salaFlora: string | null | undefined) {
  const sigla = siglaSala(salaFlora);
  return sigla ? `${codigo} · ${sigla}` : codigo;
}

export const ESTADO_LOTE: Record<string, { label: string; color: 'blue' | 'green' | 'purple' | 'amber' | 'gray' }> = {
  esquejes: { label: 'Esquejes', color: 'blue' },
  vege: { label: 'En vege', color: 'green' },
  flora: { label: 'En flora', color: 'purple' },
  secado: { label: 'En secado', color: 'amber' },
  curado: { label: 'En curado', color: 'amber' },
  cerrado: { label: 'Cerrado', color: 'gray' },
};

// Fecha de hoy en Argentina, "YYYY-MM-DD".
export function hoyAR(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
}

function aUTC(fecha: string) {
  const [y, m, d] = fecha.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

// Día de la etapa, como lo cuenta el club: el día de ingreso es el día 0
// (al pasar a flora, "día 0 de 65").
export function diaDeEtapa(inicio: string | null | undefined): number {
  if (!inicio) return 0;
  return Math.max(0, Math.round((aUTC(hoyAR()) - aUTC(inicio)) / 86_400_000));
}

// Días de flora por defecto de un lote nuevo.
export const DIAS_FLORA_DEFAULT = 65;

export function diasEntre(desde: string, hasta: string): number {
  return Math.max(0, Math.round((aUTC(hasta) - aUTC(desde)) / 86_400_000));
}

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(aUTC(fecha) + dias * 86_400_000);
  return d.toISOString().slice(0, 10);
}

// "2026-11-03" → "03/11/2026", sin pasar por zonas horarias.
export function fmtFecha(fecha: string | null | undefined): string {
  if (!fecha) return '—';
  const [y, m, d] = fecha.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function fmtGramos(g: number | null | undefined): string {
  if (g == null) return '—';
  if (g >= 1000) return `${(g / 1000).toLocaleString('es-AR', { maximumFractionDigits: 2 })} kg`;
  return `${g.toLocaleString('es-AR', { maximumFractionDigits: 1 })} g`;
}

// Fila de plantas de una sala (tabla sala_strains).
export type GrupoPlantas = {
  id: string;
  strainId: string;
  strainName: string;
  plants: number;
  loteId: string | null;
  loteCodigo: string | null;
  esMadre: boolean;
  ingresoAt: string;
};

export type LoteResumen = {
  id: string;
  numero: number;
  codigo: string;
  estado: 'esquejes' | 'vege' | 'flora' | 'secado' | 'curado' | 'cerrado';
  salaId: string | null;
  salaFloraId: string | null;
  salaDestinoId: string | null;
  corteFecha: string | null;
  floraInicio: string | null;
  diasFlora: number;
  secadoInicio: string | null;
  curadoInicio: string | null;
  notas: string | null;
};

// Cosecha de una genética: lo que va a secado y lo que se deriva.
export type ItemCosecha = {
  strainId: string;
  pesoHumedo: number | null;
  extraccionPlantas: number;
  aceitePlantas: number;
};
