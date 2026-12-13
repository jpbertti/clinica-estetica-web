// Testes com o Supabase Auth (GoTrue) de verdade, no Supabase local do CI
// (auditoria 12/12, V6, decisão D3). Sem dependências: fala com as APIs REST
// do Auth e do banco e usa o psql para preparar e conferir.
//
// O que se confere, com a confirmação de e-mail desligada (como em produção):
//   - conta criada no banco (dono da clínica, equipe) não entra com senha até
//     abrir o link do e-mail;
//   - o link de confirmação do dono mantém a senha que ele escolheu;
//   - o link de criar senha da equipe confirma o e-mail e invalida a senha
//     que a clínica conhecia; a pessoa define a dela;
//   - o link vale uma vez;
//   - a cliente que se cadastra sozinha entra na hora e recebe as boas-vindas
//     do Lembrê; as contas criadas pelo servidor não recebem.
//
// Uso: API_URL, ANON_KEY, SERVICE_ROLE_KEY e DB_URL no ambiente (o job
// "Testes do Auth" do CI). Banco descartável: o script grava nele.
import { execFileSync } from 'node:child_process';

const { API_URL, ANON_KEY, SERVICE_ROLE_KEY, DB_URL } = process.env;
if (!API_URL || !ANON_KEY || !SERVICE_ROLE_KEY || !DB_URL) throw new Error('Faltam API_URL, ANON_KEY, SERVICE_ROLE_KEY ou DB_URL.');

const SENHA_SEED = '123456'; // senha das contas do seed demo (scripts/dev/seed_demo.sql)
const APP = 'http://127.0.0.1:3000';
const resultados = [];
const ok = (nome, passou, detalhe = '') => {
  resultados.push({ nome, passou: !!passou });
  console.log(`${passou ? 'ok   ' : 'FALHA'} ${nome}${detalhe ? ` — ${detalhe}` : ''}`);
};

function sql(consulta) {
  return execFileSync('psql', [DB_URL, '-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-c', consulta], { encoding: 'utf8' }).trim();
}

async function chamar(caminho, { metodo = 'POST', corpo, token = ANON_KEY } = {}) {
  const r = await fetch(`${API_URL}${caminho}`, {
    method: metodo,
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  let json = null;
  try { json = await r.json(); } catch { /* sem corpo */ }
  return { status: r.status, json };
}

const entrar = (email, senha) => chamar('/auth/v1/token?grant_type=password', { corpo: { email, password: senha } });

async function gerarLink(corpo) {
  const r = await fetch(`${API_URL}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const json = await r.json();
  return json?.action_link ?? null;
}

/** Abre o link do e-mail como o navegador faria: devolve o destino e os tokens do #. */
async function abrirLink(link) {
  const r = await fetch(link, { redirect: 'manual' });
  const destino = r.headers.get('location') ?? '';
  const hash = new URLSearchParams(destino.split('#')[1] ?? '');
  return { destino: destino.split('#')[0], token: hash.get('access_token'), tipo: hash.get('type'), erro: hash.get('error_code') };
}

const confirmado = (email) => sql(`SELECT email_confirmed_at IS NOT NULL FROM auth.users WHERE email = '${email}'`) === 't';
const tarefas = (email) =>
  sql(`SELECT COALESCE(string_agg(corpo->>'tarefa', ',' ORDER BY n), '') FROM public._chamadas_teste
        WHERE corpo->>'usuarioId' = (SELECT id::text FROM auth.users WHERE email = '${email}')`);

// Os e-mails saem por invoke_edge_function; aqui ela só anota o pedido.
sql(`CREATE TABLE IF NOT EXISTS public._chamadas_teste (n SERIAL, funcao TEXT, corpo JSONB);
     CREATE OR REPLACE FUNCTION public.invoke_edge_function(p_name TEXT, p_body JSONB DEFAULT '{}'::jsonb)
     RETURNS BIGINT LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $f$
         INSERT INTO public._chamadas_teste (funcao, corpo) VALUES (p_name, p_body) RETURNING n::bigint;
     $f$;`);

// ── Dono da clínica ─────────────────────────────────────────────────────────
const DONO = 'dono@auth.test';
const SENHA_DONO = 'Senha-do-dono-123';
sql(`SELECT public.register_clinic_owner('${DONO}', '${SENHA_DONO}', 'Dono Teste', NULL, 'Clínica Auth', 'clinica-auth',
       NULL, NULL, NULL, (SELECT id FROM public.planos_assinatura WHERE ativo LIMIT 1))`);
{
  const antes = await entrar(DONO, SENHA_DONO);
  ok('U1 dono não entra antes de confirmar o e-mail', antes.status === 400 && antes.json?.error_code === 'email_not_confirmed',
    `${antes.status} ${antes.json?.error_code ?? ''}`);
  const link = await gerarLink({ type: 'signup', email: DONO, password: SENHA_DONO, redirect_to: `${APP}/admin/boas-vindas` });
  const aberto = link ? await abrirLink(link) : {};
  ok('U2 o link de confirmação volta ao painel com sessão', aberto.token && aberto.destino === `${APP}/admin/boas-vindas`, aberto.destino);
  ok('U3 o link confirma o e-mail do dono', confirmado(DONO));
  const depois = await entrar(DONO, SENHA_DONO);
  ok('U4 depois de confirmar, o dono entra com a senha que escolheu', depois.status === 200, String(depois.status));
  ok('U5 o dono não recebe as boas-vindas da cliente', tarefas(DONO) === '', tarefas(DONO));
}

// ── Profissional adicionada pelo admin ──────────────────────────────────────
const PROF = 'nova.prof@auth.test';
const SENHA_DA_CLINICA = 'Senha-que-a-clinica-sabe-1';
{
  const adminEmail = sql(`SELECT p.email FROM public.perfis p
      JOIN public.profissional_clinicas pc ON pc.profissional_id = p.id AND pc.papel = 'admin' AND pc.ativo
      JOIN public.clinicas c ON c.id = pc.clinica_id AND c.slug = 'bella-estetica' ORDER BY p.id LIMIT 1`);
  const clinica = sql(`SELECT id FROM public.clinicas WHERE slug = 'bella-estetica'`);
  const admin = await entrar(adminEmail, SENHA_SEED);
  ok('U6 admin do seed entra', admin.status === 200, String(admin.status));
  const criar = await chamar('/rest/v1/rpc/register_user_as_admin', {
    token: admin.json?.access_token,
    corpo: { p_email: PROF, p_password: SENHA_DA_CLINICA, p_nome: 'Nova Profissional', p_tipo: 'profissional', p_clinica: clinica, p_papel: 'profissional' },
  });
  ok('U7 admin adiciona a profissional', criar.status === 200, `${criar.status} ${criar.status === 200 ? '' : JSON.stringify(criar.json)}`);
  ok('U8 sai o convite da equipe', tarefas(PROF) === 'convite_equipe', tarefas(PROF));

  const comSenhaDaClinica = await entrar(PROF, SENHA_DA_CLINICA);
  ok('U9 a senha que a clínica digitou não entra', comSenhaDaClinica.status === 400, `${comSenhaDaClinica.status} ${comSenhaDaClinica.json?.error_code ?? ''}`);

  const link = await gerarLink({ type: 'recovery', email: PROF, redirect_to: `${APP}/redefinir-senha?convite=1` });
  const aberto = link ? await abrirLink(link) : {};
  ok('U10 o link do convite abre a tela de criar senha com sessão', aberto.token && aberto.tipo === 'recovery'
    && aberto.destino === `${APP}/redefinir-senha?convite=1`, `${aberto.destino} ${aberto.tipo}`);
  ok('U11 o link confirma o e-mail', confirmado(PROF));

  const nova = 'Senha-que-so-ela-sabe-2';
  const definir = await chamar('/auth/v1/user', { metodo: 'PUT', token: aberto.token, corpo: { password: nova } });
  ok('U12 ela define a própria senha', definir.status === 200, String(definir.status));
  ok('U13 com a senha dela, entra', (await entrar(PROF, nova)).status === 200);
  ok('U14 a senha da clínica continua sem valer', (await entrar(PROF, SENHA_DA_CLINICA)).status === 400);
  ok('U15 confirmar não manda as boas-vindas da cliente', tarefas(PROF) === 'convite_equipe', tarefas(PROF));

  const deNovo = link ? await abrirLink(link) : {};
  ok('U16 o mesmo link não abre de novo', !deNovo.token && !!deNovo.erro, `${deNovo.erro ?? ''}`);
}

// ── Cliente que se cadastra sozinha ─────────────────────────────────────────
{
  const SOZINHA = 'sozinha@auth.test';
  const cad = await chamar('/auth/v1/signup', { corpo: { email: SOZINHA, password: 'Senha-da-cliente-3', data: { full_name: 'Cliente Sozinha' } } });
  ok('U17 a cliente que se cadastra sozinha entra na hora', cad.status === 200 && !!cad.json?.access_token, String(cad.status));
  ok('U18 e recebe as boas-vindas do Lembrê', tarefas(SOZINHA) === 'boas_vindas_conta', tarefas(SOZINHA));
}

const falhas = resultados.filter((r) => !r.passou).length;
console.log(`\nRESULTADO: ${resultados.length} teste(s), ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
