// Lista de clínicas: ordem de "Mais bem avaliadas" e busca sem acento.
import { describe, expect, it } from 'vitest';
import { normalizar, notaParaOrdenar } from './clinicasLista';

describe('notaParaOrdenar', () => {
  it('5,0 com uma avaliação não passa à frente de 4,9 com cem', () => {
    expect(notaParaOrdenar({ nota: 4.9, avaliacoes: 128 })).toBeGreaterThan(notaParaOrdenar({ nota: 5, avaliacoes: 1 }));
  });

  it('com o mesmo número de avaliações, vale a nota maior', () => {
    expect(notaParaOrdenar({ nota: 4.8, avaliacoes: 20 })).toBeGreaterThan(notaParaOrdenar({ nota: 4.5, avaliacoes: 20 }));
  });

  it('sem avaliação fica atrás de qualquer nota', () => {
    expect(notaParaOrdenar(undefined)).toBe(-1);
    expect(notaParaOrdenar({ nota: null, avaliacoes: 0 })).toBe(-1);
    expect(notaParaOrdenar({ nota: 1, avaliacoes: 1 })).toBeGreaterThan(-1);
  });
});

describe('normalizar', () => {
  it('ignora acento e maiúscula', () => {
    expect(normalizar('Clínica ÁUREA')).toBe('clinica aurea');
  });
});
