// ============================================================================
// cadastrar-clinica: a regra, sem Deno.serve nem variáveis de ambiente.
// ----------------------------------------------------------------------------
// index.ts liga o Supabase, o Turnstile e o e-mail de verdade e chama
// cadastrarClinica. Os testes (src/edge/cadastrarClinica.test.ts) chamam com
// dependências falsas. O que a função faz está em index.ts.
// ============================================================================
import { fail, ipDoCliente, json, lerCorpo, preflight } from '../_shared/http.ts';
import { primeiroNome } from '../_shared/email/destinatarios.ts';
import type { PedidoEmail, ResultadoEnvio } from '../_shared/email/enviar.ts';
import type { gerarLinkAuth } from '../_shared/email/linkAuth.ts';
import type { SupabaseClient } from '../_shared/tipos.ts';

/** O que a função usa de fora: index.ts liga o de verdade, os testes ligam falsos. */
export type DepsCadastro = {
  /** Cliente service_role. */
  svc: SupabaseClient;
  /** SUPABASE_URL: entra no hash do IP. */
  supabaseUrl: string;
  captcha: {
    /** TURNSTILE_SECRET_KEY. Sem ela o cadastro fica fechado. */
    secret: string | undefined;
    /** CADASTRO_SEM_CAPTCHA = "true" (só desenvolvimento local). */
    semCaptcha: boolean;
    fetch: typeof fetch;
  };
  /** avisarPorEmail de _shared/email/servidor.ts (que lê o Deno.env). Nunca lança. */
  avisarPorEmail: (pedido: PedidoEmail) => Promise<ResultadoEnvio | null>;
  gerarLinkAuth: typeof gerarLinkAuth;
  linkApp: (caminho: string) => string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const VERSAO_RE = /^\d{4}-\d{2}-\d{2}$/;
const CICLOS = ['mensal', 'semestral', 'anual'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Texto aparado e limitado; vazio vira null. */
function texto(v: unknown, max: number): string | null {
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? s.slice(0, max) : null;
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** null = sem chave do Turnstile (cadastro fechado). */
async function captchaValido(token: string, ip: string | null, cfg: DepsCadastro['captcha']): Promise<boolean | null> {
  const secret = cfg.secret;
  if (!secret) return cfg.semCaptcha ? true : null;
  if (!token) return false;
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  try {
    const r = await cfg.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    const data = await r.json();
    return data?.success === true;
  } catch {
    return false;
  }
}

export async function cadastrarClinica(req: Request, deps: DepsCadastro): Promise<Response> {
  const { svc, avisarPorEmail, gerarLinkAuth, linkApp } = deps;
  const resposta = preflight(req);
  if (resposta) return resposta;

  const body = await lerCorpo(req);
  if (!body) return fail('invalid_json', 'Dados inválidos.');

  const email = (texto(body?.ownerEmail, 254) ?? '').toLowerCase();
  const senha = typeof body?.ownerPassword === 'string' ? body.ownerPassword : '';
  const nome = texto(body?.ownerNome, 120);
  const clinicaNome = texto(body?.clinicaNome, 120);
  const slug = (texto(body?.clinicaSlug, 60) ?? '').toLowerCase();
  const planoId = texto(body?.planoId, 36) ?? '';

  if (!nome || !clinicaNome) return fail('invalid_input', 'Preencha o seu nome e o nome da clínica.');
  if (!EMAIL_RE.test(email)) return fail('invalid_email', 'E-mail inválido.');
  if (senha.length < 8 || senha.length > 72) return fail('weak_password', 'A senha precisa ter de 8 a 72 caracteres.');
  if (slug.length < 3 || !SLUG_RE.test(slug)) {
    return fail('invalid_slug', 'Slug inválido. Use de 3 a 60 letras minúsculas, números e hífens.');
  }
  if (!UUID_RE.test(planoId)) return fail('invalid_plan', 'Plano selecionado inválido.');
  const ciclo = CICLOS.find((c) => c === body?.ciclo) ?? null;
  const aceiteVersao = texto(body?.aceiteVersao, 10) ?? '';
  if (!VERSAO_RE.test(aceiteVersao)) {
    return fail('aceite_obrigatorio', 'Aceite os Termos de Uso para clínicas e o Acordo de Tratamento de Dados.');
  }

  const ip = ipDoCliente(req.headers);

  const captcha = await captchaValido(String(body?.captchaToken ?? ''), ip, deps.captcha);
  if (captcha === null) {
    return fail('captcha_indisponivel', 'Cadastro temporariamente indisponível. Tente de novo mais tarde.');
  }
  if (!captcha) return fail('captcha_invalido', 'Não foi possível confirmar que você não é um robô. Tente de novo.');

  const ipHash = await sha256(`${deps.supabaseUrl}|${ip ?? 'sem-ip'}`);
  const { data: pode, error: errLimite } = await svc.rpc('cadastro_clinica_tentativa', {
    p_ip_hash: ipHash,
    p_email: email,
  });
  if (errLimite) return fail('server_error', 'Não foi possível cadastrar agora. Tente de novo.');
  if (!pode) return fail('muitas_tentativas', 'Muitas tentativas de cadastro. Tente de novo mais tarde.');

  const { data, error } = await svc.rpc('register_clinic_owner', {
    p_owner_email: email,
    p_owner_password: senha,
    p_owner_nome: nome,
    p_owner_telefone: texto(body?.ownerTelefone, 20),
    p_clinica_nome: clinicaNome,
    p_clinica_slug: slug,
    p_clinica_cidade: texto(body?.clinicaCidade, 80),
    p_clinica_uf: texto(body?.clinicaUf, 2),
    p_clinica_descricao: texto(body?.clinicaDescricao, 1000),
    p_plano_id: planoId,
    p_trial_dias: 30,
  });
  if (error) {
    // As mensagens da função são para o usuário (e-mail ou slug em uso, plano
    // inválido). Outros erros não vão crus para o navegador.
    const msg = error.message ?? '';
    if (/E-mail já cadastrado|Slug .* já está em uso|Plano selecionado inválido/.test(msg)) {
      return fail('conflict', msg);
    }
    console.error('register_clinic_owner', msg);
    return fail('server_error', 'Não foi possível cadastrar agora. Tente de novo.');
  }

  // Aceites do contrato e da privacidade. A clínica já existe: se a gravação
  // falhar, fica no log do servidor em vez de desfazer o cadastro.
  const userAgent = texto(req.headers.get('user-agent'), 400);
  const privacidadeVersao = texto(body?.privacidadeVersao, 10) ?? '';
  const aceites = [
    { documento: 'termos_clinica_dpa', versao: aceiteVersao },
    ...(VERSAO_RE.test(privacidadeVersao) ? [{ documento: 'privacidade_termos', versao: privacidadeVersao }] : []),
  ].map((a) => ({ ...a, user_id: data?.user_id ?? null, email, contexto: 'cadastro_clinica', user_agent: userAgent }));
  const { error: errAceite } = await svc.from('consentimentos').insert(aceites);
  if (errAceite) console.error('aceites do cadastro', data?.clinica_id, errAceite.message);

  // Ciclo escolhido e WhatsApp da página (T-53). Se falhar, a dona ainda escolhe
  // o ciclo ao assinar e preenche o WhatsApp em Dados da clínica.
  const whatsapp = texto(body?.ownerTelefone, 20);
  if (data?.clinica_id) {
    const erros = await Promise.all([
      ciclo ? svc.from('assinaturas_clinicas').update({ ciclo }).eq('clinica_id', data.clinica_id) : null,
      whatsapp ? svc.from('clinicas').update({ whatsapp }).eq('id', data.clinica_id) : null,
      whatsapp ? svc.from('configuracoes_clinica').update({ whatsapp }).eq('clinica_id', data.clinica_id) : null,
    ]);
    for (const r of erros) if (r?.error) console.error('ciclo e WhatsApp do cadastro', data.clinica_id, r.error.message);
  }

  // Endereço completo (o resto da clínica veio no register_clinic_owner).
  const endereco = texto(body?.clinicaEndereco, 300);
  if (endereco && data?.clinica_id) {
    const { error: errEndereco } = await svc
      .from('configuracoes_clinica')
      .update({
        endereco,
        cep: texto(body?.clinicaCep, 9),
        rua: texto(body?.clinicaRua, 150),
        numero: texto(body?.clinicaNumero, 20),
        bairro: texto(body?.clinicaBairro, 100),
        cidade: texto(body?.clinicaCidade, 80),
        uf: texto(body?.clinicaUf, 2)?.toUpperCase() ?? null,
      })
      .eq('clinica_id', data.clinica_id);
    const { error: errClinica } = await svc
      .from('clinicas')
      .update({ endereco, atualizado_em: new Date().toISOString() })
      .eq('id', data.clinica_id);
    if (errEndereco || errClinica) console.error('endereço do cadastro', data.clinica_id, (errEndereco ?? errClinica)?.message);
  }

  // Boas-vindas (5.1) com o link de confirmar o e-mail. Sem Resend configurado
  // ou com erro, o cadastro segue e a tela orienta o "Esqueci a senha".
  const linkConfirmar = await gerarLinkAuth(svc, { tipo: 'signup', email, senha, destino: linkApp('/admin/boas-vindas') });
  const enviado = await avisarPorEmail({
    para: email,
    modelo: 'boas_vindas',
    dados: {
      nome: primeiroNome(nome),
      clinica: clinicaNome,
      trialAte: String(data?.trial_ate ?? ''),
      linkAcesso: linkConfirmar ?? linkApp('/login'),
    },
    chave: `boas-vindas:${data?.clinica_id}`,
  });
  const confirmacaoEnviada = !!linkConfirmar && !!enviado?.ok && !('pulado' in enviado);

  return json({ ok: true, userId: data?.user_id, clinicaId: data?.clinica_id, trialAte: data?.trial_ate, confirmacaoEnviada });
}
