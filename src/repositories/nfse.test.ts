// Fase 5, item 5.2: o app pede a NFS-e à Edge Function emitir-nfse e mostra o
// que voltou. Erro da função sobe para a tela (antes era engolido).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { nfseRepo } from './nfse';

const FN = 'fn:emitir-nfse';
const LINHA = { id: 'n1', clinica_id: 'c1', agendamento_id: 'ag1', cliente_id: 'cli1', valor: 150, status: 'pendente' };
const enviado = () => sb.de(FN).map((c) => (c.chamadas[0].a[0] as { body: unknown }).body);

beforeEach(() => sb.limpar());

const INPUT = { clinicaId: 'c1', agendamentoId: 'ag1', clienteId: 'cli1', descricao: 'Limpeza', valor: 150 };

describe('emitir', () => {
  it('grava a nota e pede a emissão; devolve o estado que a função mandou', async () => {
    sb.responder({
      nfse_notas: { data: LINHA },
      [FN]: { data: { ok: true, nota: { ...LINHA, status: 'processando', externo_id: 'inv_1' } } },
    });
    const nota = await nfseRepo.emitir(INPUT);
    expect(enviado()).toEqual([{ notaId: 'n1', acao: 'emitir' }]);
    expect(nota.status).toBe('processando');
  });

  it('a função recusou (ex.: cliente sem CPF): o motivo sobe', async () => {
    sb.responder({
      nfse_notas: { data: LINHA },
      [FN]: { data: { ok: false, code: 'cliente_sem_cpf', message: 'Cadastre o CPF do cliente para emitir a nota.' } },
    });
    await expect(nfseRepo.emitir(INPUT)).rejects.toThrow(/CPF/);
  });

  it('função fora do ar: o erro sobe', async () => {
    sb.responder({ nfse_notas: { data: LINHA }, [FN]: { error: { message: 'FunctionsFetchError' } } });
    await expect(nfseRepo.emitir(INPUT)).rejects.toBeTruthy();
  });

  it('banco recusou a nota (não pago): nem chama a função', async () => {
    sb.responder({ nfse_notas: { error: { message: 'Só é possível emitir a NFS-e depois do pagamento.' } } });
    await expect(nfseRepo.emitir(INPUT)).rejects.toBeTruthy();
    expect(sb.de(FN)).toHaveLength(0);
  });
});

describe('acao', () => {
  it('consultar e cancelar vão para a mesma função', async () => {
    sb.responder({ [FN]: { data: { ok: true, nota: { ...LINHA, status: 'emitida', url_xml: 'https://x/n.xml' } } } });
    const nota = await nfseRepo.acao('n1', 'consultar');
    await nfseRepo.acao('n1', 'cancelar');
    expect(enviado()).toEqual([
      { notaId: 'n1', acao: 'consultar' },
      { notaId: 'n1', acao: 'cancelar' },
    ]);
    expect(nota).toMatchObject({ status: 'emitida', urlXml: 'https://x/n.xml' });
  });
});

describe('config', () => {
  it('lê e grava os campos do Asaas', async () => {
    sb.responder({
      nfse_config: {
        data: { clinica_id: 'c1', ativo: true, provedor: 'asaas', reter_iss: true, servico_municipal_id: '9', servico_municipal_nome: 'Estética' },
      },
    });
    const cfg = await nfseRepo.getConfig('c1');
    expect(cfg).toMatchObject({ provedor: 'asaas', reterIss: true, servicoMunicipalId: '9', servicoMunicipalNome: 'Estética' });

    await nfseRepo.saveConfig('c1', { ...cfg!, reterIss: false });
    const upsert = sb.de('nfse_config').at(-1)!.chamadas.find((c) => c.m === 'upsert')!.a[0];
    expect(upsert).toMatchObject({ reter_iss: false, servico_municipal_id: '9', servico_municipal_nome: 'Estética' });
  });

  it('sem config: provedor padrão é o Asaas', async () => {
    sb.responder({ nfse_config: { data: { clinica_id: 'c1' } } });
    expect((await nfseRepo.getConfig('c1'))?.provedor).toBe('asaas');
  });
});
