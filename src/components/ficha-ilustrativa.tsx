// Ficha de catálogo "ilustrativa" para las genéticas que todavía no tienen la
// suya: mismo diseño que las fichas del club (marco, sello, banda inferior) con
// una flor de referencia, el nombre de la genética y el aviso de que la imagen
// es ilustrativa. La base es /marca/genetica-ilustrativa.jpg (768×960, 4:5).
// Los textos se escalan con el ancho de la ficha (unidades cqw).
export function FichaIlustrativa({ nombre, tipo, className = '' }: { nombre: string; tipo?: string | null; className?: string }) {
  const largo = nombre.length > 14;
  return (
    <div
      className={`relative aspect-[4/5] w-full overflow-hidden rounded-lg ${className}`}
      style={{ containerType: 'inline-size' }}
      role="img"
      aria-label={`${nombre} — imagen ilustrativa`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/marca/genetica-ilustrativa.jpg"
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        draggable={false}
      />
      {/* Nombre, en el panel verde */}
      <div className="absolute" style={{ left: '6%', top: '13.6%', width: '38.5%', height: '12.4%' }}>
        <p
          className="font-display uppercase leading-[0.92] text-[#f7f3e8] line-clamp-2"
          style={{ fontSize: largo ? '5.6cqw' : '7.6cqw', letterSpacing: '0.01em' }}
        >
          {nombre}
        </p>
        <p className="mt-[1cqw] font-semibold text-[#d7ae4a]" style={{ fontSize: '2.5cqw' }}>
          Imagen ilustrativa
        </p>
      </div>
      {/* Columna derecha */}
      <div className="absolute text-[#053a1c]" style={{ left: '65.5%', top: '15%', width: '28.5%' }}>
        <p className="font-display uppercase leading-none" style={{ fontSize: '3.9cqw' }}>
          Foto en preparación
        </p>
        <div className="my-[2cqw] h-px bg-[#053a1c]/15" />
        <p className="leading-snug text-[#3d4a42]" style={{ fontSize: '2.2cqw' }}>
          Esta genética todavía no tiene su ficha con foto propia. La flor de la imagen es de referencia.
        </p>
        {tipo && (
          <>
            <div className="my-[2cqw] h-px bg-[#053a1c]/15" />
            <p className="font-display uppercase leading-none" style={{ fontSize: '3.2cqw' }}>
              Tipo
            </p>
            <p className="mt-[0.8cqw] font-semibold" style={{ fontSize: '2.4cqw' }}>
              {tipo}
            </p>
          </>
        )}
        <div className="my-[2cqw] h-px bg-[#053a1c]/15" />
        <p className="leading-snug text-[#3d4a42]" style={{ fontSize: '2.2cqw' }}>
          Consultá aroma y efectos en el mostrador.
        </p>
      </div>
      {/* Aviso sobre la foto */}
      <div
        className="absolute rounded-full bg-black/55 font-semibold uppercase tracking-wide text-white"
        style={{ left: '6%', top: '71.5%', fontSize: '2.2cqw', padding: '0.8cqw 2.2cqw' }}
      >
        Imagen ilustrativa
      </div>
    </div>
  );
}
