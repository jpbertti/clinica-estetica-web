// ============================================================================
// Edge Function: emitir-nfse (fase 5, item 5.2)
// ----------------------------------------------------------------------------
// Emite, consulta e cancela a NFS-e de um atendimento pela conta Asaas da
// clínica (a mesma que recebe os pagamentos; dados fiscais e certificado
// ficam no painel do Asaas).
//
// Invocação (equipe da clínica, JWT no Authorization):
//   POST { notaId, acao: 'emitir' | 'consultar' | 'cancelar' }
// Volta { ok: true, nota } ou { ok: false, code, message }.
//
// - A nota é criada antes pelo app (nfse_notas, pendente). O banco só aceita
//   com o atendimento pago e grava o valor pago e o cliente do atendimento.
// - emitir: exige NFS-e ativa com provedor 'asaas', código ou id do serviço,
//   chave do Asaas e CPF do cliente. Pagamento online → a nota vai ligada à
//   cobrança; no balcão → ao cliente no Asaas. A nota fica 'processando' e a
//   resposta da prefeitura chega pelo asaas-webhook (INVOICE_*) ou pelo
//   botão Atualizar (consultar).
// - cancelar: só o admin.
//
// A regra está em handler.ts (testada em src/edge/emitirNfse.test.ts).
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { cancelarNota, consultarNota, criarNota, emitirAgora, findOrCreateCustomer } from '../_shared/asaas.ts';
import { processarNfse } from './handler.ts';
import { comCors } from '../_shared/http.ts';
import { usuarioVerificado } from '../_shared/mfa.ts';

Deno.serve(comCors((req: Request) => {
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const svc = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  return processarNfse(req, {
    // Quem ativou o 2FA e só mandou a senha (aal1) conta como sem login.
    usuario: async () => usuarioVerificado((await asUser.auth.getUser()).data?.user ?? null, req.headers.get('Authorization')),
    svc,
    asaas: { cancelarNota, consultarNota, criarNota, emitirAgora, findOrCreateCustomer },
  });
}));
