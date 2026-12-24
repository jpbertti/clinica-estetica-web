// Detalhes do agendamento (24/12): data e horário `calendario`, local `localizacao`,
// telefone `telefone` e "Pagar online agora" `cartao`, todos ilustrados.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const fonte = readFileSync(path.join(__dirname, 'DetalhesAgendamentoPage.tsx'), 'utf8');

describe('detalhes do agendamento: ícones ilustrados', () => {
  it.each([
    ['icone={<Calendario />}', "iconeSistema('calendario')"],
    ['icone={<Localizacao />}', "iconeSistema('localizacao')"],
    ['icone={<Telefone />}', "iconeSistema('telefone')"],
    ['leftIcon={<Cartao />} onClick={goCheckout}', "iconeSistema('cartao')"],
  ])('%s', (uso, definicao) => {
    expect(fonte).toContain(uso);
    expect(fonte).toContain(definicao);
  });

  it('sem os ícones de traço antigos nesses lugares', () => {
    expect(fonte).not.toMatch(/<CalendarDays \/>|<MapPin \/>|<Phone \/>|<CreditCard /);
  });
});
