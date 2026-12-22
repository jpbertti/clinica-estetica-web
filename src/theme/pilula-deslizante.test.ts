/**
 * Guarda da escolha única (DESIGN.md › Movimento › Escolha única): grupo de
 * opções em que a marcada fica verde (`bg-primary` + `text-white` com
 * `aria-pressed`, `aria-checked` ou `aria-selected`) usa a pílula deslizante,
 * pelo `Tabs`, pelo `FiltroChips`, pelo `GrupoDeslizante` ou pelo `usePilulaDeslizante`.
 *
 * NAO_SE_APLICA lista as telas que têm verde marcado, mas não são escolha única
 * em pílula, com o motivo. Ela só encolhe: se a tela deixar de cair na regra, apague a linha.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');

const NAO_SE_APLICA: Record<string, string> = {
  'components/agenda/DayStrip.tsx': 'o dia escolhido fica sempre no meio: andam os dias, não a pílula',
  'components/assinatura/PlanoCard.tsx': 'cartão de plano com contorno; o verde é só a bolinha de marcar',
  'pages/admin/assinatura/AdminEscolherPlanoPage.tsx': 'cartões de escolha com contorno; o verde é só a bolinha',
  'features/evolucao/MapaAplicacao.tsx': 'pontos no desenho; o verde é o número do ponto',
  'features/fotos/components/CompararFotos.tsx': 'escolhe várias fotos',
  'features/servicos/CartoesServicos.tsx': 'abas sublinhadas; o verde é o botão do cartão',
  'pages/admin/agendamentos/AdminListaEsperaPage.tsx': 'dias da semana: marca vários',
  'pages/admin/clientes/EvolucaoPage.tsx': 'áreas: marca várias',
  'pages/super/SuperCuponsPage.tsx': 'filtros que marcam vários',
  'pages/usuario/agenda/AvaliarAtendimentoPage.tsx': 'estrelas e etiquetas (marca várias)',
};

const MARCA = /aria-(pressed|checked|selected)=\{/;
const VERDE = /bg-primary[^'"`]*text-white|text-white[^'"`]*bg-primary/;

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p);
    return p.endsWith('.tsx') && !p.includes('.test.') ? [p] : [];
  });
}

function feitoAMao(texto: string) {
  return MARCA.test(texto) && VERDE.test(texto) && !/usePilulaDeslizante|GrupoDeslizante/.test(texto);
}

describe('escolha única com pílula deslizante', () => {
  const achados = arquivos(SRC)
    .filter((f) => feitoAMao(readFileSync(f, 'utf-8')))
    .map((f) => path.relative(SRC, f).split(path.sep).join('/'));

  it('grupo novo de escolha única usa a pílula deslizante', () => {
    const novos = achados.filter((f) => !(f in NAO_SE_APLICA));
    expect(novos, `Use Tabs, FiltroChips ou GrupoDeslizante:\n${novos.join('\n')}`).toEqual([]);
  });

  it('a lista do que não se aplica só encolhe', () => {
    const sobrando = Object.keys(NAO_SE_APLICA).filter((f) => !achados.includes(f));
    expect(sobrando, `Apague de NAO_SE_APLICA:\n${sobrando.join('\n')}`).toEqual([]);
  });
});
