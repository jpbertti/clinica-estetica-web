// Lista de clínicas: nota das avaliações, busca por serviço e favoritas.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { arg, chamou, eq, sb } from '@/test/supabaseMock';
import { clinicasRepo } from './clinicas';

beforeEach(() => sb.limpar());

describe('vitrine', () => {
  it('nota, total e serviços por clínica', async () => {
    sb.responder({
      'rpc:clinicas_vitrine': {
        data: [
          { clinica_id: 'c1', nota_media: '4.5', total_avaliacoes: 2, servicos: 'Limpeza de pele' },
          { clinica_id: 'c2', nota_media: null, total_avaliacoes: 0, servicos: null },
        ],
      },
    });
    expect(await clinicasRepo.vitrine()).toEqual({
      c1: { nota: 4.5, avaliacoes: 2, servicos: 'Limpeza de pele' },
      c2: { nota: null, avaliacoes: 0, servicos: '' },
    });
  });
});

describe('favoritas', () => {
  it('lista os ids', async () => {
    sb.responder({ clinicas_favoritas: { data: [{ clinica_id: 'c1' }, { clinica_id: 'c3' }] } });
    expect(await clinicasRepo.favoritas()).toEqual(['c1', 'c3']);
  });

  it('marca sem repetir e desmarca só aquela clínica', async () => {
    await clinicasRepo.favoritar('c1', true);
    const marcar = sb.de('clinicas_favoritas')[0];
    expect(arg(marcar, 'upsert')).toEqual({ clinica_id: 'c1' });
    expect(arg(marcar, 'upsert', 1)).toMatchObject({ ignoreDuplicates: true });
    await clinicasRepo.favoritar('c1', false);
    const desmarcar = sb.de('clinicas_favoritas')[1];
    expect(chamou(desmarcar, 'delete')).toBe(true);
    expect(eq(desmarcar, 'clinica_id')).toBe('c1');
  });
});
