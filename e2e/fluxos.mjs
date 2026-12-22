// Testes de ponta a ponta (PR 8, auditoria 12/12, item 10.21).
//
// Roda no CI contra o Supabase local (banco, Auth e Edge Functions) e o app
// já compilado, servido em http://127.0.0.1:3000 (o site_url do Auth local).
// Três fluxos:
//   1. cadastro de clínica, com a chave de teste do CAPTCHA e a confirmação do e-mail;
//   2. reserva com pagamento Pix, com o Asaas falso e o webhook com o token de teste;
//   3. caixa: abrir, receber um atendimento em dinheiro e fechar.
//
// Precisa de: API_URL, SERVICE_ROLE_KEY, DB_URL (supabase status -o env), o
// Asaas falso na porta 4010 e o Chrome do runner. Em falha, guarda o print da
// tela em e2e-resultados/ (dados fictícios).
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const BASE = process.env.APP_URL ?? 'http://127.0.0.1:3000';
const ASAAS = process.env.ASAAS_FALSO_URL ?? 'http://127.0.0.1:4010';
const { API_URL, SERVICE_ROLE_KEY, DB_URL } = process.env;
for (const [k, v] of Object.entries({ API_URL, SERVICE_ROLE_KEY, DB_URL })) {
  if (!v) throw new Error(`Falta a variável ${k}.`);
}
const RESULTADOS = 'e2e-resultados';
fs.mkdirSync(RESULTADOS, { recursive: true });
const SENHA = 'senha-e2e-123';
const SLUG = 'bella-estetica';
const SENHA_SEED = '123456'; // senha das contas do seed demo
const marca = Date.now().toString(36);

// ── Apoio ───────────────────────────────────────────────────────────────────
const sql = (q) => execFileSync('psql', [DB_URL, '-XAtq', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim();
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

async function authAdmin(caminho, corpo) {
  const r = await fetch(`${API_URL}/auth/v1/admin/${caminho}`, {
    method: 'POST',
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Auth admin ${caminho}: ${r.status} ${JSON.stringify(j)}`);
  return j;
}

/** Conta já confirmada (como a cliente que se cadastra sozinha). */
const criarCliente = async (email, nome) =>
  (await authAdmin('users', { email, password: SENHA, email_confirm: true, user_metadata: { nome_completo: nome, telefone: '11988887777' } })).id;

/** CPF fictício com os dígitos verificadores certos (o Asaas falso não confere). */
function cpfFicticio() {
  const n = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  for (const tam of [9, 10]) {
    const soma = n.slice(0, tam).reduce((s, d, i) => s + d * (tam + 1 - i), 0);
    const r = (soma * 10) % 11;
    n.push(r === 10 ? 0 : r);
  }
  return n.join('');
}

/** Espera o Turnstile (chave de teste) entregar o token. */
async function esperarCaptcha(page) {
  await page.waitForFunction(
    () => [...document.querySelectorAll('input[name="cf-turnstile-response"]')].some((i) => i.value),
    null,
    { timeout: 30_000 },
  );
}

async function entrar(page, email, senha = SENHA) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(senha);
  await esperarCaptcha(page);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

/**
 * Campo de dinheiro com máscara: limpa e digita os centavos. O modal pode
 * preencher o campo logo depois de abrir (o fechamento traz o valor esperado),
 * então confere o que ficou e digita de novo se não bater.
 */
const digitarValor = async (campo, centavos) => {
  const digitos = (v) => v.replace(/\D/g, '').replace(/^0+/, '');
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    await campo.fill('');
    await campo.pressSequentially(String(centavos));
    await new Promise((ok) => setTimeout(ok, 300));
    if (digitos(await campo.inputValue()) === String(centavos)) return;
  }
  throw new Error(`o campo de valor não ficou com ${centavos} centavos: ${await campo.inputValue()}`);
};

// ── Fluxos ──────────────────────────────────────────────────────────────────
async function cadastroDeClinica(page) {
  const email = `dona.${marca}@exemplo.com`;
  const nomeClinica = `Clínica E2E ${marca}`;
  await page.goto(`${BASE}/cadastro-clinica`);
  const continuar = () => page.getByRole('button', { name: 'Continuar' }).click();

  await page.getByLabel('Nome completo').fill('Dona E2E');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Telefone (WhatsApp)').fill('11977776666');
  await continuar();
  await page.getByLabel('Nome comercial').fill(nomeClinica);
  await page.getByLabel('Cidade').fill('São Paulo');
  await page.getByLabel('UF').fill('SP');
  await continuar();
  await page.getByRole('radio', { name: /Pro/ }).click();
  await continuar();
  await page.getByRole('checkbox').check();
  await esperarCaptcha(page);
  await page.getByRole('button', { name: 'Criar minha conta' }).click();
  await page.getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor({ timeout: 30_000 });

  // Clínica criada no servidor, com o dono sem confirmar e os dois aceites.
  const clinica = sql(`SELECT id FROM public.clinicas WHERE nome_comercial = ${lit(nomeClinica)}`);
  assert.ok(clinica, 'a clínica não foi criada');
  assert.equal(sql(`SELECT email_confirmed_at IS NULL FROM auth.users WHERE email = ${lit(email)}`), 't', 'o dono nasceu confirmado');

  // Antes de confirmar, a senha não entra.
  await entrar(page, email);
  await page.getByText(/Confirme seu e-mail pelo link que enviamos/).waitFor({ timeout: 15_000 });

  // O link do e-mail de boas-vindas (signup, com a senha) confirma e abre o painel.
  const link = await authAdmin('generate_link', { type: 'signup', email, password: SENHA, redirect_to: `${BASE}/admin/boas-vindas` });
  await page.goto(link.action_link ?? link.properties?.action_link);
  await page.waitForURL(/\/admin/, { timeout: 30_000 });
  assert.equal(sql(`SELECT email_confirmed_at IS NOT NULL FROM auth.users WHERE email = ${lit(email)}`), 't', 'o link não confirmou o e-mail');

  // Depois de confirmar, a senha escolhida no cadastro entra. Limpa a sessão
  // fora do app (num arquivo estático do mesmo site): com o app aberto, ele podia
  // regravar a sessão logo depois da limpeza e o /login voltava para o /admin.
  await page.goto(`${BASE}/manifest.webmanifest`);
  await page.context().clearCookies();
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await entrar(page, email);
  await page.waitForURL(/\/admin/, { timeout: 30_000 });
}

async function reservaComPix(page) {
  const email = `cliente.pix.${marca}@exemplo.com`;
  const clienteId = await criarCliente(email, 'Cliente Pix E2E');
  sql(`UPDATE public.perfis SET cpf = ${lit(cpfFicticio())} WHERE id = ${lit(clienteId)}`);
  const clinica = sql(`SELECT id FROM public.clinicas WHERE slug = ${lit(SLUG)}`);
  const servico = sql(`SELECT nome FROM public.servicos WHERE clinica_id = ${lit(clinica)} AND ativo ORDER BY nome LIMIT 1`);

  await entrar(page, email);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
  await page.goto(`${BASE}/c/${SLUG}/servicos`);
  await page.getByText(servico, { exact: true }).first().click();
  await page.getByRole('button', { name: 'Reservar agora' }).first().click();

  // Primeira profissional e primeiro horário livre.
  await page.getByText('Selecione um profissional').waitFor();
  const nomes = sql(
    `SELECT string_agg(p.nome_completo, '|') FROM public.perfis p JOIN public.profissional_clinicas pc ON pc.profissional_id = p.id
      WHERE pc.clinica_id = ${lit(clinica)} AND pc.papel = 'profissional'`,
  ).split('|');
  await page.getByRole('button', { name: new RegExp(nomes.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')) }).first().click();
  // O horário só libera depois de tocar no dia (o primeiro com vaga já vem marcado).
  await page.getByRole('button', { pressed: true, name: /-feira|sábado|domingo/ }).click();
  await page.locator('button').filter({ hasText: /^\s*\d\d:\d\d\s*$/ }).first().click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Continuar' }).click();
  // Passo 2: como pagar (nada gravado ainda). Passo 3: confirma e vai ao Pix.
  await page.getByText('Pagar online agora').click();
  await page.getByRole('button', { name: 'Confirmar e pagar' }).click();
  await page.getByRole('button', { name: 'Pagar agora' }).click();
  await page.getByText('PIX-E2E-COPIA-E-COLA').first().waitFor({ timeout: 30_000 });

  // O Asaas recebe o Pix e avisa pelo webhook, com o token da clínica.
  const cobrancas = await (await fetch(`${ASAAS}/_e2e/cobrancas`)).json();
  const cobranca = cobrancas.at(-1);
  assert.ok(cobranca?.id, 'nenhuma cobrança chegou ao Asaas falso');
  await fetch(`${ASAAS}/_e2e/pagar/${cobranca.id}`, { method: 'POST' });
  const r = await fetch(`${API_URL}/functions/v1/asaas-webhook?c=${clinica}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'asaas-access-token': 'token-webhook-e2e' },
    body: JSON.stringify({ id: `evt_${marca}`, event: 'PAYMENT_RECEIVED', payment: { id: cobranca.id, status: 'RECEIVED' } }),
  });
  assert.equal(r.status, 200, `webhook respondeu ${r.status}: ${await r.text()}`);

  // A tela acompanha a cobrança e mostra o sucesso; o agendamento fica pago.
  await page.waitForURL(/sucesso-agendamento/, { timeout: 30_000 });
  assert.equal(
    sql(`SELECT pago FROM public.agendamentos WHERE cliente_id = ${lit(clienteId)} ORDER BY criado_em DESC LIMIT 1`),
    't',
    'o agendamento não ficou pago',
  );
  assert.equal(sql(`SELECT status FROM public.pagamentos_transacoes WHERE gateway_payment_id = ${lit(cobranca.id)}`), 'confirmado');
}

async function caixa(page) {
  const clinica = sql(`SELECT id FROM public.clinicas WHERE slug = ${lit(SLUG)}`);
  const clienteId = await criarCliente(`cliente.caixa.${marca}@exemplo.com`, 'Cliente Caixa E2E');
  // Atendimento de R$ 150, ainda sem pagamento, no primeiro horário em que a
  // profissional está livre: a reserva com Pix, que roda antes, pode ter
  // ficado com a próxima hora (o banco recusa atendimento sobreposto).
  const ag = sql(`
    INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
    SELECT ${lit(clinica)}, ${lit(clienteId)}, pc.profissional_id, s.id, now() + make_interval(mins => m), 150, 'confirmado'
      FROM public.profissional_clinicas pc, public.servicos s, generate_series(60, 720, 30) AS m
     WHERE pc.clinica_id = ${lit(clinica)} AND pc.papel = 'profissional' AND s.clinica_id = ${lit(clinica)}
       AND NOT EXISTS (
             SELECT 1 FROM public.agendamentos a
              WHERE a.profissional_id = pc.profissional_id
                AND a.data_hora > now() + make_interval(mins => m) - interval '4 hours'
                AND a.data_hora < now() + make_interval(mins => m) + interval '4 hours')
     ORDER BY m, pc.profissional_id, s.nome LIMIT 1
    RETURNING id`);
  assert.ok(ag, 'nenhum horário livre para o atendimento do caixa');

  await entrar(page, `admin.${SLUG}@demo.com`, SENHA_SEED);
  await page.waitForURL(/\/admin/, { timeout: 30_000 });

  // Abre o caixa com R$ 100 na gaveta.
  await page.goto(`${BASE}/admin/caixa`);
  await page.getByRole('button', { name: 'Abrir caixa hoje' }).click();
  await digitarValor(page.getByLabel('Saldo inicial em dinheiro'), 10000);
  await page.getByRole('button', { name: 'Abrir', exact: true }).click();
  await page.getByRole('button', { name: 'Fechar caixa' }).waitFor({ timeout: 15_000 });

  // Recebe o atendimento em dinheiro pela ficha da cliente.
  await page.goto(`${BASE}/admin/clientes/${clienteId}`);
  await page.getByRole('tab', { name: 'Agendamentos' }).click();
  await page.getByRole('button', { name: 'Ações', exact: true }).first().click();
  await page.getByText('Lançar pagamento').click();
  await page.getByRole('button', { name: 'Dinheiro', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar pagamento' }).click();
  await page.getByText('Pagamento lançado.').waitFor({ timeout: 15_000 });
  assert.equal(sql(`SELECT pago AND caixa_id IS NOT NULL FROM public.agendamentos WHERE id = ${lit(ag)}`), 't', 'o recebimento não entrou no caixa');

  // Gaveta: 100 + 150. Fecha contando R$ 250, sem diferença.
  await page.goto(`${BASE}/admin/caixa`);
  await page.getByText('Dinheiro esperado na gaveta').waitFor();
  await page.getByText(/R\$\s?250,00/).first().waitFor({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Fechar caixa' }).click();
  await digitarValor(page.getByLabel('Saldo final em dinheiro contado'), 25000);
  await page.getByRole('button', { name: 'Confirmar fechamento' }).click();
  await page.getByRole('button', { name: 'Abrir caixa hoje' }).waitFor({ timeout: 15_000 });
  const fechado = sql(`SELECT status || '|' || saldo_final_real FROM public.caixas WHERE clinica_id = ${lit(clinica)} ORDER BY aberto_em DESC LIMIT 1`);
  assert.match(fechado, /^fechado\|250(\.00)?$/, `caixa não fechou certo: ${fechado}`);
}

// ── Execução ────────────────────────────────────────────────────────────────
const fluxos = [
  ['Cadastro de clínica', cadastroDeClinica],
  ['Reserva com pagamento Pix', reservaComPix],
  ['Caixa: abrir, receber e fechar', caixa],
];
const so = process.argv[2];
const browser = await chromium.launch({ channel: 'chrome' });
const falhas = [];
const resumo = ['### Testes de ponta a ponta', '', '| Fluxo | Resultado | Tempo |', '| --- | --- | --- |'];
for (const [nome, fn] of fluxos) {
  if (so && !nome.toLowerCase().includes(so.toLowerCase())) continue;
  const ctx = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', viewport: { width: 1280, height: 900 } });
  // Cookies recusados antes de cada página (o aviso cobriria os botões de baixo).
  await ctx.addInitScript(() => localStorage.setItem('cookie_consent', 'rejected'));
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e)));
  const inicio = Date.now();
  try {
    await fn(page);
    console.log(`✓ ${nome}`);
    resumo.push(`| ${nome} | ok | ${((Date.now() - inicio) / 1000).toFixed(1)}s |`);
  } catch (e) {
    falhas.push(nome);
    const arq = `${RESULTADOS}/${nome.replace(/[^\p{L}\d]+/gu, '-').toLowerCase()}.png`;
    await page.screenshot({ path: arq, fullPage: true }).catch(() => {});
    console.log(`✗ ${nome}\n  ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n  ')}\n  url: ${page.url()}`);
    if (erros.length) console.log(`  erros da página: ${erros.slice(0, 3).join(' | ')}`);
    resumo.push(`| ${nome} | **falhou** | ${((Date.now() - inicio) / 1000).toFixed(1)}s |`);
  }
  await ctx.close();
}
await browser.close();
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, resumo.join('\n') + '\n');
if (falhas.length) {
  console.log(`::error::Falharam: ${falhas.join(', ')}`);
  process.exit(1);
}
