// ============================================================================
// Edge Function: cadastrar-clinica
// ----------------------------------------------------------------------------
// Cadastro público de clínica (Fase 1, item 1.2). Antes o navegador chamava
// register_clinic_owner direto, sem login e sem limite. Agora:
//   1. confere os campos (tamanho, formato do e-mail e do slug, senha de 8+);
//   2. confere o CAPTCHA (Cloudflare Turnstile) no servidor;
//   3. conta a tentativa por IP e por e-mail (cadastro_clinica_tentativa);
//   4. só então chama register_clinic_owner com o service_role;
//   5. grava o aceite dos Termos para clínicas e do DPA (fase 4, item 4.2) e
//      o da Política de Privacidade em consentimentos, com a versão que a tela
//      mostrou, e o endereço da clínica;
//   6. manda o e-mail de boas-vindas (fase 5, item 5.1) com o link de
//      confirmar o e-mail, se o Resend estiver configurado. Erro no e-mail não
//      desfaz o cadastro.
// A conta do dono nasce sem o e-mail confirmado (auditoria 12/12, V6): o
// painel só abre depois do link. Por isso não há sessão depois do cadastro, e
// o aceite da privacidade e o endereço são gravados aqui. O link mantém a
// senha que o dono escolheu; vencido, o "Esqueci a senha" manda outro.
//
// Invocação (sem login): POST { ownerEmail, ownerPassword, ownerNome,
//   ownerTelefone?, clinicaNome, clinicaSlug, clinicaCidade?, clinicaUf?,
//   clinicaDescricao?, clinicaEndereco?, clinicaCep?, clinicaRua?,
//   clinicaNumero?, clinicaBairro?, planoId, captchaToken, aceiteVersao,
//   privacidadeVersao? }
// Resposta: { ok: true, userId, clinicaId, trialAte, confirmacaoEnviada }
//   ou { ok: false, code, message }
//
// Segredos:
//   TURNSTILE_SECRET_KEY  chave secreta do Turnstile. Sem ela o cadastro fica
//                         fechado ("captcha_indisponivel"), a não ser que
//   CADASTRO_SEM_CAPTCHA  seja "true" (só para desenvolvimento local).
//
// A regra está em handler.ts (testada em src/edge/cadastrarClinica.test.ts);
// aqui só se ligam o Supabase, o Turnstile e o e-mail de verdade.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { comCors } from '../_shared/http.ts';
import { avisarPorEmail, linkApp } from '../_shared/email/servidor.ts';
import { gerarLinkAuth } from '../_shared/email/linkAuth.ts';
import { cadastrarClinica } from './handler.ts';

Deno.serve(comCors((req: Request) =>
  cadastrarClinica(req, {
    svc: createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!),
    supabaseUrl: Deno.env.get('SUPABASE_URL')!,
    captcha: {
      secret: Deno.env.get('TURNSTILE_SECRET_KEY'),
      semCaptcha: Deno.env.get('CADASTRO_SEM_CAPTCHA') === 'true',
      fetch,
    },
    avisarPorEmail,
    gerarLinkAuth,
    linkApp,
  }),
));
