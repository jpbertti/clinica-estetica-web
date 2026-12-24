// Serviço, pacote e confirmação (24/12): os ícones de traço viram os ilustrados
// que o usuário escolheu; a ordem das abas da clínica muda; o detalhe do
// agendamento não sobra espaço no fim.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ORDEM_ABAS } from '@/features/servicos/AbasServicos';

const ler = (f: string) => readFileSync(path.resolve(__dirname, f), 'utf8');

describe('ícones ilustrados de serviço, pacote e confirmação', () => {
  it('detalhes do serviço: investimento `dinheiro`, duração `relogio`', () => {
    const f = ler('ServicoDetalhesPage.tsx');
    expect(f).toContain('icon={<Dinheiro />}');
    expect(f).toContain('icon={<Relogio />}');
  });

  it('detalhes do pacote: sem foto `brilho`, investimento `dinheiro`, sessões `sessoes`, incluído `correto`', () => {
    const f = ler('PacoteDetalhesPage.tsx');
    for (const uso of ['<Brilho />', 'icone={<Dinheiro />}', 'icone={<Sessoes />}', '<Correto />']) expect(f).toContain(uso);
    expect(f).not.toMatch(/<Sparkles|<Wallet|<Repeat|<Check /);
  });

  it('confirmação do agendamento: sem foto `brilho`, data `calendario`, horário `relogio`', () => {
    const f = ler('../agenda/ConfirmacaoAgendamentoPage.tsx');
    for (const uso of ['<Brilho />', '<Linha icon={<Calendario />}', '<Linha icon={<Relogio />}']) expect(f).toContain(uso);
    expect(f).not.toMatch(/<Sparkles|<CalendarDays|<Clock /);
  });

  it('pacote sem foto (contratar e sessões): `brilho`', () => {
    expect(ler('PacoteConfirmacaoPage.tsx')).toContain('<Brilho />');
    expect(ler('PacoteSessaoSelecaoPage.tsx')).toContain('<Brilho />');
  });

  it('"Tenho um cupom" com o `cupom` ilustrado no tamanho de antes (16px; 20px no aplicado)', () => {
    const f = ler('../../../features/cuponsClinica/CampoCupom.tsx');
    expect(f).toContain("iconeSistema('cupom', { tamanho: 'linha' })");
    expect(f).toContain("iconeSistema('cupom', { tamanho: 'menu' })");
    expect(f).not.toContain('TicketPercent');
  });
});

describe('página da clínica e detalhe do agendamento', () => {
  it('abas: Serviços, Pacotes, Equipe, Detalhes, Avaliações', () => {
    expect(ORDEM_ABAS.map((a) => a.aba)).toEqual(['procedimentos', 'pacotes', 'profissionais', 'detalhes', 'avaliacoes']);
  });

  it('detalhe do agendamento sem espaço sobrando no fim', () => {
    const f = ler('../agenda/DetalhesAgendamentoPage.tsx');
    expect(f).not.toContain('min-h-[calc(100dvh-7rem)]');
    expect(f).not.toContain('max-w-6xl pb-10 pt-6');
  });
});
