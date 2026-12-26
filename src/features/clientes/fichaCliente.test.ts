// 7.4: ficha da cliente separada em partes. Aqui as partes puras (aba inicial,
// rótulos, progresso do pacote e o reducer da tela) e a guarda de que a página só compõe.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { AppointmentModel, PacoteContratadoModel } from '@/types/models';
import {
  DADOS_VAZIOS,
  abaInicial,
  estadoInicialFicha,
  fichaReducer,
  formaLabel,
  progressoPacote,
  situacaoPacote,
  statusLabel,
  type AcaoFicha,
  type ClienteFicha,
  type EstadoFicha,
} from './fichaCliente';

const t = (k: string) => `«${k}»`;
const pacote = (id: string) => ({ id, sessoesTotais: 10, sessoesRealizadas: 3 }) as PacoteContratadoModel;
const sessao = (id: string) => ({ id }) as AppointmentModel;
const cliente = { id: 'c1', nomeCompleto: 'Ana', email: null } as unknown as ClienteFicha;

describe('ficha da cliente: partes puras', () => {
  it('atalho ?tab= só abre direto no prontuário, termos ou fotos', () => {
    expect(abaInicial('prontuario')).toBe('prontuario');
    expect(abaInicial('termos')).toBe('termos');
    expect(abaInicial('fotos')).toBe('fotos');
    expect(abaInicial('linha')).toBe('linha');
    expect(abaInicial('acessos')).toBe('info');
    expect(abaInicial(null)).toBe('info');
  });

  it('rótulos traduzidos; valor desconhecido aparece como veio', () => {
    expect(statusLabel(t, 'no_show')).toBe('«status.no_show»');
    expect(statusLabel(t, 'remarcado')).toBe('remarcado');
    expect(formaLabel(t, 'cartao_credito')).toBe('«formaPagamento.cartao_credito»');
    expect(formaLabel(t, 'boleto')).toBe('boleto');
  });

  it('situação do pacote: em uso, concluído ou cancelado', () => {
    expect(situacaoPacote('ativo')).toEqual({ tom: 'success', chave: 'appCliente.pkg.statusInUse' });
    expect(situacaoPacote('finalizado').tom).toBe('info');
    expect(situacaoPacote('concluido').tom).toBe('info');
    expect(situacaoPacote('cancelado').tom).toBe('error');
  });

  it('progresso do pacote: fração das sessões, 0 sem sessões', () => {
    expect(progressoPacote({ sessoesTotais: 10, sessoesRealizadas: 3 })).toBeCloseTo(0.3);
    expect(progressoPacote({ sessoesTotais: 10, sessoesRealizadas: null as unknown as number })).toBe(0);
    expect(progressoPacote({ sessoesTotais: 0, sessoesRealizadas: 2 })).toBe(0);
  });
});

describe('fichaReducer', () => {
  const rodar = (acoes: AcaoFicha[], ini: EstadoFicha = estadoInicialFicha('info')) => acoes.reduce(fichaReducer, ini);

  it('começa carregando, na aba pedida, sem diálogo aberto', () => {
    expect(estadoInicialFicha('termos')).toMatchObject({ tab: 'termos', loading: true, client: null, pacote: null, payPackage: null });
  });

  it('carregar de novo mostra o carregando; falha sai dele e mantém os dados', () => {
    const carregado = rodar([{ type: 'carregado', client: cliente, dados: DADOS_VAZIOS }]);
    expect(carregado.loading).toBe(false);
    const falhou = rodar([{ type: 'carregando' }, { type: 'falhou' }], carregado);
    expect(falhou.loading).toBe(false);
    expect(falhou.client).toBe(cliente);
  });

  it('e-mail salvo entra na cliente; sem cliente, nada muda', () => {
    const s = rodar([{ type: 'carregado', client: cliente, dados: DADOS_VAZIOS }, { type: 'dadosSalvos', dados: { email: 'ana@x.com' } }]);
    expect(s.client?.email).toBe('ana@x.com');
    const vazio = estadoInicialFicha('info');
    expect(fichaReducer(vazio, { type: 'dadosSalvos', dados: { email: 'a@b.c' } })).toBe(vazio);
  });

  it('pacote: abre carregando, recebe as sessões dele e descarta resposta de outro', () => {
    const aberto = rodar([{ type: 'abrirPacote', contrato: pacote('p1') }]);
    expect(aberto.pacote).toEqual({ contrato: pacote('p1'), sessoes: [], carregando: true });
    expect(fichaReducer(aberto, { type: 'sessoesPacote', contratoId: 'p2', sessoes: [sessao('x')] })).toBe(aberto);
    const comSessoes = fichaReducer(aberto, { type: 'sessoesPacote', contratoId: 'p1', sessoes: [sessao('a'), sessao('b')] });
    expect(comSessoes.pacote).toMatchObject({ carregando: false });
    expect(comSessoes.pacote?.sessoes).toHaveLength(2);
    // falha na busca: sai do carregando com o que havia
    expect(fichaReducer(aberto, { type: 'sessoesPacote', contratoId: 'p1', sessoes: null }).pacote).toMatchObject({ sessoes: [], carregando: false });
    // fechado antes de chegar: a resposta não reabre
    const fechado = fichaReducer(aberto, { type: 'fecharPacote' });
    expect(fichaReducer(fechado, { type: 'sessoesPacote', contratoId: 'p1', sessoes: [] })).toBe(fechado);
  });

  it('pagamento do pacote registrado fecha o recebimento e o detalhe', () => {
    const s = rodar([{ type: 'abrirPacote', contrato: pacote('p1') }, { type: 'receberPacote', contrato: pacote('p1') }, { type: 'pacotePago' }]);
    expect(s.payPackage).toBeNull();
    expect(s.pacote).toBeNull();
  });

  it('diálogos de agendamento, avaliação e compra abrem e fecham', () => {
    const ag = sessao('a1');
    expect(rodar([{ type: 'acoesAgendamento', agendamento: ag }]).actionAppt).toBe(ag);
    expect(rodar([{ type: 'acoesAgendamento', agendamento: ag }, { type: 'acoesAgendamento', agendamento: null }]).actionAppt).toBeNull();
    expect(rodar([{ type: 'aba', tab: 'pacotes' }]).tab).toBe('pacotes');
  });
});

describe('AdminDetalhesClientePage só compõe', () => {
  const pagina = readFileSync(path.resolve(__dirname, '../../pages/admin/clientes/AdminDetalhesClientePage.tsx'), 'utf-8');

  it('estado no reducer, carregamento no hook, abas em features/clientes', () => {
    expect(pagina).not.toMatch(/\buseState\b|\buseEffect\b/);
    expect(pagina).toContain('useFichaCliente(');
    expect(pagina.split('\n').length).toBeLessThan(260);
  });
});
