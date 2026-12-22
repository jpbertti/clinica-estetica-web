// 12.5: o aviso de nota baixa cita o comentário da cliente no fim, entre aspas,
// sem pontuação depois (um comentário terminado em ponto não vira '.".').
import { describe, expect, it } from 'vitest';
import type { NotificationModel } from '@/types/models';
import ptBRResto from '@/i18n/pt-BR-resto';
import enUS from '@/i18n/en-US';
import { renderNotif } from './display';

const DIC: Record<string, Record<string, string>> = { 'pt-BR': ptBRResto, 'en-US': enUS };
const tDe = (lang: string) => (k: string, p: Record<string, string | number> = {}) =>
  DIC[lang][k].replace(/\{(\w+)\}/g, (_, x: string) => String(p[x] ?? ''));

const aviso = (comentario: string) =>
  ({
    id: 'n1', tipo: 'avaliacao_baixa', titulo: 'Avaliação baixa: 2 de 5', mensagem: '',
    metadata: {
      i18n: {
        titleKey: 'notificacoes.avaliacaoBaixa.title',
        msgKey: 'notificacoes.avaliacaoBaixa.msgComentario',
        params: { cliente: 'Juliana Prado', servico: 'Massagem', nota: 2, comentario },
      },
    },
  }) as unknown as NotificationModel;

describe('aviso de nota baixa com comentário', () => {
  it.each(['pt-BR', 'en-US'])('%s: o comentário fecha a mensagem, sem ponto depois das aspas', (lang) => {
    const { mensagem } = renderNotif(aviso('Esperei 30 minutos.'), lang, tDe(lang));
    expect(mensagem.endsWith('"Esperei 30 minutos."')).toBe(true);
    expect(mensagem).not.toContain('.".');
  });
});
