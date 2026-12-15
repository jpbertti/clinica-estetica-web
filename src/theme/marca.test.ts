import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// O app se chama Lembrê (antes: Vellora). Com acento nos textos; sem acento
// onde não cabe (arquivos, chaves, identificadores: lembre, LembreLoader).
const raiz = join(__dirname, '../..');
const ler = (p: string) => readFileSync(join(raiz, p), 'utf8');

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.(ts|tsx|css|html|json|webmanifest|js|toml|sql|md|ya?ml)$/.test(nome) ? [p] : [];
  });
}

describe('marca Lembrê', () => {
  it('o nome antigo não aparece no app, na pasta public nem nas funções', () => {
    const lugares = ['src', 'public', 'supabase/functions'].flatMap((d) => arquivos(join(raiz, d)));
    const soltos = ['index.html', 'vercel.json', 'README.md', 'DESIGN.md', 'FEATURES.md', '.env.example', 'supabase/config.toml']
      .map((p) => join(raiz, p));
    const achados = [...lugares, ...soltos]
      .filter((a) => !a.endsWith('marca.test.ts'))
      .filter((a) => /vellora/i.test(readFileSync(a, 'utf8')))
      .map((a) => relative(raiz, a));
    expect(achados).toEqual([]);
  });

  it('título, manifest e imagem de compartilhamento usam o nome novo', () => {
    const html = ler('index.html');
    expect(html).toMatch(/<title>Lembrê/);
    expect(html).toMatch(/og:image" content="\/og-lembre\.jpg"/);
    const manifest = JSON.parse(ler('public/manifest.webmanifest')) as { name: string; short_name: string };
    expect(manifest.name).toBe('Lembrê');
    expect(manifest.short_name).toBe('Lembrê');
  });

  it('os arquivos de marca existem', () => {
    for (const p of [
      'public/favicon.ico', 'public/lembre_escrito.webp', 'public/lembre_escrito_360.webp', 'public/og-lembre.jpg',
      'public/icons/icon-32.png', 'public/icons/icon-180.png', 'public/icons/icon-192.png', 'public/icons/icon-512.png',
    ]) expect(existsSync(join(raiz, p)), p).toBe(true);
    expect(existsSync(join(raiz, 'public/vellora_escrito.webp'))).toBe(false);
    expect(existsSync(join(raiz, 'public/og-vellora.jpg'))).toBe(false);
  });

  it('o favicon.ico traz os tamanhos de 16 a 256', () => {
    const ico = readFileSync(join(raiz, 'public/favicon.ico'));
    expect(ico.readUInt16LE(2)).toBe(1); // tipo ícone
    const n = ico.readUInt16LE(4);
    const lados = Array.from({ length: n }, (_, i) => ico[6 + i * 16] || 256).sort((a, b) => a - b);
    expect(lados).toEqual([16, 32, 48, 64, 128, 256]);
  });
});
