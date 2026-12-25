// Fase 3, item 3.6: clínicas (vitrine, membros, config financeira) e a
// assinatura da clínica (planos, faturas, troca de plano, cadastro).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { arg, chamou, eq, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { clinicasRepo } from './clinicas';
import { subscriptionsRepo } from './subscriptions';

beforeEach(() => sb.limpar());

const CLINICA = { id: 'c1', nome_comercial: 'Bella', slug: 'bella', cidade: 'SP', uf: 'SP', logo_url: 'l.png', capa_url: 'c.png' };

describe('clínicas', () => {
  it('vitrine: endereço e foto da configuração do admin, com volta para os da clínica', async () => {
    sb.responder({
      clinicas: {
        data: [
          { ...CLINICA, configuracoes_clinica: [{ endereco: 'Rua A, 1', bairro: 'Centro', cidade: 'Campinas', uf: 'SP', logo_url: 'admin.png' }] },
          { ...CLINICA, id: 'c2', configuracoes_clinica: null },
        ],
      },
    });
    const [a, b] = await clinicasRepo.listAtivas();
    expect(a).toMatchObject({ endereco: 'Rua A, 1', bairro: 'Centro', cidade: 'Campinas', logoUrl: 'admin.png', capaUrl: 'admin.png', ativo: true });
    expect(b).toMatchObject({ cidade: 'SP', logoUrl: 'l.png', capaUrl: 'c.png', rua: null });
    expect(eq(sb.de('clinicas')[0], 'ativo')).toBe(true);
  });

  it('todas (super admin), por slug e por id', async () => {
    sb.responder({ clinicas: (c) => (eq(c, 'slug') === 'nada' ? {} : { data: eq(c, 'slug') || eq(c, 'id') ? CLINICA : [CLINICA] }) });
    expect((await clinicasRepo.listAll())[0].nomeComercial).toBe('Bella');
    expect((await clinicasRepo.getBySlug('bella'))?.id).toBe('c1');
    expect(await clinicasRepo.getBySlug('nada')).toBeNull();
    expect((await clinicasRepo.getById('c1'))?.slug).toBe('bella');
  });

  it('config financeira: números, desconto máximo 100% quando falta; sem acesso dá null', async () => {
    sb.responder({ 'rpc:config_financeira': { data: [{ taxa_debito: '1.5', taxa_pix: 0.99 }] } });
    expect(await clinicasRepo.getConfigFinanceira('c1')).toEqual({
      taxaDebito: 1.5,
      taxaCredito: 0,
      taxaCreditoParcelado: 0,
      taxaPix: 0.99,
      descontoMaximoPercentual: 100,
    });
    sb.responder({});
    expect(await clinicasRepo.getConfigFinanceira('c1')).toBeNull();
  });

  it('criar e editar: campos vazios viram null; só manda o que mudou', async () => {
    sb.responder({ clinicas: { data: CLINICA } });
    await clinicasRepo.create({ nomeComercial: 'Bella', slug: 'bella', ativo: true } as any);
    expect(arg(sb.de('clinicas')[0], 'insert')).toMatchObject({ nome_comercial: 'Bella', cidade: null, logo_url: null, ativo: true });
    await clinicasRepo.update('c1', { telefone: '11', ativo: false });
    const upd = arg(sb.de('clinicas')[1], 'update');
    expect(upd).toMatchObject({ telefone: '11', ativo: false });
    expect(Object.keys(upd).sort()).toEqual(['ativo', 'atualizado_em', 'telefone']);
  });

  it('clínicas de um usuário e membros de uma clínica (ignora vínculos quebrados)', async () => {
    sb.responder({
      profissional_clinicas: (c) =>
        eq(c, 'profissional_id')
          ? { data: [{ papel: 'admin', clinica: { id: 'c1', slug: 'bella', nome_comercial: 'Bella' } }, { papel: 'admin', clinica: null }] }
          : { data: [{ papel: 'profissional', profissional: { id: 'p1', nome_completo: 'Ana' } }, { profissional: null }] },
    });
    expect(await clinicasRepo.listAcessosOf('u1')).toEqual([{ clinicaId: 'c1', slug: 'bella', nome: 'Bella', logoUrl: null, papel: 'admin' }]);
    expect(await clinicasRepo.listMembersOf('c1')).toEqual([{ profissionalId: 'p1', nome: 'Ana', email: '', avatarUrl: null, papel: 'profissional' }]);
  });

  it('vincular e desvincular profissional', async () => {
    await clinicasRepo.linkProfessional({ profissionalId: 'p1', clinicaId: 'c1', papel: 'parceiro' });
    expect(arg(sb.de('profissional_clinicas')[0], 'upsert')).toEqual({ profissional_id: 'p1', clinica_id: 'c1', papel: 'parceiro', ativo: true });
    await clinicasRepo.unlinkProfessional('p1', 'c1');
    expect(arg(sb.de('profissional_clinicas')[1], 'update')).toEqual({ ativo: false });
  });

  it('busca perfil pelo e-mail sem espaços', async () => {
    sb.responder({ perfis: { data: { id: 'u1', nome_completo: 'Ana', email: 'a@x', tipo: 'cliente' } } });
    expect(await clinicasRepo.findProfileByEmail('  a@x ')).toEqual({ id: 'u1', nome: 'Ana', email: 'a@x', tipo: 'cliente', avatarUrl: null });
    expect(chamou(sb.de('perfis')[0], 'ilike', 'email', 'a@x')).toBe(true);
    sb.responder({});
    expect(await clinicasRepo.findProfileByEmail('x')).toBeNull();
  });
});

describe('assinatura da clínica', () => {
  it('planos: preços em número, recursos sempre lista', async () => {
    sb.responder({ planos_assinatura: { data: [{ id: 'pl1', nome: 'Pro', preco_mensal: '199.9', preco_original: null, recursos: null }] } });
    const [p] = await subscriptionsRepo.listAtivos();
    expect(p).toMatchObject({ precoMensal: 199.9, precoOriginal: null, recursos: [], ordem: 0, ativo: true });
    await subscriptionsRepo.listAll();
    expect(eq(sb.de('planos_assinatura')[1], 'ativo')).toBeUndefined();
  });

  it('assinatura e plano da clínica', async () => {
    sb.responder({
      assinaturas_clinicas: (c) =>
        chamou(c, 'select', '*, plano:plano_id(nome)')
          ? { data: { id: 'a1', clinica_id: 'c1', status: 'ativa', valor_pago_ultimo: '99', plano: { nome: 'Pro' } } }
          : { data: { plano: { nome: 'Pro', recursos_codigos: ['nfe'] } } },
    });
    expect(await subscriptionsRepo.getByClinica('c1')).toMatchObject({ planoNome: 'Pro', valorPagoUltimo: 99, ciclo: null, cardLast4: null });
    expect(await subscriptionsRepo.getPlanByClinica('c1')).toEqual({ nome: 'Pro', recursosCodigos: ['nfe'] });
    sb.responder({});
    expect(await subscriptionsRepo.getByClinica('c1')).toBeNull();
    expect(await subscriptionsRepo.getPlanByClinica('c1')).toBeNull();
  });

  it('preços por ciclo e faturas', async () => {
    sb.responder({
      planos_precos_ciclo: { data: [{ plano_id: 'pl1', ciclo: 'anual', preco_mensal: '150', preco_mensal_original: '199' }] },
      assinaturas_faturas: { data: [{ id: 'f1', valor: '199.9', status: 'pendente', criado_em: 'X' }] },
    });
    expect(await subscriptionsRepo.listPrecosCiclo()).toEqual([{ planoId: 'pl1', ciclo: 'anual', precoMensal: 150, precoMensalOriginal: 199 }]);
    expect((await subscriptionsRepo.listFaturas('c1'))[0]).toMatchObject({ valor: 199.9, pixPayload: null, urlFatura: null });
  });

  it('assinar, prever, trocar, desistir e cancelar vão pelas funções do servidor', async () => {
    sb.responder((c) => (c.alvo.startsWith('fn:') ? { data: { ok: true } } : undefined));
    await subscriptionsRepo.createSubscription({ clinicaId: 'c1', planoId: 'pl1', ciclo: 'mensal', forma: 'pix' });
    await subscriptionsRepo.previewChange('c1', 'pl2', 'anual');
    await subscriptionsRepo.changePlan('c1', 'pl2', 'anual');
    await subscriptionsRepo.cancelChange('c1');
    expect(await subscriptionsRepo.cancel('c1')).toEqual({ ok: true });
    const corpos = sb.de('fn:subscription-manage').map((c) => (arg(c, 'invoke') as { body: { action: string } }).body.action);
    expect(corpos).toEqual(['preview', 'change', 'cancel_change', 'cancel']);
    expect((arg(sb.de('fn:subscription-create')[0], 'invoke') as any).body).toMatchObject({ planoId: 'pl1', forma: 'pix' });
  });

  it('falha de rede nas funções: volta ok=false com o motivo, sem lançar', async () => {
    sb.responder((c) => (c.alvo.startsWith('fn:') ? { error: { message: 'Failed to fetch' } } : undefined));
    const esperado = { ok: false, code: 'invoke_error', message: 'Failed to fetch' };
    expect(await subscriptionsRepo.createSubscription({ clinicaId: 'c1', planoId: 'p', ciclo: 'mensal', forma: 'pix' })).toEqual(esperado);
    expect(await subscriptionsRepo.previewChange('c1', 'p', 'mensal')).toEqual(esperado);
    expect(await subscriptionsRepo.changePlan('c1', 'p', 'mensal')).toEqual(esperado);
    expect(await subscriptionsRepo.cancelChange('c1')).toEqual(esperado);
    expect(await subscriptionsRepo.cancel('c1')).toEqual(esperado);
  });

  it('troca pendente: upgrade com diferença ou agendada', async () => {
    sb.responder({ assinaturas_trocas: { data: { id: 't1', tipo: 'upgrade', ciclo: 'mensal', valor_ciclo: '299', diferenca: '50.5', plano: { nome: 'Empresarial' } } } });
    expect(await subscriptionsRepo.getTrocaPendente('c1')).toEqual({
      id: 't1', tipo: 'upgrade', planoNome: 'Empresarial', ciclo: 'mensal', valorCiclo: 299, diferenca: 50.5, urlFatura: null, valeEm: null,
    });
    sb.responder({ assinaturas_trocas: { data: { id: 't2', tipo: 'downgrade', diferenca: null } } });
    expect(await subscriptionsRepo.getTrocaPendente('c1')).toMatchObject({ tipo: 'agendada', diferenca: null, planoNome: '' });
    sb.responder({});
    expect(await subscriptionsRepo.getTrocaPendente('c1')).toBeNull();
  });

  it('cadastro de clínica: devolve os ids; recusa vira erro com código', async () => {
    const input = { ownerEmail: 'a@x', ownerPassword: 'x', ownerNome: 'A', clinicaNome: 'B', clinicaSlug: 'b', planoId: 'p', captchaToken: 't', aceiteVersao: '2026-12-05', privacidadeVersao: '2026-12-05' };
    sb.responder({ 'fn:cadastrar-clinica': { data: { ok: true, userId: 'u1', clinicaId: 'c1', trialAte: 'D' } } });
    expect(await subscriptionsRepo.registerClinicOwner(input)).toEqual({ userId: 'u1', clinicaId: 'c1', trialAte: 'D', confirmacaoEnviada: true });
    // E-mail de confirmação que não saiu: a tela orienta a pedir o link pelo "Esqueci a senha".
    sb.responder({ 'fn:cadastrar-clinica': { data: { ok: true, userId: 'u1', clinicaId: 'c1', trialAte: 'D', confirmacaoEnviada: false } } });
    expect(await subscriptionsRepo.registerClinicOwner(input)).toMatchObject({ confirmacaoEnviada: false });
    sb.responder({ 'fn:cadastrar-clinica': { data: { ok: false, code: 'slug_em_uso', message: 'Endereço já usado.' } } });
    await expect(subscriptionsRepo.registerClinicOwner(input)).rejects.toMatchObject({ message: 'Endereço já usado.', code: 'slug_em_uso' });
    sb.responder({ 'fn:cadastrar-clinica': { error: { message: 'rede' } } });
    await expect(subscriptionsRepo.registerClinicOwner(input)).rejects.toThrow('rede');
  });

  it('endereço da clínica nova: UF maiúscula, vazios viram null e sincroniza a lista', async () => {
    await subscriptionsRepo.setClinicEndereco('c1', { endereco: 'Rua A, 1', uf: 'sp', bairro: '' });
    expect(arg(sb.de('configuracoes_clinica')[0], 'update')).toMatchObject({ endereco: 'Rua A, 1', uf: 'SP', bairro: null, cep: null });
    expect(sb.de('rpc:update_clinic_address')[0].chamadas[0].a[0]).toEqual({ p_clinica: 'c1', p_endereco: 'Rua A, 1', p_cidade: '', p_uf: 'SP' });
  });

  it('endereço: erro ao salvar a config sobe e não sincroniza', async () => {
    sb.responder({ configuracoes_clinica: { error: { message: 'sem permissão' } } });
    await expect(subscriptionsRepo.setClinicEndereco('c1', { endereco: 'x' })).rejects.toBeTruthy();
    expect(sb.de('rpc:update_clinic_address')).toHaveLength(0);
  });
});
