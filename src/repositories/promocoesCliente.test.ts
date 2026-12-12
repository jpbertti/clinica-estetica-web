// Promoções da cliente: das clínicas com agendamento, favoritas e visitadas,
// na ordem que o banco devolve (minhas_clinicas_promocao).
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { arg, chamou, eq, sb } from '@/test/supabaseMock';
import { MAX_PROMOS_CLIENTE, promotionsRepo } from './promotions';
import { clinicasRepo } from './clinicas';

beforeEach(() => sb.limpar());

const clinica = (id: string) => ({ id, slug: `slug-${id}`, nome_comercial: `Clínica ${id}` });
const linha = (id: string, clinica_id: string, ordem: number) => ({
  id, clinica_id, ordem, titulo: id, subtitulo: null, imagem_url: null, servico_id: null, pacote_id: null,
  ativo: true, servico: null, pacote: null, clinica: clinica(clinica_id),
});

describe('promoções da cliente', () => {
  it('sem clínica ligada à cliente: nem consulta as promoções', async () => {
    sb.responder({ 'rpc:minhas_clinicas_promocao': { data: [] } });
    expect(await promotionsRepo.listParaCliente()).toEqual([]);
    expect(sb.de('promocoes')).toHaveLength(0);
  });

  it('busca só as ativas dessas clínicas e ordena pela clínica, depois pela ordem dela', async () => {
    sb.responder({
      'rpc:minhas_clinicas_promocao': { data: [{ clinica_id: 'c2', prioridade: 1 }, { clinica_id: 'c1', prioridade: 2 }] },
      promocoes: { data: [linha('a', 'c1', 0), linha('b', 'c2', 1), linha('c', 'c2', 0), linha('d', 'c1', 1)] },
    });
    const lista = await promotionsRepo.listParaCliente();
    expect(lista.map((p) => p.id)).toEqual(['c', 'b', 'a', 'd']);
    expect(lista[0].clinica).toEqual({ id: 'c2', slug: 'slug-c2', nome: 'Clínica c2' });
    const consulta = sb.de('promocoes')[0];
    expect(chamou(consulta, 'in', 'clinica_id', ['c2', 'c1'])).toBe(true);
    expect(eq(consulta, 'ativo')).toBe(true);
  });

  it(`no máximo ${MAX_PROMOS_CLIENTE} banners`, async () => {
    sb.responder({
      'rpc:minhas_clinicas_promocao': { data: [{ clinica_id: 'c1', prioridade: 1 }] },
      promocoes: { data: Array.from({ length: 20 }, (_, i) => linha(`p${i}`, 'c1', i)) },
    });
    expect(await promotionsRepo.listParaCliente()).toHaveLength(MAX_PROMOS_CLIENTE);
  });
});

describe('visita à clínica', () => {
  it('grava uma vez por pessoa e clínica; se falhar, tenta de novo na próxima', async () => {
    sb.responder({ 'rpc:registrar_visita_clinica': { error: { message: 'sem rede' } } });
    await clinicasRepo.registrarVisita('u9', 'c9');
    sb.responder({});
    await clinicasRepo.registrarVisita('u9', 'c9');
    await clinicasRepo.registrarVisita('u9', 'c9');
    await clinicasRepo.registrarVisita('u8', 'c9');
    const chamadas = sb.de('rpc:registrar_visita_clinica');
    expect(chamadas).toHaveLength(3);
    expect(arg(chamadas[0], 'rpc')).toEqual({ p_clinica_id: 'c9' });
  });
});
