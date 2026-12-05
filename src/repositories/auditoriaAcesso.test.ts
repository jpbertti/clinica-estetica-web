// Fase 4, item 4.3: o prontuário que chega à tela vira registro de acesso.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { auditoriaAcessoRepo } from './auditoriaAcesso';
import { anamneseRepo } from './anamnese';
import { termosAssinadosRepo } from './termosAssinados';
import { fotosAntesDepoisRepo } from './fotosAntesDepois';

const RPC = 'rpc:registrar_acesso_prontuario';
const enviado = () => sb.de(RPC).map((c) => c.chamadas[0].a[0]);
// O aviso sai sem esperar a tela: deixa a promessa andar.
const esperar = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => sb.limpar());

describe('registrarLeitura', () => {
  it('manda cada id uma vez, sem vazios', async () => {
    await auditoriaAcessoRepo.registrarLeitura('ficha', ['f1', null, 'f2', 'f1', undefined, '']);
    expect(enviado()).toEqual([{ p_recurso: 'ficha', p_ids: ['f1', 'f2'] }]);
  });

  it('nada aberto: não chama o banco', async () => {
    await auditoriaAcessoRepo.registrarLeitura('termo', []);
    expect(sb.de(RPC)).toHaveLength(0);
  });

  it('erro no log não atrapalha a tela', async () => {
    sb.responder({ [RPC]: { error: { message: 'boom' } } });
    await expect(auditoriaAcessoRepo.registrarLeitura('fotos', ['s1'])).resolves.toBeUndefined();
  });
});

describe('listar', () => {
  it('traz quem acessou, com o nome', async () => {
    sb.responder({
      'rpc:listar_acessos_prontuario': {
        data: [{ criado_em: '2026-12-05T10:00:00Z', usuario_id: 'p1', usuario_nome: 'Ana', recurso: 'ficha', recurso_id: 'f1', acao: 'ver' }],
      },
    });
    const l = await auditoriaAcessoRepo.listar('c1', 'cli1');
    expect(l).toEqual([
      { criadoEm: '2026-12-05T10:00:00Z', usuarioId: 'p1', usuarioNome: 'Ana', recurso: 'ficha', recursoId: 'f1', acao: 'ver' },
    ]);
    expect(sb.de('rpc:listar_acessos_prontuario')[0].chamadas[0].a[0]).toEqual({ p_clinica: 'c1', p_cliente: 'cli1', p_limite: 100 });
  });

  it('sem permissão: o erro sobe para a tela mostrar', async () => {
    sb.responder({ 'rpc:listar_acessos_prontuario': { error: { message: 'Só o administrador', code: '42501' } } });
    await expect(auditoriaAcessoRepo.listar('c1', 'cli1')).rejects.toBeTruthy();
  });
});

describe('os repositórios do prontuário avisam o que leram', () => {
  it('fichas da cliente', async () => {
    sb.responder({ fichas_anamnese: { data: [{ id: 'f1' }, { id: 'f2' }] } });
    await anamneseRepo.listByClient('cli1');
    await esperar();
    expect(enviado()).toEqual([{ p_recurso: 'ficha', p_ids: ['f1', 'f2'] }]);
  });

  it('uma ficha aberta', async () => {
    sb.responder({ fichas_anamnese: { data: { id: 'f9' } } });
    await anamneseRepo.getById('f9');
    await esperar();
    expect(enviado()).toEqual([{ p_recurso: 'ficha', p_ids: ['f9'] }]);
  });

  it('termos do atendimento', async () => {
    sb.responder({ termos_assinados: { data: [{ id: 't1' }] } });
    await termosAssinadosRepo.listByAppointment('ag1');
    await esperar();
    expect(enviado()).toEqual([{ p_recurso: 'termo', p_ids: ['t1'] }]);
  });

  it('álbuns de fotos', async () => {
    sb.responder({ fotos_sessoes: { data: [{ id: 's1', arquivos: [] }] } });
    await fotosAntesDepoisRepo.listByClient('cli1');
    await esperar();
    expect(enviado()).toEqual([{ p_recurso: 'fotos', p_ids: ['s1'] }]);
  });

  it('ficha que não existe: nada a registrar', async () => {
    sb.responder({ fichas_anamnese: { data: null } });
    await anamneseRepo.getById('x');
    await esperar();
    expect(sb.de(RPC)).toHaveLength(0);
  });
});
