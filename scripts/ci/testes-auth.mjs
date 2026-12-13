// Testes com o Supabase Auth (GoTrue) de verdade, no Supabase local do CI.
// Sem dependências: fala com a API REST do Auth e com o banco pelo psql.
// Uso: API_URL, ANON_KEY, SERVICE_ROLE_KEY e DB_URL no ambiente.
import { execFileSync } from 'node:child_process';

const { API_URL, ANON_KEY, SERVICE_ROLE_KEY, DB_URL } = process.env;
if (!API_URL || !ANON_KEY || !SERVICE_ROLE_KEY || !DB_URL) throw new Error('Faltam API_URL, ANON_KEY, SERVICE_ROLE_KEY ou DB_URL.');

const SENHA = 'Senha-de-teste-123';
const resultados = [];
const ok = (nome, passou, detalhe = '') => {
  resultados.push({ nome, passou: !!passou });
  console.log(`${passou ? 'ok   ' : 'FALHA'} ${nome}${detalhe ? ` — ${detalhe}` : ''}`);
};

function sql(consulta) {
  return execFileSync('psql', [DB_URL, '-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-c', consulta], { encoding: 'utf8' }).trim();
}

async function auth(caminho, corpo, chave = ANON_KEY) {
  const r = await fetch(`${API_URL}/auth/v1${caminho}`, {
    method: 'POST',
    headers: { apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  let json = null;
  try { json = await r.json(); } catch { /* sem corpo */ }
  return { status: r.status, json };
}

const entrar = (email, senha = SENHA) => auth('/token?grant_type=password', { email, password: senha });

/** Abre o link do e-mail como o navegador faria e devolve o destino (com os tokens no #). */
async function abrirLink(link) {
  const r = await fetch(link, { redirect: 'manual' });
  return r.headers.get('location') ?? '';
}

const confirmado = (email) => sql(`SELECT email_confirmed_at IS NOT NULL FROM auth.users WHERE email = '${email}'`) === 't';

function contaNaoConfirmada(email) {
  sql(`INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
         raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
       VALUES ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', '${email}',
         extensions.crypt('${SENHA}', extensions.gen_salt('bf')), NULL,
         '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
       INSERT INTO auth.identities (id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, provider_id)
       SELECT gen_random_uuid(), id, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now(), now(), email
         FROM auth.users WHERE email = '${email}';`);
}

// ── Sondagem do GoTrue com a confirmação de e-mail desligada ────────────────
contaNaoConfirmada('sonda.recovery@auth.test');
contaNaoConfirmada('sonda.magic@auth.test');
contaNaoConfirmada('sonda.invite@auth.test');

const e1 = await entrar('sonda.recovery@auth.test');
ok('A1 conta não confirmada não entra com senha', e1.status === 400, `${e1.status} ${JSON.stringify(e1.json)}`);

for (const [tipo, email] of [['recovery', 'sonda.recovery@auth.test'], ['magiclink', 'sonda.magic@auth.test'], ['invite', 'sonda.invite@auth.test']]) {
  const g = await auth('/admin/generate_link', { type: tipo, email, redirect_to: 'http://127.0.0.1:3000/redefinir-senha?convite=1' }, SERVICE_ROLE_KEY);
  const link = g.json?.action_link;
  ok(`A2 generate_link ${tipo} para conta não confirmada`, g.status === 200 && link, `${g.status} ${link ? '' : JSON.stringify(g.json)}`);
  if (!link) continue;
  const destino = await abrirLink(link);
  ok(`A3 link ${tipo} volta ao app com sessão`, destino.includes('access_token='), destino.replace(/access_token=[^&]+/, 'access_token=…').replace(/refresh_token=[^&]+/, 'refresh_token=…').slice(0, 220));
  ok(`A4 link ${tipo} confirma o e-mail`, confirmado(email));
  const depois = await entrar(email);
  ok(`A5 depois do link ${tipo}, a senha entra`, depois.status === 200, `${depois.status} ${JSON.stringify(depois.json)}`);
  console.log('     ', sql(`SELECT email_confirmed_at, confirmed_at, last_sign_in_at, recovery_sent_at, banned_until, (SELECT count(*) FROM auth.identities i WHERE i.user_id = u.id) FROM auth.users u WHERE email = '${email}'`));
}

contaNaoConfirmada('sonda.signup@auth.test');
{
  const g = await auth('/admin/generate_link', { type: 'signup', email: 'sonda.signup@auth.test', password: SENHA, redirect_to: 'http://127.0.0.1:3000/admin/boas-vindas' }, SERVICE_ROLE_KEY);
  ok('A7 generate_link signup para conta não confirmada', g.status === 200 && g.json?.action_link, `${g.status} ${g.json?.action_link ? '' : JSON.stringify(g.json)}`);
  if (g.json?.action_link) {
    const destino = await abrirLink(g.json.action_link);
    ok('A7 link signup volta com sessão', destino.includes('access_token='), destino.replace(/#.*/, '#…'));
    ok('A7 link signup confirma', confirmado('sonda.signup@auth.test'));
    const d = await entrar('sonda.signup@auth.test');
    ok('A7 depois do link signup, a senha continua', d.status === 200, `${d.status} ${d.status === 200 ? '' : JSON.stringify(d.json)}`);
  }
}

const cad = await auth('/signup', { email: 'sonda.sozinha@auth.test', password: SENHA });
ok('A6 cliente que se cadastra sozinha já sai com sessão', cad.status === 200 && cad.json?.access_token, `${cad.status}`);

const falhas = resultados.filter((r) => !r.passou).length;
console.log(`\nRESULTADO: ${resultados.length} teste(s), ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
