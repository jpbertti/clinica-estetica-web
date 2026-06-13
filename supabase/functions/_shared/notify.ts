// ============================================================================
// Helper: notifica os ADMINS ativos de uma clínica (insere em public.notificacoes).
// Usado pelas funções de cobrança da plataforma (assinatura/pagamentos).
// ============================================================================

export const BRL = (n: number) =>
  Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** YYYY-MM-DD (ou ISO) -> DD/MM/AAAA */
export const brDate = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = String(iso).slice(0, 10).split('-');
  return d.length === 3 ? `${d[2]}/${d[1]}/${d[0]}` : String(iso);
};

export async function notifyClinicAdmins(
  // deno-lint-ignore no-explicit-any
  svc: any,
  clinicaId: string,
  n: { titulo: string; mensagem: string; tipo?: string; metadata?: unknown },
): Promise<void> {
  const { data: pcs } = await svc
    .from('profissional_clinicas')
    .select('profissional_id')
    .eq('clinica_id', clinicaId)
    .eq('papel', 'admin')
    .eq('ativo', true);
  if (!pcs || pcs.length === 0) return;
  const now = new Date().toISOString();
  // deno-lint-ignore no-explicit-any
  const rows = pcs.map((p: any) => ({
    user_id: p.profissional_id,
    clinica_id: clinicaId,
    titulo: n.titulo,
    mensagem: n.mensagem,
    tipo: n.tipo ?? 'assinatura',
    metadata: n.metadata ?? null,
    is_lida: false,
    data_criacao: now,
  }));
  await svc.from('notificacoes').insert(rows);
}
