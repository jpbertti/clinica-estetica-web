#!/usr/bin/env node
/**
 * Mede o app como um celular comum numa rede ruim (item 31).
 *
 * Abre cada página numa primeira visita (sem cache e sem service worker), com a
 * rede e a CPU de um celular mais lento, e mostra LCP, FCP, CLS, tempo travado
 * e quanto baixou. Usa o Chrome instalado na máquina (playwright-core, sem
 * baixar navegador).
 *
 * Uso:
 *   npm run build && npm run preview          (num terminal)
 *   npm run medir:rede-lenta                   (em outro)
 *
 * Opções:
 *   --url http://localhost:4173     endereço do app (padrão: o do vite preview)
 *   --paginas /,login,c/minha-clinica   páginas, separadas por vírgula
 *   --perfil 4g-lenta | 3g          rede simulada (padrão 4g-lenta)
 *   --vezes 3                       medições por página (mostra a mediana)
 *   --orcamento-lcp 4000            falha (código 1) se alguma mediana passar disso
 *
 * Por que a rede é simulada aqui, e não pelo Chrome: a limitação do Chrome não
 * vale para localhost. Cada resposta só é entregue depois da latência e do tempo
 * de download na banda do perfil, dividida entre os arquivos. O vite preview não
 * comprime, então os textos (JS, CSS, HTML, JSON) contam com o tamanho em gzip,
 * como a Vercel entrega.
 */
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';

const PERFIS = {
  // O mesmo do Lighthouse no celular: 150 ms x 3,75 de latência, 1,6 Mbps, CPU 4x.
  '4g-lenta': { rtt: 562.5, kbps: 1474.56, cpu: 4 },
  // "Slow 3G" do Chrome.
  '3g': { rtt: 2000, kbps: 400, cpu: 4 },
};

// Bom / ruim (web.dev).
const LIMITES = { lcp: [2500, 4000], fcp: [1800, 3000], cls: [0.1, 0.25], tbt: [200, 600] };

function opcoes() {
  const args = process.argv.slice(2);
  const pega = (nome, padrao) => {
    const i = args.indexOf(`--${nome}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : padrao;
  };
  const perfil = pega('perfil', '4g-lenta');
  if (!PERFIS[perfil]) {
    console.error(`Perfil desconhecido: ${perfil}. Use: ${Object.keys(PERFIS).join(', ')}`);
    process.exit(2);
  }
  return {
    url: pega('url', 'http://localhost:4173').replace(/\/$/, ''),
    // Aceita "login" ou "/login" (no Git Bash, prefira sem a barra: ele troca
    // "/login" por um caminho do Windows).
    paginas: pega('paginas', '/,/login')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => (p.startsWith('/') ? p : `/${p}`)),
    perfil,
    vezes: Math.max(1, Number(pega('vezes', '3')) || 3),
    orcamentoLcp: Number(pega('orcamento-lcp', '0')) || 0,
  };
}

const TEXTO = /javascript|css|html|json|svg|text/;

async function medir(browser, url, perfil) {
  const ctx = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: perfil.cpu });

  const bytesPorSeg = (perfil.kbps * 1024) / 8;
  let livreEm = 0;
  let bytes = 0;
  let pedidos = 0;
  await page.route('**/*', async (route) => {
    const inicio = Date.now();
    let resp;
    try {
      resp = await route.fetch();
    } catch {
      return route.abort();
    }
    const body = await resp.body();
    const tipo = resp.headers()['content-type'] || '';
    const naRede = TEXTO.test(tipo) && body.length > 1000 ? gzipSync(body).length : body.length;
    bytes += naRede;
    pedidos++;
    // A banda é uma só: um arquivo começa a chegar quando o anterior termina.
    const comeca = Math.max(inicio + perfil.rtt, livreEm);
    livreEm = comeca + (naRede / bytesPorSeg) * 1000;
    const espera = livreEm - Date.now();
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    await route.fulfill({ response: resp, body });
  });

  await page.addInitScript(() => {
    const m = { lcp: 0, fcp: 0, cls: 0, tbt: 0, lcpEl: '' };
    window.__medidas = m;
    const obs = (type, fn) => {
      try {
        new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true });
      } catch {
        /* sem suporte */
      }
    };
    obs('largest-contentful-paint', (e) => {
      m.lcp = e.startTime;
      m.lcpEl = e.element ? `${e.element.tagName.toLowerCase()}.${String(e.element.className).split(' ')[0]}` : e.url.split('/').pop();
    });
    obs('paint', (e) => {
      if (e.name === 'first-contentful-paint') m.fcp = e.startTime;
    });
    obs('layout-shift', (e) => {
      if (!e.hadRecentInput) m.cls += e.value;
    });
    obs('longtask', (e) => {
      m.tbt += Math.max(0, e.duration - 50);
    });
  });

  await page.goto(url, { waitUntil: 'load', timeout: 180_000 });
  // Espera os dados e as imagens que chegam depois do load.
  await page.waitForTimeout(8000);
  const m = await page.evaluate(() => window.__medidas);
  await ctx.close();
  return { ...m, kb: bytes / 1024, pedidos };
}

const mediana = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

function nota(nome, valor) {
  const [bom, ruim] = LIMITES[nome];
  return valor <= bom ? 'bom' : valor <= ruim ? 'melhorar' : 'RUIM';
}

const seg = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;

async function main() {
  const op = opcoes();
  const perfil = PERFIS[op.perfil];
  console.log(`Rede ${op.perfil} (latência ${perfil.rtt} ms, ${perfil.kbps} kbps), CPU ${perfil.cpu}x, tela 390 px, primeira visita.`);
  console.log(`${op.vezes} medição(ões) por página; mostra a mediana.\n`);

  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
  } catch (e) {
    console.error('Não achei o Google Chrome instalado. O script usa o Chrome da máquina.');
    console.error(String(e).split('\n')[0]);
    process.exit(2);
  }

  const linhas = [];
  let estourou = false;
  try {
    for (const caminho of op.paginas) {
      const url = op.url + caminho;
      const rodadas = [];
      for (let i = 0; i < op.vezes; i++) {
        try {
          rodadas.push(await medir(browser, url, perfil));
        } catch (e) {
          console.error(`Falhou em ${url}: ${String(e).split('\n')[0]}`);
          console.error('O app está no ar? Rode "npm run build && npm run preview" antes.');
          process.exitCode = 2;
          return;
        }
      }
      const lcp = mediana(rodadas.map((r) => r.lcp));
      const linha = {
        pagina: caminho,
        lcp,
        fcp: mediana(rodadas.map((r) => r.fcp)),
        cls: mediana(rodadas.map((r) => r.cls)),
        tbt: mediana(rodadas.map((r) => r.tbt)),
        kb: mediana(rodadas.map((r) => r.kb)),
        pedidos: mediana(rodadas.map((r) => r.pedidos)),
        lcpEl: rodadas.find((r) => r.lcp === lcp)?.lcpEl ?? '',
      };
      linhas.push(linha);
      if (op.orcamentoLcp && lcp > op.orcamentoLcp) estourou = true;
    }
  } finally {
    await browser.close();
  }
  if (!linhas.length) return;

  console.table(
    Object.fromEntries(
      linhas.map((l) => [
        l.pagina,
        {
          LCP: `${seg(l.lcp)} (${nota('lcp', l.lcp)})`,
          FCP: `${seg(l.fcp)} (${nota('fcp', l.fcp)})`,
          CLS: `${l.cls.toFixed(3).replace('.', ',')} (${nota('cls', l.cls)})`,
          'Tempo travado': `${Math.round(l.tbt)} ms (${nota('tbt', l.tbt)})`,
          Baixou: `${Math.round(l.kb)} KB`,
          Pedidos: l.pedidos,
          'Elemento do LCP': l.lcpEl,
        },
      ]),
    ),
  );

  if (estourou) {
    console.error(`\nAlguma página passou do orçamento de LCP (${op.orcamentoLcp} ms).`);
    process.exitCode = 1;
  }
}

main();
