// Auditoria 12/12, 10.25: a primeira carga leva só o pt-BR das telas leves
// (`ptBRInicial`); o resto (`pt-BR-resto.ts`) baixa à parte. Este teste segue
// os imports estáticos das telas leves e do que sobe junto com o app, e exige
// que toda chave que eles usam esteja no `ptBRInicial`.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ptBRInicial } from './translations';
import ptBRResto from './pt-BR-resto';
import { ROTAS_LEVES, rotaLeve } from './rotasLeves';
import { scriptPreCarregar } from './preCarregar';

const SRC = join(__dirname, '..');
const ROTAS = readFileSync(join(SRC, 'routes/index.tsx'), 'utf8');
const TODAS = { ...ptBRInicial, ...ptBRResto };
const AREAS = new Set(Object.keys(TODAS).map((k) => k.split('.')[0]));

/** Página de cada rota leve, lida do src/routes/index.tsx. */
function paginaDaRota(rota: string): string | null {
  const esc = rota.replace(/[/-]/g, (c) => `\\${c}`);
  const m = ROTAS.match(new RegExp(`\\{ path: '${esc}', element: (?:guardedLazy|lazyPage|raizDoSite)\\(\\(\\) => import\\('@/([^']+)'\\)\\) \\}`));
  return m ? m[1] : null;
}

function resolver(de: string, esp: string): string | null {
  let base: string;
  if (esp.startsWith('@/')) base = join(SRC, esp.slice(2));
  else if (esp.startsWith('.')) base = resolve(dirname(de), esp);
  else return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (existsSync(c) && statSync(c).isFile() && /\.tsx?$/.test(c)) return c;
  }
  return null;
}

const DICIONARIOS = ['translations.ts', 'pt-BR-resto.ts', 'en-US.ts', 'completo.ts'].map((f) => join(SRC, 'i18n', f));

/** Arquivos alcançados por import estático (o routes/index.tsx só entra, sem seguir as páginas). */
function grafo(raizes: string[]): string[] {
  const visto = new Set<string>();
  const fila = [...raizes];
  while (fila.length) {
    const f = fila.pop()!;
    if (visto.has(f) || DICIONARIOS.includes(f)) continue;
    visto.add(f);
    if (f === join(SRC, 'routes/index.tsx')) continue;
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+'([^']+)'|^import\s+'([^']+)'/gms)) {
      const r = resolver(f, m[1] ?? m[2]);
      if (r) fila.push(r);
    }
  }
  return [...visto];
}

const paginas = ROTAS_LEVES.map((r) => paginaDaRota(r));
const arquivos = grafo([
  join(SRC, 'main.tsx'),
  join(SRC, 'routes/RootLayout.tsx'),
  join(SRC, 'routes/guards.tsx'),
  ...paginas.filter((p): p is string => !!p).map((p) => resolver(SRC, `@/${p}`)!),
]);

describe('i18n: primeira carga só com o pt-BR das telas leves', () => {
  it('toda rota leve existe no roteador e abre uma página', () => {
    expect(ROTAS_LEVES.filter((r, i) => !paginas[i])).toEqual([]);
  });

  it('rotaLeve reconhece as rotas leves, com ou sem barra no fim, e só elas', () => {
    expect(ROTAS_LEVES.every((r) => rotaLeve(r))).toBe(true);
    expect(rotaLeve('/login/')).toBe(true);
    expect(rotaLeve('/admin')).toBe(false);
    expect(rotaLeve('/clinicas')).toBe(false);
    expect(rotaLeve('/c/minha-clinica')).toBe(false);
  });

  it('o grafo das telas leves foi lido (guarda do próprio teste)', () => {
    const nomes = arquivos.map((a) => relative(SRC, a).replace(/\\/g, '/'));
    expect(nomes).toContain('pages/landing/LandingNovaPage.tsx');
    expect(nomes).toContain('pages/auth/LoginPage.tsx');
    expect(nomes).toContain('components/common/CookieConsentBanner.tsx');
    expect(nomes).not.toContain('pages/admin/dashboard/AdminDashboardPage.tsx');
  });

  it('toda chave usada pelas telas leves está no ptBRInicial', () => {
    const faltando: string[] = [];
    for (const arq of arquivos) {
      const s = readFileSync(arq, 'utf8');
      const nome = relative(SRC, arq).replace(/\\/g, '/');
      for (const m of s.matchAll(/['"`]([a-zA-Z0-9_]+\.[a-zA-Z0-9_.]*[a-zA-Z0-9_])['"`]/g)) {
        if (m[1] in TODAS && !(m[1] in ptBRInicial)) faltando.push(`${nome}: ${m[1]}`);
      }
      // Chave montada (`area.grupo.${x}`): o grupo inteiro vai na primeira carga.
      for (const m of s.matchAll(/`([a-zA-Z0-9_]+\.[a-zA-Z0-9_.]*)\$\{/g)) {
        if (!AREAS.has(m[1].split('.')[0])) continue;
        for (const k of Object.keys(TODAS)) {
          if (k.startsWith(m[1]) && !(k in ptBRInicial)) faltando.push(`${nome}: ${k} (de \`${m[1]}\${…}\`)`);
        }
      }
    }
    expect(faltando).toEqual([]);
  });

  it('nenhuma tela leve monta a chave inteira de uma variável (o teste não teria como conferir)', () => {
    const soltas = arquivos.filter((a) => /\bt\(\s*`\$\{/.test(readFileSync(a, 'utf8')));
    expect(soltas.map((a) => relative(SRC, a))).toEqual([]);
  });

  it('o script do <head> baixa o resto já na abertura, só fora das telas leves', () => {
    const roda = (rota: string) => {
      const links: { rel: string; href: string }[] = [];
      const documento = {
        createElement: () => ({ rel: '', href: '', crossOrigin: null }),
        head: { appendChild: (l: { rel: string; href: string }) => links.push(l) },
      };
      new Function('location', 'document', scriptPreCarregar('/assets/pt-BR-resto-x.js'))({ pathname: rota }, documento);
      return links.map((l) => `${l.rel} ${l.href}`);
    };
    expect(roda('/clinicas')).toEqual(['modulepreload /assets/pt-BR-resto-x.js']);
    expect(roda('/admin/agendamentos')).toEqual(['modulepreload /assets/pt-BR-resto-x.js']);
    expect(roda('/')).toEqual([]);
    expect(roda('/login/')).toEqual([]);
    // O plugin que põe o script no build continua ligado.
    expect(readFileSync(join(SRC, '..', 'vite.config.ts'), 'utf8')).toMatch(/plugins: \[react\(\), textosNaFrente\(\)\]/);
  });

  it('nenhuma chave está nas duas partes', () => {
    expect(Object.keys(ptBRInicial).filter((k) => k in ptBRResto)).toEqual([]);
  });

  it('a primeira parte continua pequena (menos de 1/5 das chaves)', () => {
    expect(Object.keys(ptBRInicial).length).toBeLessThan(Object.keys(TODAS).length / 5);
  });

  it('o app só chega ao resto por import dinâmico (completo.ts é só dos testes)', () => {
    const estaticos: string[] = [];
    const varrer = (dir: string) => {
      for (const nome of readdirSync(dir)) {
        const p = join(dir, nome);
        if (statSync(p).isDirectory()) varrer(p);
        else if (/\.tsx?$/.test(nome) && !/\.test\.tsx?$/.test(nome) && !p.startsWith(join(SRC, 'test'))) {
          const s = readFileSync(p, 'utf8');
          if (/from\s+'(?:\.\/|@\/i18n\/)(?:pt-BR-resto|completo)'/.test(s)) estaticos.push(relative(SRC, p));
        }
      }
    };
    varrer(SRC);
    expect(estaticos.filter((p) => p !== join('i18n', 'completo.ts'))).toEqual([]);
  });
});
