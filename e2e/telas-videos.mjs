// Telas dos vídeos da landing (auditoria 12/12, item 10.19).
//
// Roda no workflow "Telas dos vídeos" (.github/workflows/videos.yml), contra o
// Supabase local do CI e o app compilado em http://127.0.0.1:3000, como os
// testes de ponta a ponta. Monta a clínica demo "Espaço Bella Estética" com
// clientes, atendimentos e um termo, TODOS FICTÍCIOS, e guarda os prints de
// cada passo em telas-videos/ (celular de 390 x 844, tela 2x). Os vídeos são
// montados depois, com o HyperFrames, a partir desses prints.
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
const SAIDA = 'telas-videos';
fs.mkdirSync(SAIDA, { recursive: true });
const SLUG = 'bella-estetica';
const SENHA = 'senha-videos-123';
const SENHA_SEED = '123456'; // senha das contas do seed demo
const FUSO = 'America/Sao_Paulo';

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

// ── Dados fictícios ─────────────────────────────────────────────────────────
const clinica = sql(`SELECT id FROM public.clinicas WHERE slug = ${lit(SLUG)}`);
assert.ok(clinica, 'rode o seed demo antes');
const prof = (nome) => sql(`SELECT id FROM public.perfis WHERE nome_completo = ${lit(nome)} AND tipo = 'profissional' LIMIT 1`);
const ana = prof('Ana Souza');
const bruno = prof('Bruno Lima');
assert.ok(ana && bruno, 'profissionais do seed demo não encontradas');

// Foto da clínica (a mesma foto de ambiente da landing) e o catálogo dos vídeos.
const FOTO = lit(`${BASE}/landing/v2/sala_m.webp`);
sql(`UPDATE public.clinicas SET logo_url = ${FOTO} WHERE id = ${lit(clinica)}`);
sql(`UPDATE public.configuracoes_clinica SET logo_url = ${FOTO}, cidade = 'São Paulo', uf = 'SP' WHERE clinica_id = ${lit(clinica)}`);
sql(`UPDATE public.servicos SET ativo = false WHERE clinica_id = ${lit(clinica)} AND nome = 'Massagem Relaxante'`);
const SERVICOS = [
  ['Design de Sobrancelhas', 70, 30],
  ['Drenagem Linfática', 140, 50],
  ['Peeling Químico', 220, 45],
  ['Microagulhamento', 280, 60],
];
for (const [nome, preco, min] of SERVICOS) {
  sql(`INSERT INTO public.servicos (clinica_id, nome, descricao, preco, duracao_minutos, ativo)
       SELECT ${lit(clinica)}, ${lit(nome)}, 'Serviço de demonstração.', ${preco}, ${min}, true
        WHERE NOT EXISTS (SELECT 1 FROM public.servicos WHERE clinica_id = ${lit(clinica)} AND nome = ${lit(nome)})`);
}
sql(`INSERT INTO public.profissional_servicos (profissional_id, servico_id)
     SELECT p, s.id FROM public.servicos s, unnest(array[${lit(ana)}, ${lit(bruno)}]::uuid[]) p
      WHERE s.clinica_id = ${lit(clinica)} AND s.ativo
     ON CONFLICT DO NOTHING`);
const servico = (nome) => sql(`SELECT id FROM public.servicos WHERE clinica_id = ${lit(clinica)} AND nome = ${lit(nome)}`);

/** Cliente fictícia, já confirmada e vinculada à clínica. */
async function cliente(nome) {
  const email = `${nome.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(/ /g, '.')}@exemplo.com`;
  const id = (await authAdmin('users', { email, password: SENHA, email_confirm: true, user_metadata: { nome_completo: nome, telefone: '11988887777' } })).id;
  sql(`INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (${lit(clinica)}, ${lit(id)}, 'servidor') ON CONFLICT DO NOTHING`);
  return { id, email };
}
const mariana = await cliente('Mariana Souza');
const juliana = await cliente('Juliana Prado');
const beatriz = await cliente('Beatriz Lopes');
const larissa = await cliente('Larissa Rocha');

// Amanhã (no fuso da clínica): o dia do lembrete e da agenda do vídeo.
const AMANHA = sql(`SELECT ((now() AT TIME ZONE '${FUSO}')::date + 1)::text`);
const quando = (hora) => `((${lit(AMANHA)}::date + time ${lit(hora)}) AT TIME ZONE '${FUSO}')`;
const agendar = (c, p, s, hora, status) =>
  sql(`INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status)
       SELECT ${lit(clinica)}, ${lit(c)}, ${lit(p)}, s.id, ${quando(hora)}, s.preco, ${lit(status)}
         FROM public.servicos s WHERE s.id = ${lit(s)}
       RETURNING acao_token`);
agendar(juliana.id, ana, servico('Limpeza de Pele Profunda'), '09:00', 'confirmado');
agendar(beatriz.id, bruno, servico('Design de Sobrancelhas'), '10:30', 'confirmado');
const token = agendar(mariana.id, ana, servico('Peeling Químico'), '14:00', 'pendente');
agendar(larissa.id, bruno, servico('Microagulhamento'), '16:00', 'confirmado');

const TERMO = [
  'TERMO DE CONSENTIMENTO LIVRE E ESCLARECIDO',
  'Eu, abaixo assinado(a), declaro que fui devidamente informado(a) pelo(a) profissional sobre o procedimento estético a ser realizado, seus objetivos, benefícios, riscos, possíveis reações e cuidados pré e pós-procedimento.',
  'Declaro que tive a oportunidade de esclarecer todas as minhas dúvidas e que respondi com veracidade às perguntas da ficha de avaliação, informando sobre meu histórico de saúde, alergias e uso de medicamentos.',
  'Estou ciente de que os resultados podem variar de acordo com as características individuais de cada organismo e autorizo a realização do procedimento, bem como o registro fotográfico para fins de acompanhamento da evolução do tratamento.',
  'Autorizo livremente a realização do procedimento e assumo o compromisso de seguir todas as orientações recomendadas.',
].join('\n\n');
const modelo = sql(`INSERT INTO public.termos_modelo (clinica_id, nome, descricao, conteudo, criado_por)
                    VALUES (${lit(clinica)}, 'Termo de consentimento geral', 'Para todos os procedimentos.', ${lit(TERMO)}, NULL)
                    RETURNING id`);

// ── Apoio das telas ─────────────────────────────────────────────────────────
const posicoes = {};
const browser = await chromium.launch({ channel: 'chrome' });
let paginaAtual = null; // para o print da falha

async function celular() {
  const ctx = await browser.newContext({
    locale: 'pt-BR',
    timezoneId: FUSO,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await ctx.addInitScript(() => localStorage.setItem('cookie_consent', 'rejected'));
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  paginaAtual = page;
  return { ctx, page };
}

/** Espera imagens, fontes e as animações de entrada; esconde os avisos (toasts). */
async function assentar(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: '[data-sonner-toaster]{display:none!important}' });
  await page.waitForTimeout(800);
}

/** Print da tela visível (o que cabe no celular). */
async function print(page, nome) {
  await assentar(page);
  await page.screenshot({ path: `${SAIDA}/${nome}.png`, animations: 'disabled' });
  console.log(`  ${nome}.png`);
}

/**
 * Tela que rola no vídeo, em três camadas: `<nome>_pagina.png` (a página
 * inteira, sem o que fica fixo), `<nome>_topo.png` e `<nome>_base.png` (as
 * faixas fixas de cima e de baixo, que ficam paradas enquanto a página rola).
 * As alturas das faixas vão para o posicoes.json.
 */
async function printRolavel(page, nome) {
  await assentar(page);
  const faixas = await page.evaluate(() => {
    const alto = innerHeight;
    let topo = 0;
    let base = alto;
    const fixos = [];
    for (const el of document.querySelectorAll('body *')) {
      const pos = getComputedStyle(el).position;
      if (pos !== 'fixed' && pos !== 'sticky') continue;
      const r = el.getBoundingClientRect();
      if (r.height === 0 || r.width < innerWidth * 0.5) continue;
      if (r.top <= 1 && r.bottom < alto * 0.4) topo = Math.max(topo, r.bottom);
      else if (r.bottom >= alto - 1 && r.top > alto * 0.6) base = Math.min(base, r.top);
      else continue;
      fixos.push(el);
    }
    fixos.forEach((el) => el.setAttribute('data-fixo-video', ''));
    return { topo: Math.ceil(topo), base: Math.floor(base), alto };
  });
  await page.screenshot({ path: `${SAIDA}/${nome}_tela.png`, animations: 'disabled' });
  // Faixas fixas com fundo transparente: só elas, sem a página que passa por trás.
  const soFixos = await page.addStyleTag({
    content: 'html,body{background:transparent!important}body *{visibility:hidden!important}[data-fixo-video],[data-fixo-video] *{visibility:visible!important}',
  });
  // O fundo translúcido (com desfoque) das barras deixaria a página aparecer
  // nítida por trás no vídeo: fica quase opaco, como o desfoque parece no celular.
  const fundos = await page.evaluate(() => {
    const antes = [];
    for (const el of document.querySelectorAll('[data-fixo-video], [data-fixo-video] *')) {
      // rgba(r, g, b, a) ou oklch(l c h / a): troca só o alfa.
      const cor = getComputedStyle(el).backgroundColor;
      const m = cor.match(/^(.*?)(,\s*|\s*\/\s*)([\d.]+)\)$/);
      if (!m || Number(m[3]) < 0.3 || Number(m[3]) >= 0.97) continue;
      antes.push([el, el.style.backgroundColor]);
      el.style.backgroundColor = `${m[1]}${m[2]}0.97)`;
    }
    window.__fundosVideo = antes;
    return antes.length;
  });
  if (faixas.topo > 0) {
    await page.screenshot({ path: `${SAIDA}/${nome}_topo.png`, omitBackground: true, clip: { x: 0, y: 0, width: 390, height: faixas.topo } });
  }
  if (faixas.base < faixas.alto) {
    await page.screenshot({ path: `${SAIDA}/${nome}_base.png`, omitBackground: true, clip: { x: 0, y: faixas.base, width: 390, height: faixas.alto - faixas.base } });
  }
  await soFixos.evaluate((el) => el.remove());
  if (fundos) await page.evaluate(() => window.__fundosVideo.forEach(([el, cor]) => (el.style.backgroundColor = cor)));
  const estilo = await page.addStyleTag({ content: '[data-fixo-video]{visibility:hidden!important}' });
  await page.screenshot({ path: `${SAIDA}/${nome}_pagina.png`, fullPage: true, animations: 'disabled' });
  await estilo.evaluate((el) => el.remove());
  const altura = await page.evaluate(() => document.documentElement.scrollHeight);
  posicoes[`${nome}_faixas`] = { ...faixas, altura };
  console.log(`  ${nome}_{pagina,topo,base}.png`);
}

/** Rola até o elemento ficar a `topo` px do alto da tela. */
async function rolarAte(locator, topo) {
  const caixa = await locator.boundingBox();
  await locator.page().evaluate((dy) => window.scrollBy(0, dy), caixa.y - topo);
  await locator.page().waitForTimeout(300);
}

/** Caixa do elemento em pixels da página (para o toque e a rolagem do vídeo). */
async function guardarPosicao(nome, locator) {
  const caixa = await locator.boundingBox();
  const rolagem = await locator.page().evaluate(() => window.scrollY);
  assert.ok(caixa, `sem posição para ${nome}`);
  posicoes[nome] = { x: caixa.x, y: caixa.y + rolagem, w: caixa.width, h: caixa.height };
}

async function entrar(page, email, senha) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(senha);
  await page.waitForFunction(
    () => [...document.querySelectorAll('input[name="cf-turnstile-response"]')].some((i) => i.value),
    null,
    { timeout: 30_000 },
  );
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
}

const rotuloDia = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

// ── Cenas ───────────────────────────────────────────────────────────────────
async function instalar() {
  const { ctx, page } = await celular();
  await page.goto(`${BASE}/c/${SLUG}`);
  await page.getByText('Espaço Bella Estética').first().waitFor();
  await print(page, 'instalar_clinica');
  // O que sobra de tela sob as barras do navegador no vídeo:
  // Chrome (status 24 + endereço 56) e Safari (status 47 + barra de baixo 92).
  for (const [nome, altura] of [['instalar_android', 764], ['instalar_ios', 705]]) {
    await page.setViewportSize({ width: 390, height: altura });
    await print(page, nome);
  }
  await ctx.close();
}

async function agendarCena() {
  const { ctx, page } = await celular();
  await entrar(page, mariana.email, SENHA);
  await page.goto(`${BASE}/c/${SLUG}`);
  await page.getByText('Design de Sobrancelhas').first().waitFor();
  await printRolavel(page, 'agendar_1_clinica');
  await guardarPosicao('agendar_servico', page.getByText('Limpeza de Pele Profunda').first());

  await page.getByText('Limpeza de Pele Profunda').first().click();
  await page.getByRole('button', { name: 'Reservar agora' }).first().click();
  await page.getByText('Selecione um profissional').waitFor();
  await page.getByRole('button', { name: /Ana Souza/ }).first().click();
  // Depois de amanhã: o dia de amanhã já tem a agenda do vídeo do lembrete.
  const dia = sql(`SELECT (${lit(AMANHA)}::date + 1)::text`);
  await page.getByRole('button', { name: new RegExp(rotuloDia(dia), 'i') }).first().click();
  const horario = page.locator('button').filter({ hasText: /^\s*14:30\s*$/ }).first();
  await horario.waitFor({ timeout: 30_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await printRolavel(page, 'agendar_2_horarios');
  await guardarPosicao('agendar_horario', horario);
  await guardarPosicao('agendar_mes', page.getByText(/de 20\d\d$/).first());
  await horario.click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await printRolavel(page, 'agendar_3_escolhido');
  await ctx.close();
}

async function lembreteCena() {
  const admin = await celular();
  await entrar(admin.page, `admin.${SLUG}@demo.com`, SENHA_SEED);
  const abrirAgenda = async (nome) => {
    await admin.page.goto(`${BASE}/admin/agendamentos`);
    await admin.page.getByRole('button', { name: new RegExp(rotuloDia(AMANHA), 'i') }).first().click();
    await admin.page.getByText('Peeling Químico').first().waitFor();
    await admin.page.evaluate(() => window.scrollTo(0, 0));
    await printRolavel(admin.page, nome);
    await guardarPosicao(`${nome}_card`, admin.page.getByText('Peeling Químico').first());
  };
  await abrirAgenda('lembrete_4_agenda_antes');

  const { ctx, page } = await celular();
  await page.goto(`${BASE}/lembrete/${token}`);
  const confirmar = page.getByRole('button', { name: 'Confirmar agendamento' });
  await confirmar.waitFor();
  await print(page, 'lembrete_2_link');
  await guardarPosicao('lembrete_confirmar', confirmar);
  await confirmar.click();
  await page.getByText('Presença confirmada!').waitFor();
  await print(page, 'lembrete_3_confirmado');
  await ctx.close();

  await abrirAgenda('lembrete_5_agenda_depois');
  await admin.ctx.close();
}

async function termoCena() {
  const { ctx, page } = await celular();
  await entrar(page, `admin.${SLUG}@demo.com`, SENHA_SEED);
  await page.goto(`${BASE}/admin/clientes/${mariana.id}/termo/novo?modelo=${modelo}`);
  const nome = page.getByLabel('Nome de quem assina');
  await nome.waitFor();
  if (!(await nome.inputValue())) await nome.fill('Mariana Souza');
  // Como no vídeo antigo: o fim do texto do termo em cima e a assinatura embaixo.
  await rolarAte(page.getByText('Nome e assinatura').first(), 250);
  const tela = page.locator('canvas').first();
  await print(page, 'termo_0');
  await guardarPosicao('termo_canvas', tela);

  // Assinatura feita com o "dedo": um M, as voltas do nome e o traço embaixo.
  const c = await tela.boundingBox();
  const px = (fx, fy) => [c.x + c.width * fx, c.y + c.height * fy];
  const tracos = [
    [[0.12, 0.74], [0.15, 0.4], [0.17, 0.24], [0.2, 0.5], [0.23, 0.72], [0.26, 0.42], [0.29, 0.26], [0.31, 0.5], [0.33, 0.7]],
    Array.from({ length: 60 }, (_, i) => {
      const t = i / 59;
      return [0.33 + t * 0.5, 0.68 - Math.sin(t * Math.PI * 6) ** 2 * 0.2];
    }),
    Array.from({ length: 12 }, (_, i) => {
      const t = i / 11;
      return [0.18 + t * 0.68, 0.86 - t * 0.06 + Math.sin(t * Math.PI) * 0.03];
    }),
  ];
  let quadro = 1;
  for (const [n, traco] of tracos.entries()) {
    await page.mouse.move(...px(...traco[0]));
    await page.mouse.down();
    for (let i = 1; i < traco.length; i++) {
      await page.mouse.move(...px(...traco[i]), { steps: 3 });
      if (n === 1 && i % 15 === 0 && i < traco.length - 1) await print(page, `termo_${quadro++}`);
    }
    await page.mouse.up();
    await print(page, `termo_${quadro++}`);
  }
  posicoes.termo_quadros = quadro - 1;
  await page.getByRole('button', { name: 'Salvar termo' }).click();
  await page.waitForURL(/\/termo\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await page.getByText('Assinado por').first().waitFor();
  await page.waitForTimeout(4500); // o aviso "Termo assinado e salvo." some
  await printRolavel(page, 'termo_assinado');
  await ctx.close();
}

// ── Execução ────────────────────────────────────────────────────────────────
let falhou = false;
for (const [nome, fn] of [
  ['instalar', instalar],
  ['agendar', agendarCena],
  ['lembrete', lembreteCena],
  ['termo', termoCena],
]) {
  try {
    console.log(`▶ ${nome}`);
    await fn();
  } catch (e) {
    falhou = true;
    console.log(`✗ ${nome}\n  ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n  ')}\n  url: ${paginaAtual?.url()}`);
    await paginaAtual?.screenshot({ path: `${SAIDA}/falha_${nome}.png`, fullPage: true }).catch(() => {});
  }
}
await browser.close();
fs.writeFileSync(`${SAIDA}/posicoes.json`, JSON.stringify({ amanha: AMANHA, ...posicoes }, null, 2));
if (falhou) process.exit(1);
