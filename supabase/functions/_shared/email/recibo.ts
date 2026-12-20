// ============================================================================
// Recibo do pagamento online da cliente (fase 5, item 5.1). Sem Deno (testado
// em src/edge/emailDisparos.test.ts).
// ============================================================================
import type { SupabaseClient } from '../tipos.ts';
import { clinicaParaEmail, primeiroNome } from './destinatarios.ts';
import { emailValido, type PedidoEmail } from './enviar.ts';

const FORMA: Record<string, string> = { pix: 'Pix', cartao_credito: 'Cartão de crédito' };

/** Monta o recibo de uma transação paga; null se faltar a cliente ou o e-mail. */
export async function pedidoRecibo(svc: SupabaseClient, txId: string, agora: Date = new Date()): Promise<PedidoEmail | null> {
  const { data: tx } = await svc
    .from('pagamentos_transacoes')
    .select('id, clinica_id, agendamento_id, pacote_contratado_id, orcamento_id, cobranca_avulsa_id, cliente_id, metodo, tipo, parcelas, valor')
    .eq('id', txId)
    .maybeSingle();
  if (!tx) return null;

  const { data: ag } = tx.agendamento_id
    ? await svc.from('agendamentos').select('cliente_id, servico_id').eq('id', tx.agendamento_id).maybeSingle()
    : { data: null };
  const clienteId: string | null = tx.cliente_id ?? ag?.cliente_id ?? null;
  if (!clienteId) return null;

  const { data: cliente } = await svc.from('perfis').select('nome_completo, email').eq('id', clienteId).maybeSingle();
  if (!cliente?.email) return null;

  const clinica = await clinicaParaEmail(svc, tx.clinica_id);
  if (!clinica) return null;

  const { data: servico } = ag?.servico_id
    ? await svc.from('servicos').select('nome').eq('id', ag.servico_id).maybeSingle()
    : { data: null };
  const nomeServico: string = servico?.nome ?? 'Atendimento';
  const nomePacote = tx.pacote_contratado_id ? await tituloDoPacote(svc, tx.pacote_contratado_id) : null;
  const parcelas = Number(tx.parcelas ?? 1);
  const forma = FORMA[tx.metodo] ?? null;

  return {
    para: cliente.email,
    modelo: 'recibo',
    dados: {
      nomeCliente: primeiroNome(cliente.nome_completo, 'cliente'),
      clinica: clinica.nome,
      descricao: tx.cobranca_avulsa_id
        ? 'Link de pagamento'
        : tx.orcamento_id
        ? tx.tipo === 'sinal'
          ? 'Sinal do orçamento'
          : 'Orçamento'
        : tx.pacote_contratado_id
        ? `Pacote: ${nomePacote ?? 'pacote'}`
        : tx.tipo === 'sinal'
          ? `Sinal: ${nomeServico}`
          : nomeServico,
      valor: Number(tx.valor ?? 0),
      pagoEm: agora.toISOString(),
      ...(forma ? { formaPagamento: parcelas > 1 ? `${forma} em ${parcelas}x` : forma } : {}),
    },
    chave: `recibo:${tx.id}`,
    ...(emailValido(clinica.emailContato) ? { responderPara: clinica.emailContato } : {}),
  };
}

/** Nome do pacote do contrato (o modelo pode ter sido apagado). */
async function tituloDoPacote(svc: SupabaseClient, contratoId: string): Promise<string | null> {
  const { data: pc } = await svc.from('pacotes_contratados').select('template_id').eq('id', contratoId).maybeSingle();
  if (!pc?.template_id) return null;
  const { data: tpl } = await svc.from('pacotes_templates').select('titulo').eq('id', pc.template_id).maybeSingle();
  return (tpl?.titulo as string | undefined) ?? null;
}
