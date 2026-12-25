// Fase 2, itens 2.2 (Banca 28/11, C3) e 2.4 (T3): contrato do pacote.
// 2.2: a Confirmação ignorava o erro da criação do contrato e marcava a sessão
//      como avulsa, sem cobrança. Agora para com "Pacote indisponível".
// 7.5: a busca e a criação do contrato foram para packagesRepo.contratoAtivoOuNovo.
// 2.4: o valor cobrado sai do contrato, não do modelo atual (testes de conta em
//      src/features/atendimentos/packagePayment.test.ts).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { packagesRepo } from '@/repositories/packages';
import { ptBR } from '@/i18n/completo';
import enUS from '@/i18n/en-US';

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('Confirmação: contrato do pacote (2.2)', () => {
  const fonte = ler('src/pages/usuario/agenda/ConfirmacaoAgendamentoPage.tsx');

  const entrada = {
    clinicaId: 'c1', clienteId: 'u1', templateId: 't1', profissionalId: 'p1', valorPago: 90, sessoesTotais: 5,
  };
  const insertDoContrato = () =>
    sb.de('pacotes_contratados').find((c) => c.chamadas.some((x) => x.m === 'insert'));

  beforeEach(() => sb.limpar());

  it('reaproveita o contrato ativo do cliente', async () => {
    sb.responder(() => ({ data: { id: 'k1' } }));
    await expect(packagesRepo.contratoAtivoOuNovo(entrada)).resolves.toBe('k1');
    expect(insertDoContrato()).toBeUndefined();
  });

  it('sem contrato ativo, cria um com o valor vigente', async () => {
    sb.responder((c) => (c.chamadas.some((x) => x.m === 'insert') ? { data: { id: 'k2' } } : { data: null }));
    await expect(packagesRepo.contratoAtivoOuNovo(entrada)).resolves.toBe('k2');
    expect(arg(insertDoContrato()!, 'insert')).toMatchObject({ valor_pago: 90, sessoes_totais: 5, status: 'ativo' });
  });

  it('lança quando a busca ou a criação do contrato falha', async () => {
    sb.responder(() => ({ error: { message: 'recusado' } }));
    await expect(packagesRepo.contratoAtivoOuNovo(entrada)).rejects.toThrow('recusado');
    // Busca vazia e insert sem id: também não há contrato.
    sb.responder(() => ({ data: null }));
    await expect(packagesRepo.contratoAtivoOuNovo(entrada)).rejects.toThrow();
  });

  it('sem contrato, para e mostra o motivo (ou "Pacote indisponível")', () => {
    expect(fonte).toMatch(
      /await packagesRepo\.contratoAtivoOuNovo\([\s\S]*?\} catch \(e\) \{[\s\S]*?throw new Error\(humanizeError\(e, t\('confirmacao\.errPackage'\)\), \{ cause: e \}\)/
    );
    expect(ptBR['confirmacao.errPackage']).toBe('Pacote indisponível nesta clínica.');
    expect(enUS['confirmacao.errPackage']).toBeTruthy();
  });

  it('o valor do contrato criado pela clínica segue a promoção vigente', () => {
    expect(fonte).toContain('valorPago: pacotePrecoVigente(pacote)');
  });
});

describe('pagamento do pacote usa o valor do contrato (2.4)', () => {
  it('a ficha do cliente não recalcula pelo modelo', () => {
    const fonte = ler('src/pages/admin/clientes/AdminDetalhesClientePage.tsx');
    expect(fonte).toContain('packageContractAmount(pkg)');
    expect(fonte).not.toContain('t?.precoPromocional');
  });
});
