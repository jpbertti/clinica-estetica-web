// Fase 2, item 2.7 (Avaliação geral, H5): buckets públicos com pasta da
// clínica ou da pessoa, só imagem e até 5 MB. As policies estão em
// supabase/tests/seguranca_c11_storage.sql.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { caminhoPublico, imagemAceita, TAMANHO_MAX_IMAGEM } from '@/lib/uploadPublico';

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
const CLINICA = '11111111-2222-4333-8444-555555555555';

describe('caminho do upload', () => {
  it('começa pela pasta (id) e usa a extensão do tipo', () => {
    const c = caminhoPublico(CLINICA, 'promo', 'image/webp', 1700000000000);
    expect(c).toMatch(new RegExp(`^${CLINICA}/promo_1700000000000_[a-z0-9]+[.]webp$`));
  });

  it('pasta que não é id é recusada', () => {
    expect(() => caminhoPublico('procedimentos', 'x', 'image/png')).toThrow();
    expect(() => caminhoPublico('../outra', 'x', 'image/png')).toThrow();
  });

  it('o prefixo não muda a pasta', () => {
    expect(caminhoPublico(CLINICA, '../../x', 'image/png').split('/')).toHaveLength(2);
  });
});

describe('tipo e tamanho', () => {
  it('aceita JPG, PNG, WebP e GIF até 5 MB', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp', 'image/gif']) {
      expect(imagemAceita({ type, size: 1000 })).toBe(true);
    }
    expect(imagemAceita({ type: 'image/png', size: TAMANHO_MAX_IMAGEM })).toBe(true);
  });

  it('recusa SVG, HTML, vazio e acima de 5 MB', () => {
    expect(imagemAceita({ type: 'image/svg+xml', size: 1000 })).toBe(false);
    expect(imagemAceita({ type: 'text/html', size: 1000 })).toBe(false);
    expect(imagemAceita({ type: 'image/png', size: 0 })).toBe(false);
    expect(imagemAceita({ type: 'image/png', size: TAMANHO_MAX_IMAGEM + 1 })).toBe(false);
  });
});

describe('uploads passam pelo helper', () => {
  const arquivos = [
    'src/repositories/promotions.ts',
    'src/repositories/products.ts',
    'src/repositories/services.ts',
    'src/repositories/professionals.ts',
    'src/repositories/clients.ts',
    'src/repositories/appointments.ts',
    'src/stores/auth.ts',
    'src/pages/admin/configuracoes/AdminDadosClinicaPage.tsx',
    'src/pages/admin/servicos/AdminServicosPage.tsx',
  ];

  it('nenhum envia direto para um bucket público nem usa bucket reserva', () => {
    for (const f of arquivos) {
      const fonte = ler(f);
      expect(fonte, f).not.toMatch(/storage\s*\.from\('(perfis|servicos|produtos|promocoes|avaliacoes|clinicas)'\)\s*\.upload/);
      expect(fonte, f).toContain('enviarImagemPublica(');
    }
  });
});
