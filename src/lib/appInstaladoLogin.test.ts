// App instalado (PWA): abre sempre no login, nunca na landing. No navegador nada muda.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const raiz = path.resolve(__dirname, '../..');
const ler = (p: string) => readFileSync(path.join(raiz, p), 'utf-8');

describe('app instalado abre no login', () => {
  it('o ícone abre /login, mantendo a identidade do app já instalado', () => {
    const manifest = JSON.parse(ler('public/manifest.webmanifest')) as { id?: string; start_url: string; scope: string };
    expect(manifest.start_url).toBe('/login');
    // Sem "id", o navegador usa o start_url como identidade: o "/" antigo segura quem já instalou.
    expect(manifest.id).toBe('/');
    expect(manifest.scope).toBe('/');
  });

  it('na raiz, o app instalado sem login vai para /login em vez da landing', () => {
    const rotas = ler('src/routes/index.tsx');
    const corpo = rotas.slice(rotas.indexOf('function Raiz('), rotas.indexOf('const raizDoSite'));
    expect(corpo).toMatch(/appInstalado\(\)[\s\S]*<Navigate to="\/login" replace \/>/);
    // Com login salvo, continua indo para a própria área pelo guard.
    expect(corpo.indexOf('temSessaoSalva()')).toBeLessThan(corpo.indexOf('appInstalado()'));
  });
});
