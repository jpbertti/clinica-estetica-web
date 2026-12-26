// Fase 3, item 3.6: regras puras de features (ficha de anamnese, mensalidades
// do super admin, LGPD e a página de status).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('@/lib/env', () => ({ env: { supabaseUrl: 'https://proj.supabase.co', supabaseAnonKey: 'anon' } }));

import {
  collectKeys,
  emptyField,
  emptySchema,
  emptySection,
  hasOptions,
  normalizeSchema,
  slugify,
  uniqueKey,
} from './anamnese/schema/validate';
import { mergeRespostas, splitRespostas } from './anamnese/utils/audience';
import type { FichaSchema } from './anamnese/schema/types';
import {
  diasAtraso,
  linhasDoMes,
  linkWhatsApp,
  listarMensalidades,
  nomeDoMes,
  situacaoFatura,
  somarMes,
  totaisDoMes,
  type MensalidadeClinica,
  type MensalidadeFatura,
} from './mensalidades/mensalidades';
import { baixarMeusDados, excluirMeusDados, registrarConsentimento, CONSENT_VERSION } from './lgpd/consent';
import { checkDatabase, checkEdgeFunctions, overallState, runAllChecks } from './status/health';

beforeEach(() => sb.limpar());

describe('ficha de anamnese: schema', () => {
  it('slug: sem acento, minúsculo, com _ e no máximo 40 letras', () => {
    expect(slugify('Pressão Arterial (mmHg)')).toBe('pressao_arterial_mmhg');
    expect(slugify('')).toBe('campo');
    expect(slugify('!!!')).toBe('campo');
    expect(slugify('a'.repeat(60))).toHaveLength(40);
  });

  it('chave única: acrescenta _2, _3...', () => {
    expect(uniqueKey('Alergia', new Set())).toBe('alergia');
    expect(uniqueKey('Alergia', new Set(['alergia', 'alergia_2']))).toBe('alergia_3');
  });

  it('schema vindo do banco: qualquer lixo vira uma ficha válida', () => {
    expect(normalizeSchema(null, 'Facial')).toEqual({ tipo: 'facial', titulo: 'Facial', schemaVersao: 1, sections: [] });
    const s = normalizeSchema({
      tipo: 'corporal',
      titulo: 'Corporal',
      schemaVersao: 3,
      sections: [
        {
          title: 'Hábitos',
          audience: 'profissional',
          description: 'd',
          fields: [
            { label: 'Fuma?', type: 'boolean_detail', detailLabel: 'Quanto?', detailKey: 'fuma_qtd' },
            { key: 'pele', label: 'Pele', type: 'select', options: [{ value: 'oleosa' }, null, { value: 1, label: 'Seca' }] },
            { label: 'IMC', type: 'computed', computeId: 'imc', dependsOn: ['peso', 2], fullWidth: true, hint: 'h', placeholder: 'p' },
            { label: 'X', type: 'desconhecido', showIf: { key: 'a', equals: true }, rows: [], columns: [] },
          ],
        },
        'lixo',
      ],
    });
    expect(s.tipo).toBe('corporal');
    expect(s.schemaVersao).toBe(3);
    const [sec, vazia] = s.sections;
    expect(sec).toMatchObject({ key: 'habitos', title: 'Hábitos', audience: 'profissional', description: 'd' });
    expect(vazia).toMatchObject({ key: 'secao', title: 'Seção', audience: 'cliente', fields: [] });
    const [fuma, pele, imc, x] = sec.fields;
    expect(fuma).toMatchObject({ key: 'fuma', type: 'boolean_detail', detailKey: 'fuma_qtd', detailLabel: 'Quanto?' });
    expect(pele.options).toEqual([{ value: 'oleosa', label: 'oleosa' }, { value: '1', label: 'Seca' }]);
    expect(imc).toMatchObject({ computeId: 'imc', dependsOn: ['peso', '2'], fullWidth: true, hint: 'h', placeholder: 'p' });
    expect(x).toMatchObject({ type: 'text', showIf: { key: 'a', equals: true }, rows: [], columns: [] });
    expect([...collectKeys(s)]).toEqual(['fuma', 'pele', 'imc', 'x']);
  });

  it('fábricas do editor', () => {
    expect(emptyField('Alergia', new Set(['alergia']))).toEqual({ key: 'alergia_2', label: 'Alergia', type: 'text' });
    expect(emptySection()).toEqual({ key: 'nova_secao', title: 'Nova seção', audience: 'profissional', fields: [] });
    expect(emptySchema().sections).toEqual([]);
    expect(['select', 'multiselect', 'checklist', 'text'].map((t) => hasOptions(t as never))).toEqual([true, true, true, false]);
  });

  it('respostas: separa o que a cliente responde do que é da profissional', () => {
    const schema: FichaSchema = {
      tipo: 'facial',
      titulo: 'F',
      schemaVersao: 1,
      sections: [
        { key: 'a', title: 'A', audience: 'cliente', fields: [{ key: 'alergia', label: 'A', type: 'boolean_detail' }, { key: 'fuma', label: 'F', type: 'boolean_detail', detailKey: 'fuma_qtd' }] },
        { key: 'b', title: 'B', audience: 'profissional', fields: [{ key: 'fototipo', label: 'F', type: 'select' }] },
      ],
    };
    const valores = { alergia: true, alergia_detalhe: 'dipirona', fuma: true, fuma_qtd: '5', fototipo: 'III', solto: 1 };
    const { cliente, profissional } = splitRespostas(schema, valores);
    expect(cliente).toEqual({ alergia: true, alergia_detalhe: 'dipirona', fuma: true, fuma_qtd: '5' });
    expect(profissional).toEqual({ fototipo: 'III', solto: 1 });
    expect(mergeRespostas(cliente, profissional)).toEqual(valores);
  });
});

describe('mensalidades (super admin)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 15, 12));
  });
  afterEach(() => vi.useRealTimers());

  const fatura = (extra: Partial<MensalidadeFatura>): MensalidadeFatura => ({
    id: 'f',
    clinicaId: 'c',
    descricao: null,
    valor: 100,
    status: 'pendente',
    vencimento: '2026-11-20',
    pagoEm: null,
    formaPagamento: null,
    urlFatura: null,
    ...extra,
  });

  it('situação: pendente com vencimento passado conta como vencida', () => {
    expect(situacaoFatura(fatura({}))).toBe('aberto');
    expect(situacaoFatura(fatura({ vencimento: '2026-11-10' }))).toBe('vencido');
    expect(situacaoFatura(fatura({ vencimento: null }))).toBe('aberto');
    expect(situacaoFatura(fatura({ status: 'pago' }))).toBe('pago');
    expect(situacaoFatura(fatura({ status: 'estornado' }))).toBe('cancelado');
    expect(situacaoFatura(fatura({ status: 'vencido' }))).toBe('vencido');
  });

  it('dias de atraso', () => {
    expect(diasAtraso(fatura({ vencimento: '2026-11-10' }))).toBe(5);
    expect(diasAtraso(fatura({}))).toBe(0);
    expect(diasAtraso(fatura({ status: 'vencido', vencimento: null }))).toBe(0);
  });

  it('meses: nome, soma e virada de ano', () => {
    expect(nomeDoMes('2026-11', 'pt-BR')).toBe('Novembro de 2026');
    expect(somarMes('2026-12', 1)).toBe('2027-01');
    expect(somarMes('2026-01', -1)).toBe('2025-12');
  });

  it('linhas do mês: quem precisa de atenção primeiro e os totais', () => {
    const clinica = (nome: string, faturas: MensalidadeFatura[], statusAssinatura: string | null = 'ativa') =>
      ({ id: nome, nome, faturas, statusAssinatura }) as MensalidadeClinica;
    const linhas = linhasDoMes(
      [
        clinica('Zeta', [fatura({ status: 'pago', valor: 199 })]),
        clinica('Beta', [fatura({ vencimento: '2026-11-01', valor: 99 })]),
        clinica('Alfa', [fatura({ valor: 299 })]),
        clinica('Gama', [], 'trial'),
        clinica('Delta', [fatura({ vencimento: '2026-10-20', status: 'pago' })]),
      ],
      '2026-11',
    );
    expect(linhas.map((l) => [l.clinica.nome, l.situacao])).toEqual([
      ['Beta', 'vencido'],
      ['Alfa', 'aberto'],
      ['Zeta', 'pago'],
      ['Gama', 'teste'],
      ['Delta', 'sem'],
    ]);
    expect(totaisDoMes(linhas)).toEqual({ recebido: 199, aberto: 299, vencido: 99, pagas: 1, abertas: 1, vencidas: 1, semCobranca: 2 });
  });

  it('várias cobranças no mês: soma todas e mostra a mais urgente (T-17)', () => {
    const c = {
      id: 'c',
      nome: 'Alfa',
      statusAssinatura: 'ativa',
      faturas: [
        fatura({ id: 'paga', status: 'pago', valor: 199 }),
        fatura({ id: 'vencida', vencimento: '2026-11-01', valor: 50 }),
        fatura({ id: 'cancelada', status: 'cancelado', valor: 999 }),
        // Cobrança avulsa sem vencimento: vale o mês em que foi paga.
        fatura({ id: 'avulsa', status: 'pago', vencimento: null, pagoEm: '2026-11-03', valor: 10 }),
      ],
    } as MensalidadeClinica;
    const [linha] = linhasDoMes([c], '2026-11');
    expect(linha.situacao).toBe('vencido');
    expect(linha.fatura?.id).toBe('vencida');
    expect(linha.faturas).toHaveLength(4);
    expect(linha.valor).toBe(259);
    expect(totaisDoMes([linha])).toEqual({ recebido: 209, aberto: 0, vencido: 50, pagas: 0, abertas: 0, vencidas: 1, semCobranca: 0 });
  });

  it('WhatsApp: põe o 55 só em número nacional', () => {
    expect(linkWhatsApp('(11) 98888-7777')).toBe('https://wa.me/5511988887777');
    expect(linkWhatsApp('+55 11 98888-7777')).toBe('https://wa.me/5511988887777');
  });

  it('lista: junta assinatura, cobranças e responsáveis de cada clínica', async () => {
    sb.responder({
      clinicas: { data: [{ id: 'c1', nome_comercial: 'Bella', ativo: true }, { id: 'c2', ativo: false }] },
      assinaturas_clinicas: { data: [{ clinica_id: 'c1', status: 'ativa', ciclo: 'mensal', plano: { nome: 'Pro' } }] },
      assinaturas_faturas: { data: [{ id: 'f1', clinica_id: 'c1', valor: '199.9', status: 'pago' }, { id: 'f2', clinica_id: 'c1', status: 'pendente' }] },
      profissional_clinicas: { data: [{ clinica_id: 'c1', perfil: { nome_completo: 'Ana', email: 'a@x' } }, { clinica_id: 'c1', perfil: null }] },
    });
    const [a, b] = await listarMensalidades();
    expect(a).toMatchObject({ nome: 'Bella', plano: 'Pro', statusAssinatura: 'ativa', ciclo: 'mensal', responsaveis: [{ nome: 'Ana', email: 'a@x', telefone: null }] });
    expect(a.faturas.map((f) => [f.id, f.valor])).toEqual([['f1', 199.9], ['f2', 0]]);
    expect(b).toMatchObject({ nome: '', ativo: false, plano: null, faturas: [], responsaveis: [] });
  });

  it('lista: qualquer consulta com erro derruba a tela (em vez de mostrar meia lista)', async () => {
    sb.responder({ assinaturas_faturas: { error: { message: 'permission denied' } } });
    await expect(listarMensalidades()).rejects.toMatchObject({ message: 'permission denied' });
  });
});

describe('LGPD', () => {
  it('registra o aceite com a versão vigente', async () => {
    await registrarConsentimento('a@x', 'cadastro_cliente');
    expect(sb.de('rpc:registrar_consentimento')[0].chamadas[0].a[0]).toMatchObject({
      p_email: 'a@x',
      p_documento: 'privacidade_termos',
      p_versao: CONSENT_VERSION,
      p_contexto: 'cadastro_cliente',
    });
  });

  it('falha ao registrar o aceite não bloqueia o cadastro', async () => {
    const quebrado = sb.cliente.rpc;
    sb.cliente.rpc = () => {
      throw new Error('rede');
    };
    try {
      await expect(registrarConsentimento('a@x', 'cadastro_clinica')).resolves.toBeUndefined();
    } finally {
      sb.cliente.rpc = quebrado;
    }
  });

  it('baixar meus dados: gera um arquivo JSON', async () => {
    sb.responder({ 'rpc:exportar_meus_dados': { data: { perfil: { nome: 'Ana' } } } });
    const criar = vi.fn(() => 'blob:x');
    const soltar = vi.fn();
    Object.assign(URL, { createObjectURL: criar, revokeObjectURL: soltar });
    const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await baixarMeusDados();
    expect(clique).toHaveBeenCalled();
    expect(criar).toHaveBeenCalledWith(expect.any(Blob));
    expect(soltar).toHaveBeenCalledWith('blob:x');
    expect(document.querySelector('a[download]')).toBeNull();
  });

  it('excluir a conta: apaga antes as fotos da pasta da pessoa e depois chama o banco', async () => {
    sb.responder({
      'auth:getSession': { data: { session: { user: { id: 'u1' } } } },
      'storage:perfis': (c) => (c.chamadas[0]?.m === 'list' ? { data: [{ name: 'avatar_a.webp' }, { name: 'avatar_b.webp' }] } : { data: [] }),
    });
    await excluirMeusDados();
    const [lista, apaga] = sb.de('storage:perfis');
    expect(lista.chamadas[0]).toEqual({ m: 'list', a: ['u1', { limit: 100 }] });
    expect(apaga.chamadas[0]).toEqual({ m: 'remove', a: [['u1/avatar_a.webp', 'u1/avatar_b.webp']] });
    expect(sb.de('rpc:excluir_meus_dados')).toHaveLength(1);
  });

  it('excluir a conta: falha ao apagar a foto não impede a exclusão', async () => {
    sb.responder({ 'auth:getSession': { data: { session: null } } });
    await excluirMeusDados();
    expect(sb.de('storage:perfis')).toHaveLength(0);
    expect(sb.de('rpc:excluir_meus_dados')).toHaveLength(1);
  });

  it('exportar ou excluir com erro: avisa', async () => {
    sb.responder({ 'rpc:exportar_meus_dados': { error: { message: 'x' } }, 'rpc:excluir_meus_dados': { error: { message: 'y' } } });
    await expect(baixarMeusDados()).rejects.toMatchObject({ message: 'x' });
    await expect(excluirMeusDados()).rejects.toMatchObject({ message: 'y' });
  });
});

describe('página de status', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('banco: ok ou fora do ar com o motivo', async () => {
    expect((await checkDatabase()).state).toBe('ok');
    sb.responder({ planos_assinatura: { error: { message: 'timeout' } } });
    expect(await checkDatabase()).toMatchObject({ state: 'down', detail: 'timeout' });
  });

  it('funções: 200 ok, 503 degradado, outro erro fora do ar', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    fetch.mockResolvedValueOnce({ ok: true, status: 200 });
    expect((await checkEdgeFunctions()).state).toBe('ok');
    expect(fetch.mock.calls[0][0]).toBe('https://proj.supabase.co/functions/v1/health');
    expect(fetch.mock.calls[0][1].headers).toMatchObject({ apikey: 'anon' });
    fetch.mockResolvedValueOnce({ ok: false, status: 503 });
    expect((await checkEdgeFunctions()).state).toBe('degraded');
    fetch.mockResolvedValueOnce({ ok: false, status: 500 });
    expect(await checkEdgeFunctions()).toMatchObject({ state: 'down', detail: 'HTTP 500' });
    fetch.mockRejectedValueOnce(new Error('offline'));
    expect(await checkEdgeFunctions()).toMatchObject({ state: 'down', detail: 'offline' });
  });

  it('estado geral é o pior dos componentes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503 })));
    const itens = await runAllChecks();
    expect(itens.map((i) => [i.key, i.result.state])).toEqual([
      ['app', 'ok'],
      ['db', 'ok'],
      ['edge', 'degraded'],
    ]);
    expect(overallState(itens)).toBe('degraded');
    const r = (state: string) => ({ key: 'app' as const, result: { state: state as never } });
    expect(overallState([r('ok'), r('down'), r('degraded')])).toBe('down');
    expect(overallState([r('ok'), r('ok')])).toBe('ok');
    expect(overallState([r('ok'), r('unknown')])).toBe('unknown');
  });
});
