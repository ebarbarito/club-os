'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { nextOrderStatus } from '@/lib/status-meta';

export async function advanceOrderStatus(orderId: string, currentStatus: string, delivery: 'pickup' | 'shipping') {
  const next = nextOrderStatus(currentStatus as never, delivery);
  if (!next) return { error: 'No hay siguiente estado' };

  const supabase = await createClient();
  const { error } = await supabase.from('orders').update({ status: next }).eq('id', orderId);
  if (error) return { error: error.message };
  revalidatePath('/panel/dispensas');
  return {};
}

// Transición específica a 'entregado': re-confirma la forma de pago
// (puede haber cambiado entre la reserva y la entrega real).
export async function completeDelivery(orderId: string, method: string) {
  const supabase = await createClient();
  const { error } = await supabase.from('orders').update({ status: 'entregado', method }).eq('id', orderId);
  if (error) return { error: error.message };
  revalidatePath('/panel/dispensas');
  return {};
}

export async function registerDispensa(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc('register_dispensa_vuelto', {
    p_member_id: String(formData.get('member_id')),
    p_items: JSON.parse(String(formData.get('items') ?? '[]')),
    p_suggested_amount: Number(formData.get('suggested_amount')),
    p_payments: JSON.parse(String(formData.get('payments') ?? '[]')),
    p_note: String(formData.get('note') ?? '').trim() || null,
    p_vueltos: JSON.parse(String(formData.get('vueltos') ?? '[]')),
  });
  if (error) return { error: error.message };
  // Si viene de un pedido, el pedido queda entregado (la dispensa ya descontó el stock).
  const orderId = String(formData.get('order_id') ?? '');
  if (orderId) {
    const { error: errPedido } = await supabase
      .from('orders')
      .update({ status: 'entregado' })
      .eq('id', orderId)
      .in('status', ['listo', 'enviando']);
    if (errPedido) return { error: `La dispensa se registró, pero el pedido no pasó a Entregado: ${errPedido.message}` };
  }
  revalidatePath('/panel/dispensas');
  revalidatePath('/panel/stock');
  revalidatePath('/panel/caja');
  revalidatePath('/panel/ctacorriente');
  return {};
}

export async function updateDispensa(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc('update_dispensa_vuelto', {
    p_dispensa_id: String(formData.get('dispensa_id')),
    p_member_id: String(formData.get('member_id')),
    p_items: JSON.parse(String(formData.get('items') ?? '[]')),
    p_note: String(formData.get('note') ?? '').trim() || null,
    p_payments: JSON.parse(String(formData.get('payments') ?? '[]')),
    p_vueltos: JSON.parse(String(formData.get('vueltos') ?? '[]')),
  });
  if (error) return { error: error.message };
  revalidatePath('/panel/dispensas');
  revalidatePath('/panel/stock');
  revalidatePath('/panel/caja');
  revalidatePath('/panel/ctacorriente');
  revalidatePath('/panel/asientos');
  return {};
}

export async function cobrarCuotasSociales(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc('cobrar_cuotas_sociales_paralelo', {
    p_member_id: String(formData.get('member_id')),
    p_cobros: JSON.parse(String(formData.get('cobros') ?? '[]')),
    p_payments: JSON.parse(String(formData.get('payments') ?? '[]')),
  });
  if (error) return { error: error.message };
  revalidatePath('/panel/dispensas');
  revalidatePath('/panel/caja');
  revalidatePath('/panel/ctacorriente');
  return {};
}

export async function fetchStrainHistory(strainId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('dispensa_items')
    .select('quantity, dispensa:dispensas(created_at, voided_at, member:members(name, member_number))')
    .eq('strain_id', strainId)
    .limit(60);
  if (error) return { error: error.message };
  type RawEntry = { date: string; memberName: string; memberNumber: number | null; quantity: number; voided: boolean };
  const entries: RawEntry[] = (data ?? [])
    .map((item: { quantity: unknown; dispensa: unknown }) => {
      const disp = Array.isArray(item.dispensa) ? (item.dispensa[0] as Record<string, unknown>) : (item.dispensa as Record<string, unknown> | null);
      const mem = Array.isArray(disp?.['member']) ? (disp['member'][0] as Record<string, unknown>) : (disp?.['member'] as Record<string, unknown> | null);
      return {
        date: (disp?.['created_at'] ?? '') as string,
        memberName: (mem?.['name'] ?? '—') as string,
        memberNumber: (mem?.['member_number'] ?? null) as number | null,
        quantity: item.quantity as number,
        voided: !!(disp?.['voided_at']),
      };
    })
    .filter((e: RawEntry) => !e.voided && e.date)
    .sort((a: RawEntry, b: RawEntry) => b.date.localeCompare(a.date))
    .slice(0, 30);
  const mapped = entries.map(({ voided: _v, ...rest }) => rest);
  return { data: mapped };
}

export async function voidDispensa(dispensaId: string, reason: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc('void_dispensa', { p_dispensa_id: dispensaId, p_reason: reason });
  if (error) return { error: error.message };
  revalidatePath('/panel/dispensas');
  revalidatePath('/panel/stock');
  revalidatePath('/panel/caja');
  revalidatePath('/panel/ctacorriente');
  revalidatePath('/panel/asientos');
  return {};
}

// Eliminar un pedido a mano desde el panel: queda cancelado (no se borra,
// así queda el registro) y desaparece de la lista. Lo pedido vuelve a estar
// disponible. No se puede con un pedido ya entregado.
export async function eliminarPedido(orderId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('orders')
    .update({ status: 'cancelado' })
    .eq('id', orderId)
    .not('status', 'in', '(entregado,cancelado)')
    .select('id');
  if (error) return { error: error.message };
  if (!data || data.length === 0) return { error: 'El pedido ya estaba entregado o eliminado' };
  revalidatePath('/panel/dispensas');
  return {};
}
