'use client';

import { useState } from 'react';
import { money } from '@/lib/format';
import { PASO_GRAMOS, unidadPrecio } from '@/lib/pedidos/reglas';
import { FichaIlustrativa } from '@/components/ficha-ilustrativa';
import { FotoEnPreparacion } from '@/components/foto-en-preparacion';
import { useStore } from './store';
import { ImageCarousel } from './image-carousel';
import { Eyebrow } from './eyebrow';
import type { CatalogItem } from '@/lib/public/get-catalog';

const TYPES = ['Todos', 'Indica', 'Sativa', 'Híbrida', 'Alto CBD'];

function sinAcentos(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// Catálogo del sitio de socios, igual que en la tablet: solapas Genéticas /
// Accesorios, buscador por nombre, ficha ilustrativa para las genéticas sin
// foto y accesorios en lista con la foto desplegable. Solo muestra lo que se
// puede reservar.
export function CatalogSection({ catalog }: { catalog: CatalogItem[] }) {
  const [seccion, setSeccion] = useState<'geneticas' | 'accesorios'>('geneticas');
  const [type, setType] = useState('Todos');
  const [busqueda, setBusqueda] = useState('');
  const [abierto, setAbierto] = useState<string | null>(null);
  const { addToCart } = useStore();
  const [cantidad, setCantidad] = useState<Record<string, number>>({});

  const geneticas = catalog.filter((c) => c.esGenetica);
  const accesorios = catalog.filter((c) => !c.esGenetica);
  const termino = sinAcentos(busqueda.trim());
  const coincide = (c: CatalogItem) => !termino || sinAcentos(c.name).includes(termino);
  const genVisibles = geneticas.filter((c) => (type === 'Todos' || c.type === type) && coincide(c));
  const accVisibles = accesorios.filter(coincide);

  function agregar(item: CatalogItem) {
    const n = cantidad[item.id] ?? 0;
    if (n <= 0) return;
    addToCart(
      { strainId: item.id, name: item.name, pricePerGram: item.price_per_gram, esGenetica: item.esGenetica, max: item.maxGrams },
      n,
    );
    setCantidad((prev) => ({ ...prev, [item.id]: 0 }));
  }

  function stepper(item: CatalogItem, chico = false) {
    const paso = item.esGenetica ? PASO_GRAMOS : 1;
    const unidad = item.esGenetica ? 'g' : 'u.';
    const n = cantidad[item.id] ?? 0;
    const tam = chico ? 'h-9 w-9' : 'h-9 w-9';
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={n <= 0}
          onClick={() => setCantidad((prev) => ({ ...prev, [item.id]: Math.max(0, (prev[item.id] ?? 0) - paso) }))}
          className={`${tam} rounded-lg border border-line-2 text-lg font-bold disabled:opacity-40`}
          aria-label={`Restar ${paso} ${unidad}`}
        >
          −
        </button>
        <span className="w-12 text-center text-sm font-semibold tabular-nums">
          {n} {unidad}
        </span>
        <button
          type="button"
          disabled={n + paso > item.maxGrams}
          onClick={() => setCantidad((prev) => ({ ...prev, [item.id]: (prev[item.id] ?? 0) + paso }))}
          className={`${tam} rounded-lg border border-accent text-lg font-bold text-accent disabled:opacity-40`}
          aria-label={`Sumar ${paso} ${unidad}`}
        >
          +
        </button>
        <button
          type="button"
          disabled={n <= 0}
          onClick={() => agregar(item)}
          className="flex-1 rounded-lg bg-accent text-white text-sm font-semibold px-3 py-2 disabled:opacity-50"
        >
          Reservar
        </button>
      </div>
    );
  }

  return (
    <section id="geneticas" className="py-16 px-6 max-w-6xl mx-auto">
      <Eyebrow>Catálogo</Eyebrow>
      <h2 className="font-display text-3xl font-bold text-text mb-2">
        {seccion === 'geneticas' ? 'Genéticas' : 'Accesorios'}
      </h2>
      <p className="text-text-soft mb-6">Catálogo disponible para socios validados.</p>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex rounded-xl border border-line-2 bg-surface p-1">
          {(['geneticas', 'accesorios'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setSeccion(s);
                setBusqueda('');
                setAbierto(null);
              }}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${seccion === s ? 'bg-accent text-white' : 'text-text-soft'}`}
            >
              {s === 'geneticas' ? `Genéticas (${geneticas.length})` : `Accesorios (${accesorios.length})`}
            </button>
          ))}
        </div>
        <div className="relative min-w-56 flex-1">
          <svg
            viewBox="0 0 24 24"
            className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-text-mute"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder={seccion === 'geneticas' ? 'Buscar genética por nombre' : 'Buscar accesorio por nombre'}
            autoComplete="off"
            className="w-full rounded-xl border border-line-2 bg-surface py-2 pl-10 pr-9 text-sm outline-none focus:border-accent"
          />
          {busqueda && (
            <button
              type="button"
              onClick={() => setBusqueda('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 px-1 text-lg text-text-mute"
              aria-label="Borrar búsqueda"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {seccion === 'geneticas' ? (
        <>
          <div className="flex gap-2 mb-6 flex-wrap">
            {TYPES.map((t) => (
              <button
                key={t}
                onClick={() => setType(t)}
                className={`rounded-full px-3 py-1.5 text-sm border ${
                  type === t ? 'border-accent text-accent font-semibold' : 'border-line-2 text-text-soft'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {genVisibles.map((item) => (
              <div key={item.id} className="flex flex-col rounded-xl border border-line bg-surface p-4">
                {item.images.length === 0 ? (
                  <FichaIlustrativa nombre={item.name} tipo={item.type} className="mb-3" />
                ) : (
                  <ImageCarousel images={item.images} alt={item.name} />
                )}
                <div className="flex items-start justify-between gap-2 mb-1">
                  <h3 className="font-display text-xl font-bold text-text leading-tight">{item.name}</h3>
                  {item.type && (
                    <span className="shrink-0 text-xs rounded-full bg-surface-3 px-2 py-0.5 text-text-soft">{item.type}</span>
                  )}
                </div>
                {item.crossInfo && <p className="text-text-mute text-sm mb-1">{item.crossInfo}</p>}
                {(item.thc || item.cbd) && (
                  <p className="text-text-mute text-xs mb-1">
                    {item.thc ? `THC ${item.thc}%` : ''} {item.cbd ? `· CBD ${item.cbd}%` : ''}
                  </p>
                )}
                {item.aroma && <p className="text-text-soft text-sm mb-1">{item.aroma}</p>}
                {item.effects && <p className="text-accent text-sm font-medium mb-2">{item.effects}</p>}
                {item.description && <p className="text-text-soft text-sm mb-3">{item.description}</p>}
                <div className="mt-auto flex items-center justify-between mb-3">
                  <span className="font-semibold text-text">
                    {money(item.price_per_gram)} <span className="text-sm font-normal text-text-soft">{unidadPrecio(true)}</span>
                  </span>
                  <span className="text-xs text-accent">Disponible</span>
                </div>
                {stepper(item)}
              </div>
            ))}
            {genVisibles.length === 0 && (
              <p className="col-span-full text-center text-text-mute py-10">
                {busqueda ? `No hay genéticas que coincidan con "${busqueda}".` : 'Por ahora no hay genéticas disponibles.'}
              </p>
            )}
          </div>
        </>
      ) : accVisibles.length === 0 ? (
        <p className="text-center text-text-mute py-10">
          {busqueda ? `No hay accesorios que coincidan con "${busqueda}".` : 'Por ahora no hay accesorios disponibles.'}
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          {accVisibles.map((item, i) => {
            const desplegado = abierto === item.id;
            return (
              <div key={item.id} className={i > 0 ? 'border-t border-line' : ''}>
                <div className="flex flex-wrap items-center gap-3 px-3 py-3">
                  <button
                    type="button"
                    onClick={() => setAbierto((a) => (a === item.id ? null : item.id))}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    aria-expanded={desplegado}
                  >
                    <span className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-2">
                      {item.images[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.images[0]} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <FotoEnPreparacion className="h-full w-full [&>span]:hidden [&>svg]:h-6 [&>svg]:w-6" esGenetica={false} />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold leading-tight text-text">{item.name}</span>
                      <span className="block text-sm text-text-soft">
                        {money(item.price_per_gram)} {unidadPrecio(false)}
                      </span>
                      <span className="block text-xs font-semibold text-accent">{desplegado ? 'Ocultar foto ▲' : 'Ver foto ▼'}</span>
                    </span>
                  </button>
                  <div className="w-full sm:w-auto sm:min-w-72">{stepper(item, true)}</div>
                </div>
                {desplegado && (
                  <div className="px-3 pb-4">
                    <div className="mx-auto max-w-xs">
                      {item.images.length > 0 ? (
                        <ImageCarousel images={item.images} alt={item.name} esGenetica={false} />
                      ) : (
                        <FotoEnPreparacion className="aspect-[4/3] w-full rounded-lg" esGenetica={false} />
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
