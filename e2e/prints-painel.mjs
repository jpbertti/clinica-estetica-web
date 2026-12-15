// Prints das telas do painel (admin e super admin) para aprovar mudanças visuais.
//
// Roda no workflow "Prints do painel" (.github/workflows/prints.yml), contra o
// Supabase local do CI com o seed demo (dados fictícios) e o app compilado em
// http://127.0.0.1:3000. Guarda um print de página inteira por tela e largura
// em prints-painel/<largura>/<tela>.png.
//
// Antes dos prints, cria clientes e atendimentos FICTÍCIOS na clínica demo, para
// as listas e o painel não saírem vazios.
//
// Precisa de: API_URL, SERVICE_ROLE_KEY, DB_URL (supabase status -o env).
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const BASE = process.env.APP_URL ?? 'http://127.0.0.1:3000';
const { API_URL, SERVICE_ROLE_KEY, DB_URL } = process.env;
for (const [k, v] of Object.entries({ API_URL, SERVICE_ROLE_KEY, DB_URL })) {
  if (!v) throw new Error(`Falta a variável ${k}.`);
}
const SAIDA = 'prints-painel';
const SLUG = 'bella-estetica';
const SENHA_SEED = '123456'; // senha das contas do seed demo
const FUSO = 'America/Sao_Paulo';

const sql = (q) => execFileSync('psql', [DB_URL, '-XAtq', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim();
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

// ── Dados fictícios ─────────────────────────────────────────────────────────
const clinica = sql(`SELECT id FROM public.clinicas WHERE slug = ${lit(SLUG)}`);
assert.ok(clinica, 'rode o seed demo antes');

async function novaCliente(nome) {
  const email = `${nome.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(/ /g, '.')}.prints@exemplo.com`;
  const r = await fetch(`${API_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'senha-prints-123', email_confirm: true, user_metadata: { nome_completo: nome, telefone: '11988887777' } }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Auth admin users: ${r.status} ${JSON.stringify(j)}`);
  sql(`INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (${lit(clinica)}, ${lit(j.id)}, 'servidor') ON CONFLICT DO NOTHING`);
  return j.id;
}
const clientes = [];
for (const nome of ['Mariana Souza', 'Juliana Prado', 'Beatriz Lopes', 'Larissa Rocha', 'Camila Nunes']) {
  clientes.push(await novaCliente(nome));
}
const cliente = clientes[0];

// Atendimentos concluídos nos últimos dias e alguns confirmados para amanhã.
const servicos = sql(`SELECT s.id || '|' || ps.profissional_id FROM public.servicos s
  JOIN public.profissional_servicos ps ON ps.servico_id = s.id
  WHERE s.clinica_id = ${lit(clinica)} AND s.ativo ORDER BY s.nome`).split('\n').filter(Boolean);
assert.ok(servicos.length, 'serviços do seed demo não encontrados');
clientes.forEach((c, i) => {
  for (const [dia, hora, status] of [[-(i + 2), '10:00', 'concluido'], [-(i + 9), '15:00', 'concluido'], [1, `${9 + i}:00`, 'confirmado']]) {
    const [s, p] = servicos[(i + dia + 20) % servicos.length].split('|');
    // Uma regra do banco (horário, conflito) pode recusar um horário: segue sem ele.
    try {
      sql(`INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status)
         SELECT ${lit(clinica)}, ${lit(c)}, ${lit(p)}, s.id,
                (((now() AT TIME ZONE '${FUSO}')::date + ${dia}) + time ${lit(hora)}) AT TIME ZONE '${FUSO}',
                -- A regra chk_data_hora_futura compara com criado_em: o passado nasce no passado.
                LEAST(now(), (((now() AT TIME ZONE '${FUSO}')::date + ${dia}) AT TIME ZONE '${FUSO}')), s.preco, ${lit(status)}
           FROM public.servicos s WHERE s.id = ${lit(s)}`);
    } catch (e) {
      console.log(`atendimento pulado (${dia} ${hora}): ${String(e.stderr ?? e.message).split('\n')[0]}`);
    }
  }
});

const ADMIN = [
  ['admin-painel', '/admin'],
  ['admin-painel-detalhe', '/admin/dashboard/detalhes/fat_total'],
  ['admin-atividades', '/admin/atividades'],
  ['admin-lista-espera', '/admin/lista-espera'],
  ['admin-lembretes', '/admin/lembretes'],
  ['admin-servicos', '/admin/servicos'],
  ['admin-servico-novo', '/admin/servicos/novo'],
  ['admin-pacote-novo', '/admin/servicos/pacotes/novo'],
  ['admin-clientes', '/admin/clientes'],
  ['admin-cliente-novo', '/admin/clientes/novo'],
  ['admin-clientes-importar', '/admin/clientes/importar'],
  ...(cliente ? [['admin-cliente-detalhe', `/admin/clientes/${cliente}`]] : []),
  ['admin-modelos-ficha', '/admin/modelos-ficha'],
  ['admin-modelos-termo', '/admin/modelos-termo'],
  ['admin-profissionais', '/admin/profissionais'],
  ['admin-profissional-novo', '/admin/profissionais/novo'],
  ['admin-produtos', '/admin/produtos'],
  ['admin-produto-novo', '/admin/produtos/novo'],
  ['admin-caixa', '/admin/caixa'],
  ['admin-caixa-historico', '/admin/caixa/historico'],
  ['admin-configuracoes', '/admin/configuracoes'],
  ['admin-config-dados', '/admin/configuracoes/dados'],
  ['admin-config-pagamentos', '/admin/configuracoes/pagamentos'],
  ['admin-horarios', '/admin/horarios'],
  ['admin-promocoes', '/admin/promocoes'],
  ['admin-fidelidade', '/admin/fidelidade'],
  ['admin-assinatura', '/admin/assinatura'],
  ['admin-relatorios', '/admin/reports-admin'],
  ['admin-relatorio-financeiro', '/admin/reports-admin/detalhes/financeiro?periodo=mes'],
];
const SUPER = [
  ['super-painel', '/super/dashboard'],
  ['super-clinicas', '/super/clinicas'],
  ['super-clinica-nova', '/super/clinicas/novo'],
  ['super-clientes', '/super/clientes'],
  ['super-mensalidades', '/super/mensalidades'],
  ['super-cupons', '/super/cupons'],
];
const LARGURAS = [
  ['1440', { width: 1440, height: 900 }],
  ['1920', { width: 1920, height: 1080 }],
];

async function entrar(page, email) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(SENHA_SEED);
  // CAPTCHA com a chave de teste: espera o token antes de entrar.
  await page.waitForFunction(
    () => [...document.querySelectorAll('input[name="cf-turnstile-response"]')].some((i) => i.value),
    null,
    { timeout: 30_000 },
  );
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
}

async function fotografar(page, pasta, nome, rota) {
  await page.goto(`${BASE}${rota}`);
  await page.waitForLoadState('networkidle').catch(() => {});
  // Esqueletos e spinners somem antes do print.
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"], .animate-pulse'), null, { timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${pasta}/${nome}.png`, fullPage: true });
}

const browser = await chromium.launch({ channel: 'chrome' });
let falhas = 0;
try {
  for (const [rotulo, viewport] of LARGURAS) {
    const pasta = `${SAIDA}/${rotulo}`;
    fs.mkdirSync(pasta, { recursive: true });
    for (const [email, telas] of [[`admin.${SLUG}@demo.com`, ADMIN], ['super@demo.com', SUPER]]) {
      const ctx = await browser.newContext({ viewport, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce' });
      // Aviso de cookies já respondido, para não cobrir a tela.
      await ctx.addInitScript(() => localStorage.setItem('cookie_consent', 'rejected'));
      const page = await ctx.newPage();
      await entrar(page, email);
      for (const [nome, rota] of telas) {
        try {
          await fotografar(page, pasta, nome, rota);
          console.log(`ok ${rotulo} ${nome}`);
        } catch (e) {
          falhas += 1;
          console.log(`FALHOU ${rotulo} ${nome}: ${e.message.split('\n')[0]}`);
        }
      }
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
if (falhas) process.exitCode = 1;
