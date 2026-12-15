/**
 * Primeira carga da landing (auditoria 12/12, 10.26): o que sobe com o app e a
 * própria landing não trazem o Supabase, o GSAP nem o Lenis por import
 * estático. Esses três baixam à parte, depois que a página aparece (a sessão,
 * os planos e os efeitos de rolagem). Se um import estático voltar, o pacote
 * entra de novo na primeira carga de quem chega pela landing.
 */
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scriptPreCarregar } from '@/i18n/preCarregar';

const SRC = join(__dirname, '../..');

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

/** Import estático (não conta `import type` nem `import()`). */
const IMPORT = /^(?:import|export)\s+(?!type\b)[^;]*?from\s+'([^']+)'|^import\s+'([^']+)'/gms;

/** Arquivos alcançados por import estático e os pacotes que cada um importa. */
function grafo(raizes: string[]) {
  const visto = new Map<string, string[]>();
  const fila = [...raizes];
  while (fila.length) {
    const f = fila.pop()!;
    if (visto.has(f)) continue;
    const pacotes: string[] = [];
    visto.set(f, pacotes);
    for (const m of readFileSync(f, 'utf8').matchAll(IMPORT)) {
      const esp = m[1] ?? m[2];
      const r = resolver(f, esp);
      if (r) fila.push(r);
      pacotes.push(esp);
    }
  }
  return visto;
}

const PROIBIDO = /^(?:gsap|lenis)(?:\/|$)|^@supabase\/|^@\/lib\/supabase$/;
const nome = (f: string) => relative(SRC, f).replace(/\\/g, '/');

const arquivos = grafo([join(SRC, 'main.tsx'), join(SRC, 'pages/landing/LandingNovaPage.tsx')]);

describe('landing: primeira carga sem Supabase, GSAP e Lenis', () => {
  it('o grafo foi lido (guarda do próprio teste)', () => {
    const nomes = [...arquivos.keys()].map(nome);
    expect(nomes).toContain('routes/index.tsx');
    expect(nomes).toContain('pages/landing/LandingNovaPage.tsx');
    expect(nomes).toContain('components/landing/nova/EncaixeDemo.tsx');
  });

  it('nada da primeira carga importa esses pacotes de forma estática', () => {
    const achados = [...arquivos]
      .flatMap(([f, pacotes]) => pacotes.filter((p) => PROIBIDO.test(p)).map((p) => `${nome(f)} -> ${p}`))
      .sort();
    expect(achados, 'Use import() depois do primeiro desenho (src/lib/movimento.ts, src/lib/sessao.ts).').toEqual([]);
  });
});

describe('landing: o script do <head> já pede o pedaço da landing', () => {
  const roda = (rota: string) => {
    const links: { rel: string; href: string }[] = [];
    const documento = {
      createElement: () => ({ rel: '', href: '', crossOrigin: null }),
      head: { appendChild: (l: { rel: string; href: string }) => links.push(l) },
    };
    const paginas = {
      '/': ['/assets/LandingNovaPage-x.js', '/assets/format-x.js', '/assets/LandingNovaPage-x.css'],
      '*': ['/assets/comSessao-x.js', '/assets/vendor-supabase-x.js'],
    };
    new Function('location', 'document', scriptPreCarregar('/assets/pt-BR-resto-x.js', paginas))({ pathname: rota }, documento);
    return links.map((l) => `${l.rel} ${l.href}`);
  };

  it('na landing: o JS e o CSS dela, sem o resto dos textos', () => {
    expect(roda('/')).toEqual([
      'modulepreload /assets/LandingNovaPage-x.js',
      'modulepreload /assets/format-x.js',
      'stylesheet /assets/LandingNovaPage-x.css',
    ]);
  });

  it('nas outras telas: nada da landing, e a sessão e os guardas já na abertura', () => {
    expect(roda('/login')).toEqual(['modulepreload /assets/comSessao-x.js', 'modulepreload /assets/vendor-supabase-x.js']);
    expect(roda('/clinicas')).toEqual([
      'modulepreload /assets/pt-BR-resto-x.js',
      'modulepreload /assets/comSessao-x.js',
      'modulepreload /assets/vendor-supabase-x.js',
    ]);
  });

  it('o build passa o pedaço da landing para o script', () => {
    expect(readFileSync(join(SRC, '..', 'vite.config.ts'), 'utf8')).toMatch(/src\/pages\/landing\/LandingNovaPage\.tsx/);
  });
});
