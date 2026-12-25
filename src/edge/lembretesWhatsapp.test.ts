// P-14: lembrete de WhatsApp. O banco reserva antes do envio; aqui se confere a
// mensagem, o resultado gravado e o corpo do modelo aprovado da Meta.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  enviarLembretes,
  normalizePhone,
  type DepsLembretes,
  type LembreteReservado,
} from '../../supabase/functions/send-whatsapp-reminders/handler.ts';
import { corpoModeloMeta, type SendResult } from '../../supabase/functions/send-whatsapp-reminders/mensagem.ts';
import { supabaseFalso } from '@/test/supabaseFalso';

const reservado = (o: Partial<LembreteReservado> = {}): LembreteReservado => ({
  log_id: 'l1', tentativa: 1, clinica_id: 'c1', cliente_id: 'k1', agendamento_id: 'a1',
  data_hora: '2027-01-10T17:30:00Z', acao_token: 'tok', template: 'Oi {{cliente}}, {{data}} às {{ hora }}: {{link}}',
  cliente: 'Ana', telefone: '(11) 95555-0141', profissional: 'Bia', servico: 'Limpeza', clinica: 'Bella', ...o,
});

function montar(lotes: LembreteReservado[][], resposta: SendResult = { ok: true }, nome = 'evolution') {
  const fila = [...lotes];
  const banco = supabaseFalso(
    { notificacoes: [] },
    { rpc: { lembretes_reservar: () => ({ data: fila.shift() ?? [], error: null }), lembretes_resultado: () => ({ data: null, error: null }) } },
  );
  const send = vi.fn(async () => resposta);
  const deps: DepsLembretes = {
    svc: banco.svc as unknown as DepsLembretes['svc'],
    provider: { name: nome, send },
    appBaseUrl: 'https://app.test',
    janelaMinutos: 60,
    tempoMaximoMs: 1000,
  };
  const resultados = () => banco.rpcs.filter((r) => r.nome === 'lembretes_resultado').map((r) => r.args);
  return { banco, send, deps, resultados };
}

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));

describe('lembretes de WhatsApp', () => {
  it('monta a mensagem no horário de Brasília e grava o envio', async () => {
    const { deps, send, resultados, banco } = montar([[reservado()]]);
    expect(await enviarLembretes(deps)).toMatchObject({ enviados: 1, falhas: 0 });
    expect(send).toHaveBeenCalledWith('5511955550141', 'Oi Ana, 10/01/2027 às 14:30: https://app.test/lembrete/tok', expect.objectContaining({ servico: 'Limpeza' }));
    expect(resultados()).toEqual([expect.objectContaining({ p_log: 'l1', p_status: 'enviado', p_erro: null })]);
    expect(banco.tabelas.notificacoes).toHaveLength(1);
  });

  it('falha do provedor pede nova tentativa; recusa definitiva não', async () => {
    const a = montar([[reservado()]], { ok: false, error: 'HTTP 500' });
    await enviarLembretes(a.deps);
    expect(a.resultados()[0]).toMatchObject({ p_status: 'falha', p_erro: 'HTTP 500', p_repetir: true });
    const b = montar([[reservado()]], { ok: false, error: 'HTTP 400', definitivo: true });
    await enviarLembretes(b.deps);
    expect(b.resultados()[0]).toMatchObject({ p_status: 'falha', p_repetir: false });
  });

  it('na nova tentativa o aviso do app não se repete', async () => {
    const { deps, banco } = montar([[reservado({ tentativa: 2 })]]);
    await enviarLembretes(deps);
    expect(banco.tabelas.notificacoes).toHaveLength(0);
  });

  it('sem telefone: não chama o provedor, mas avisa no app', async () => {
    const { deps, send, resultados, banco } = montar([[reservado({ telefone: null })]]);
    expect(await enviarLembretes(deps)).toMatchObject({ sem_telefone: 1 });
    expect(send).not.toHaveBeenCalled();
    expect(resultados()[0]).toMatchObject({ p_status: 'sem_telefone', p_telefone: null });
    expect(banco.tabelas.notificacoes).toHaveLength(1);
  });

  it('segue lote a lote até acabar, e para quando o tempo acaba', async () => {
    const a = montar([[reservado()], [reservado({ log_id: 'l2' })]], { ok: true }, 'simulado');
    expect(await enviarLembretes(a.deps)).toMatchObject({ candidatos: 2, simulados: 2 });
    let t = 0;
    const b = montar([[reservado()], [reservado({ log_id: 'l2' })]]);
    expect(await enviarLembretes({ ...b.deps, agora: () => (t += 600) })).toMatchObject({ candidatos: 1 });
  });

  it('telefone: põe o DDI e recusa o que não dá', () => {
    expect(normalizePhone('11 3333-4444')).toBe('551133334444');
    expect(normalizePhone('5511955550141')).toBe('5511955550141');
    expect(normalizePhone('123')).toBe('');
  });
});

describe('modelo aprovado da Meta', () => {
  it('manda as variáveis na ordem, sem vazio nem quebra de linha', () => {
    const corpo = corpoModeloMeta('55', { cliente: 'Ana\nLima', hora: '14:30' }, { nome: 'lembrete', params: 'cliente, hora, link' });
    expect(corpo).toMatchObject({
      type: 'template',
      template: {
        name: 'lembrete',
        language: { code: 'pt_BR' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: 'Ana Lima' }, { type: 'text', text: '14:30' }, { type: 'text', text: 'não informado' }] }],
      },
    });
  });
});
