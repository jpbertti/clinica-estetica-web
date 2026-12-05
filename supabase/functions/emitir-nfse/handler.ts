// ============================================================================
// emitir-nfse: a regra, sem Deno.serve nem variáveis de ambiente.
// ----------------------------------------------------------------------------
// index.ts liga o Supabase e o Asaas de verdade e chama processarNfse. Os
// testes (src/edge/emitirNfse.test.ts) chamam com dependências falsas.
// Explicação do fluxo em index.ts.
// ============================================================================
import type * as Asaas from '../_shared/asaas.ts';
import type { AsaasAmbiente, CreateInvoiceInput } from '../_shared/asaas.ts';
import { aplicarNota, dataFiscal, motivoAsaas } from '../_shared/nfse.ts';

/** O que a função usa de fora. */
export type DepsNfse = {
  /** Usuário do JWT do pedido (null se inválido). */
  usuario: () => Promise<{ id: string } | null>;
  /** Cliente Supabase com a service role. */
  // deno-lint-ignore no-explicit-any
  svc: any;
  /** Chamadas ao Asaas (as de _shared/asaas.ts). */
  asaas: Pick<typeof Asaas, 'criarNota' | 'emitirAgora' | 'consultarNota' | 'cancelarNota' | 'findOrCreateCustomer'>;
  /** Relógio (os testes fixam a data). */
  agora?: () => Date;
};

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACOES = ['emitir', 'consultar', 'cancelar'] as const;
type Acao = (typeof ACOES)[number];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

// Resultado de negócio volta como HTTP 200 com ok:false, para a tela mostrar
// a mensagem sem ler o corpo de um erro do functions.invoke.
function fail(code: string, message?: string): Response {
  return json({ ok: false, code, message });
}

// deno-lint-ignore no-explicit-any
const ok = (nota: any) => json({ ok: true, nota });

export async function processarNfse(req: Request, deps: DepsNfse): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const { svc, asaas } = deps;
  const agora = deps.agora ?? (() => new Date());

  const user = await deps.usuario();
  if (!user) return fail('unauthorized');

  // deno-lint-ignore no-explicit-any
  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail('invalid_json');
  }
  const notaId = String(body?.notaId ?? '');
  const acao = body?.acao as Acao;
  if (!UUID_RE.test(notaId) || !ACOES.includes(acao)) return fail('invalid_input');

  const { data: nota } = await svc.from('nfse_notas').select('*').eq('id', notaId).maybeSingle();
  if (!nota) return fail('nota_nao_encontrada', 'Nota não encontrada.');

  // Só a equipe ativa da clínica; cancelar, só o admin.
  const { data: vinculo } = await svc
    .from('profissional_clinicas')
    .select('papel')
    .eq('profissional_id', user.id)
    .eq('clinica_id', nota.clinica_id)
    .eq('ativo', true)
    .maybeSingle();
  const { data: perfil } = await svc.from('perfis').select('ativo').eq('id', user.id).maybeSingle();
  if (!vinculo || !perfil?.ativo) return fail('forbidden');
  if (acao === 'cancelar' && vinculo.papel !== 'admin') {
    return fail('forbidden', 'Só o administrador da clínica cancela uma nota.');
  }

  const { data: cfg } = await svc.from('nfse_config').select('*').eq('clinica_id', nota.clinica_id).maybeSingle();
  if (!cfg?.ativo || cfg.provedor !== 'asaas') {
    return fail('nfse_nao_configurada', 'Ative a emissão pelo Asaas em Configurações > NFS-e.');
  }
  const servicoId = String(cfg.servico_municipal_id ?? '').trim();
  const servicoCodigo = String(cfg.codigo_servico ?? '').trim();
  if (!servicoId && !servicoCodigo) {
    return fail('nfse_nao_configurada', 'Informe o código do serviço em Configurações > NFS-e.');
  }

  const { data: seg } = await svc.rpc('pagamento_segredos', { p_clinica: nota.clinica_id }).maybeSingle();
  // deno-lint-ignore no-explicit-any
  const s = seg as any;
  if (!s?.chave_api) {
    return fail('gateway_not_configured', 'Configure a conta do Asaas em Configurações > Pagamentos.');
  }
  const chave = s.chave_api as string;
  const ambiente = (s.ambiente === 'producao' ? 'producao' : 'sandbox') as AsaasAmbiente;

  // ---- consultar -----------------------------------------------------------
  if (acao === 'consultar') {
    if (!nota.externo_id) return ok(nota);
    try {
      return ok(await aplicarNota(svc, nota.id, await asaas.consultarNota(ambiente, chave, nota.externo_id)));
    } catch (e) {
      console.error('[emitir-nfse] consultar', e);
      return fail('asaas_erro', motivoAsaas(e));
    }
  }

  // ---- cancelar ------------------------------------------------------------
  if (acao === 'cancelar') {
    if (nota.status === 'cancelada') return ok(nota);
    if (!nota.externo_id || nota.status === 'erro' || nota.status === 'pendente') {
      // Nunca chegou à prefeitura: só encerra aqui.
      const { data } = await svc
        .from('nfse_notas')
        .update({ status: 'cancelada', mensagem: null })
        .eq('id', nota.id)
        .select('*')
        .maybeSingle();
      return ok(data);
    }
    try {
      return ok(await aplicarNota(svc, nota.id, await asaas.cancelarNota(ambiente, chave, nota.externo_id)));
    } catch (e) {
      console.error('[emitir-nfse] cancelar', e);
      return fail('asaas_erro', motivoAsaas(e));
    }
  }

  // ---- emitir --------------------------------------------------------------
  if (nota.status === 'cancelada') return fail('nota_cancelada', 'Esta nota foi cancelada.');
  if (nota.status === 'emitida' || nota.status === 'processando') return ok(nota);
  if (!nota.agendamento_id) return fail('invalid_input', 'A nota precisa de um atendimento.');

  const { data: ag } = await svc
    .from('agendamentos')
    .select('id, clinica_id, cliente_id, pago')
    .eq('id', nota.agendamento_id)
    .maybeSingle();
  if (!ag || ag.clinica_id !== nota.clinica_id) return fail('nota_nao_encontrada', 'Atendimento não encontrado.');
  if (!ag.pago) return fail('nao_pago', 'Só é possível emitir a NFS-e depois do pagamento.');

  const { data: cliente } = await svc
    .from('perfis')
    .select('nome_completo, email, telefone, cpf')
    .eq('id', ag.cliente_id)
    .maybeSingle();
  const cpf = String(cliente?.cpf ?? '').replace(/\D/g, '');
  if (cpf.length !== 11 && cpf.length !== 14) {
    return fail('cliente_sem_cpf', 'Cadastre o CPF do cliente para emitir a nota.');
  }

  // Trava: só um pedido por vez manda a nota ao Asaas.
  const { data: travou } = await svc
    .from('nfse_notas')
    .update({ status: 'processando', mensagem: null })
    .eq('id', nota.id)
    .in('status', ['pendente', 'erro'])
    .select('id');
  if (!travou?.length) {
    const { data: atual } = await svc.from('nfse_notas').select('*').eq('id', nota.id).maybeSingle();
    return ok(atual ?? nota);
  }

  try {
    // Pagamento online: a nota vai ligada à cobrança (o Asaas já sabe quem pagou).
    const { data: txs } = await svc
      .from('pagamentos_transacoes')
      .select('gateway_payment_id')
      .eq('agendamento_id', ag.id)
      .eq('provedor', 'asaas')
      .eq('status', 'confirmado');
    // deno-lint-ignore no-explicit-any
    const cobranca = ((txs ?? []) as any[]).find((t) => t.gateway_payment_id)?.gateway_payment_id as string | undefined;

    const dados: CreateInvoiceInput = {
      serviceDescription: String(nota.descricao ?? '').trim() || String(cfg.descricao_padrao ?? '').trim() || 'Serviço de estética',
      observations: '',
      value: Number(nota.valor),
      deductions: 0,
      effectiveDate: dataFiscal(agora()),
      municipalServiceName: String(cfg.servico_municipal_nome ?? '').trim() || String(cfg.descricao_padrao ?? '').trim() || 'Serviço de estética',
      externalReference: nota.id,
      taxes: {
        retainIss: !!cfg.reter_iss,
        iss: Number(cfg.aliquota_iss ?? 0),
        cofins: 0,
        csll: 0,
        inss: 0,
        ir: 0,
        pis: 0,
      },
    };
    if (servicoId) dados.municipalServiceId = servicoId;
    else dados.municipalServiceCode = servicoCodigo;
    if (cobranca) {
      dados.payment = cobranca;
    } else {
      dados.customer = await asaas.findOrCreateCustomer(ambiente, chave, {
        name: cliente?.nome_completo ?? 'Cliente',
        email: cliente?.email ?? null,
        cpfCnpj: cpf,
        mobilePhone: cliente?.telefone ?? null,
        externalReference: ag.cliente_id,
      });
    }

    let inv = await asaas.criarNota(ambiente, chave, dados);
    // Grava o id já: se algo cair daqui em diante, o webhook ainda acha a nota.
    await svc.from('nfse_notas').update({ externo_id: inv.id }).eq('id', nota.id);
    try {
      // Manda para a prefeitura agora (sem isso o Asaas manda mais tarde).
      inv = await asaas.emitirAgora(ambiente, chave, inv.id);
    } catch (e) {
      console.error('[emitir-nfse] emitir agora', e);
    }
    return ok(await aplicarNota(svc, nota.id, inv));
  } catch (e) {
    console.error('[emitir-nfse] emitir', e);
    const motivo = motivoAsaas(e);
    await svc.from('nfse_notas').update({ status: 'erro', mensagem: motivo }).eq('id', nota.id);
    return fail('asaas_erro', motivo);
  }
}
