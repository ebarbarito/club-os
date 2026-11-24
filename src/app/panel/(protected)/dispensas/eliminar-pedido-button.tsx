'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { eliminarPedido } from './actions';

export function EliminarPedidoButton({ orderId, socio }: { orderId: string; socio: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(`¿Eliminar el pedido de ${socio}? Lo pedido vuelve a quedar disponible.`)) return;
        startTransition(async () => {
          const res = await eliminarPedido(orderId);
          if (res?.error) window.alert(res.error);
          router.refresh();
        });
      }}
      className="rounded-lg border border-line-2 text-xs font-semibold px-3 py-1.5 text-text-soft hover:border-red hover:text-red disabled:opacity-60"
    >
      {pending ? '…' : 'Eliminar'}
    </button>
  );
}
