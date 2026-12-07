// 7.1: tags e fotos das avaliações ficam em coluna JSON; a tela recebe listas de texto.
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { textos } from './evaluations';

describe('textos (tags e fotos da avaliação)', () => {
  it('lista vira lista de textos', () => {
    expect(textos(['pontual', 3])).toEqual(['pontual', '3']);
  });

  it('vazio ou fora do formato vira lista vazia', () => {
    expect(textos(null)).toEqual([]);
    expect(textos(undefined)).toEqual([]);
    expect(textos({ a: 1 })).toEqual([]);
    expect(textos('x')).toEqual([]);
  });
});
