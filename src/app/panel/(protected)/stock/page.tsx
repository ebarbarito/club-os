import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getSessionProfile } from '@/lib/auth/get-session-profile';
import { ModalTrigger } from '@/components/modal-trigger';
import { SendStockForm } from './send-stock-form';
import { AdjustGeneralStockForm } from './adjust-general-stock-form';
import { AdjustDispensaStockForm } from './adjust-dispensa-stock-form';
import { StockMovements } from './stock-movements';
import { DispensaHistory } from './dispensa-history';
import { HideZeroToggle } from './hide-zero-toggle';
import { ImprimirStockForm } from './imprimir-form';

type SortKey = 'articulo' | 'dispensa' | 'general' | 'total';

function SortTh({
  href,
  active,
  dir,
  children,
}: {
  href: string;
  active: boolean;
  dir: 'asc' | 'desc';
  children: React.ReactNode;
}) {
  return (
    <th className="px-4 py-2.5 font-medium">
      <Link href={href} className={`inline-flex items-center gap-1 hover:text-text ${active ? 'text-text' : ''}`}>
        {children}
        <span className="text-xs">{active ? (dir === 'asc' ? '▲' : '▼') : '↕'}</span>
      </Link>
    </th>
  );
}

function levelTextColor(dispensaGrams: number, generalGrams: number): string {
  if (dispensaGrams > 0) return 'text-text-soft';
  if (generalGrams > 0) return 'text-accent';
  return 'text-red';
}

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; sort?: string; dir?: string; zeros?: string }>;
}) {
  const profile = await getSessionProfile();
  const { tab, sort, dir, zeros } = await searchParams;
  const activeTab = tab === 'general' && profile?.role === 'admin' ? 'general' : 'dispensa';
  const sortKey: SortKey = (['articulo', 'dispensa', 'general', 'total'] as const).find((k) => k === sort) ?? 'articulo';
  const sortDir: 'asc' | 'desc' = dir === 'desc' ? 'desc' : 'asc';
  const hideZero = zeros !== '1';

  const supabase = await createClient();
  const [{ data: dispensaRows }, { data: generalRows }, { data: catalogoRows }] = await Promise.all([
    supabase.from('stock').select('strain_id, grams, strain:strains(id, code, name, type, item_type)'),
    supabase.from('stock_general').select('strain_id, grams, strain:strains(id, code, name, type, item_type)'),
    // Todo lo activo del catálogo, aunque todavía no tenga fila de stock
    // (así se le puede cargar stock desde acá).
    supabase.from('strains').select('id, code, name, type, item_type').eq('status', 'activa'),
  ]);

  type StrainInfo = { id: string; code: string | null; name: string; type: string | null; item_type: string };
  const oneStrain = (s: StrainInfo | StrainInfo[] | null) => (Array.isArray(s) ? s[0] : s);

  const dispensaByStrain = new Map((dispensaRows ?? []).map((r) => [r.strain_id, r.grams]));
  const generalByStrain = new Map((generalRows ?? []).map((r) => [r.strain_id, r.grams]));

  const strainMap = new Map<string, StrainInfo>();
  for (const r of dispensaRows ?? []) {
    const s = oneStrain(r.strain as StrainInfo | StrainInfo[] | null);
    if (s) strainMap.set(r.strain_id, s);
  }
  for (const r of generalRows ?? []) {
    const s = oneStrain(r.strain as StrainInfo | StrainInfo[] | null);
    if (s) strainMap.set(r.strain_id, s);
  }
  for (const s of (catalogoRows ?? []) as StrainInfo[]) {
    if (!strainMap.has(s.id)) strainMap.set(s.id, s);
  }

  // Genéticas primero (orden alfabético), después el resto de los artículos
  // (también alfabético) — así se ven agrupadas en vez de mezcladas.
  const qty = (id: string, key: SortKey) => {
    const d = dispensaByStrain.get(id) ?? 0;
    const g = generalByStrain.get(id) ?? 0;
    return key === 'dispensa' ? d : key === 'general' ? g : d + g;
  };
  const strains = [...strainMap.values()]
    .filter((s) => !hideZero || qty(s.id, activeTab === 'dispensa' ? 'dispensa' : 'total') > 0)
    .sort((a, b) => {
      let cmp: number;
      if (sortKey === 'articulo') {
        cmp = a.item_type !== b.item_type ? (a.item_type === 'genetica' ? -1 : 1) : a.name.localeCompare(b.name);
      } else {
        cmp = qty(a.id, sortKey) - qty(b.id, sortKey) || a.name.localeCompare(b.name);
      }
      return sortDir === 'desc' ? -cmp : cmp;
    });

  function hrefFor(key: SortKey) {
    const nextDir = sortKey === key && sortDir === 'asc' ? 'desc' : 'asc';
    const q = new URLSearchParams();
    if (activeTab === 'general') q.set('tab', 'general');
    q.set('sort', key);
    q.set('dir', nextDir);
    if (!hideZero) q.set('zeros', '1');
    return `/panel/stock?${q.toString()}`;
  }

  const th = (k: SortKey) => ({ href: hrefFor(k), active: sortKey === k, dir: sortDir });

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-text">Stock</h1>
          <p className="text-text-soft">Inventario por artículo</p>
        </div>
        <ModalTrigger
          label="🖨 Imprimir"
          className="rounded-lg border border-line-2 text-sm font-semibold px-4 py-2 hover:border-accent hover:text-accent"
          title="Imprimir stock"
        >
          <ImprimirStockForm
            esAdmin={profile?.role === 'admin'}
            articulos={[...strainMap.values()]
              .sort((a, b) => a.name.localeCompare(b.name, 'es'))
              .map((s) => ({
                id: s.id,
                nombre: `${s.code ? `${s.code} · ` : ''}${s.name}`,
                esGenetica: s.item_type === 'genetica',
                dispensa: Number(dispensaByStrain.get(s.id) ?? 0),
                general: Number(generalByStrain.get(s.id) ?? 0),
              }))}
          />
        </ModalTrigger>
      </div>

      {profile?.role === 'admin' && (
        <div className="flex gap-1 mb-4 border-b border-line">
          <Link
            href="/panel/stock"
            className={`px-3 py-2 text-sm border-b-2 -mb-px ${activeTab === 'dispensa' ? 'border-accent text-accent font-semibold' : 'border-transparent text-text-soft hover:text-text'}`}
          >
            Stock dispensa
          </Link>
          <Link
            href="/panel/stock?tab=general"
            className={`px-3 py-2 text-sm border-b-2 -mb-px ${activeTab === 'general' ? 'border-accent text-accent font-semibold' : 'border-transparent text-text-soft hover:text-text'}`}
          >
            Stock general
          </Link>
        </div>
      )}

      <div className="mb-3">
        <HideZeroToggle hidden={hideZero} />
      </div>

      {activeTab === 'dispensa' ? (
        <div className="rounded-xl border border-line bg-surface overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-text-soft text-left">
              <tr>
                <SortTh {...th('articulo')}>Artículo</SortTh>
                <SortTh {...th('dispensa')}>Disponible</SortTh>
                {profile?.role === 'admin' && <th className="px-4 py-2.5 font-medium"></th>}
              </tr>
            </thead>
            <tbody>
              {strains.map((s) => {
                const dGrams = dispensaByStrain.get(s.id) ?? 0;
                const gGrams = generalByStrain.get(s.id) ?? 0;
                const unit = s.item_type === 'genetica' ? 'g' : 'u.';
                return (
                  <tr key={s.id} className="border-t border-line">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-text">
                        {s.code ? `${s.code} · ` : ''}
                        {s.name}
                      </div>
                      <div className="text-text-mute text-xs">{s.item_type === 'genetica' ? s.type : 'Accesorio'}</div>
                    </td>
                    <td className={`px-4 py-2.5 font-medium ${levelTextColor(dGrams, gGrams)}`}>
                      {dGrams} {unit}
                    </td>
                    {profile?.role === 'admin' && (
                      <td className="px-4 py-2.5 text-right">
                        <div className="flex gap-2 justify-end">
                          <ModalTrigger
                            label="Historial"
                            className="rounded-lg border border-line-2 text-xs font-semibold px-3 py-1.5 hover:border-accent hover:text-accent"
                            title={`Historial de stock dispensa — ${s.name}`}
                            size="xl"
                          >
                            <DispensaHistory strainId={s.id} unit={unit} />
                          </ModalTrigger>
                          <ModalTrigger
                            label="Ajustar"
                            className="rounded-lg border border-line-2 text-xs font-semibold px-3 py-1.5 hover:border-accent hover:text-accent"
                            title={`Ajustar stock dispensa — ${s.name}`}
                          >
                            <AdjustDispensaStockForm strainId={s.id} currentGrams={dGrams} unit={unit} />
                          </ModalTrigger>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {strains.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-4 py-10 text-center text-text-mute">
                    {hideZero ? 'No hay artículos con stock.' : 'Sin artículos cargados todavía.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-line bg-surface overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-text-soft text-left">
              <tr>
                <SortTh {...th('articulo')}>Artículo</SortTh>
                <SortTh {...th('dispensa')}>Disp. sala dispensa</SortTh>
                <SortTh {...th('general')}>Disp. sala general</SortTh>
                <SortTh {...th('total')}>Total</SortTh>
                <th className="px-4 py-2.5 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {strains.map((s) => {
                const dGrams = dispensaByStrain.get(s.id) ?? 0;
                const gGrams = generalByStrain.get(s.id) ?? 0;
                const unit = s.item_type === 'genetica' ? 'g' : 'u.';
                return (
                  <tr key={s.id} className="border-t border-line">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-text">
                        {s.code ? `${s.code} · ` : ''}
                        {s.name}
                      </div>
                      <div className="text-text-mute text-xs">{s.item_type === 'genetica' ? s.type : 'Accesorio'}</div>
                    </td>
                    <td className="px-4 py-2.5 text-text-soft">{dGrams} {unit}</td>
                    <td className="px-4 py-2.5 text-text-soft">{gGrams} {unit}</td>
                    <td className="px-4 py-2.5 font-medium text-text">{dGrams + gGrams} {unit}</td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex gap-2 justify-end flex-wrap">
                        <ModalTrigger
                          label="Enviar"
                          className="rounded-lg border border-line-2 text-xs font-semibold px-3 py-1.5 hover:border-accent hover:text-accent"
                          title={`Enviar a dispensa — ${s.name}`}
                        >
                          <SendStockForm strainId={s.id} strainName={s.name} unit={unit} available={gGrams} />
                        </ModalTrigger>
                        <ModalTrigger
                          label="Movimientos"
                          className="rounded-lg border border-line-2 text-xs font-semibold px-3 py-1.5 hover:border-accent hover:text-accent"
                          title={`Movimientos — ${s.name}`}
                        >
                          <StockMovements strainId={s.id} unit={unit} />
                        </ModalTrigger>
                        <ModalTrigger
                          label="Ajustar"
                          className="rounded-lg border border-line-2 text-xs font-semibold px-3 py-1.5 hover:border-accent hover:text-accent"
                          title={`Ajustar stock general — ${s.name}`}
                        >
                          <AdjustGeneralStockForm strainId={s.id} currentGrams={gGrams} unit={unit} />
                        </ModalTrigger>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {strains.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-text-mute">
                    {hideZero ? 'No hay artículos con stock.' : 'Sin artículos cargados todavía.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
