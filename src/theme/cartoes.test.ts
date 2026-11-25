/**
 * Guarda de cartões, raios e transições (ver DESIGN.md › Cartões e raios e › Movimento).
 * - Cartão é `bg-bg-card` (branco) em todo o app; `bg-white` sólido só no branco que não é
 *   cartão: sobre foto e a bolinha do interruptor (lista BRANCO_DE_PROPOSITO).
 * - Raio vem da escala (`rounded-xl` botão e campo, `rounded-2xl` cartão, `rounded-full` pílula).
 *   Raio avulso (`rounded-[15px]`) só nas telas que ainda vão ser refeitas (RAIO_AVULSO_PENDENTE).
 *   A lista só encolhe: ao refazer uma tela, tire os raios avulsos e apague a linha dela aqui.
 * - Nada de `transition-all`: diga o que anima (`transition`, `transition-colors`, `transition-[width]`).
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');

function arquivos(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p, ext);
    return ext.test(p) && !/\.test\.tsx?$/.test(p) ? [p] : [];
  });
}

const rel = (p: string) => path.relative(SRC, p).split(path.sep).join('/');

function contar(ext: RegExp, re: RegExp): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of arquivos(SRC, ext)) {
    const n = (readFileSync(f, 'utf-8').match(re) ?? []).length;
    if (n) out[rel(f)] = n;
  }
  return out;
}

/** Branco que não é cartão: fica `bg-white`. */
const BRANCO_DE_PROPOSITO: Record<string, number> = {
  'components/ui/Toggle.tsx': 1, // bolinha do interruptor
  'pages/usuario/agenda/AgendaPage.tsx': 3, // pontos e setas do carrossel, sobre a foto
  'pages/usuario/agenda/DetalhesAgendamentoPage.tsx': 1, // selo de status sobre a foto
};

/** Telas ainda no visual antigo. Só pode encolher. */
const RAIO_AVULSO_PENDENTE: Record<string, number> = {
  'components/common/AtividadesScreen.tsx': 5,
  'components/common/LanguageSwitcher.tsx': 2,
  'components/common/UserNotificationsModal.tsx': 2,
  'pages/landing/LandingNovaPage.tsx': 6,
  'pages/usuario/agenda/AgendaPage.tsx': 7,
  'pages/usuario/agenda/AvaliarAtendimentoPage.tsx': 3,
  'pages/usuario/agenda/CancelarAgendamentoPage.tsx': 4,
  'pages/usuario/agenda/CheckoutPage.tsx': 7,
  'pages/usuario/agenda/DetalhesAgendamentoPage.tsx': 5,
  'pages/usuario/agenda/OpcoesPagamentoPage.tsx': 5,
  'pages/usuario/perfil/AjudaSuportePage.tsx': 3,
  'pages/usuario/perfil/HistoricoAvaliacoesPage.tsx': 2,
  'pages/usuario/perfil/MeusPacotesPage.tsx': 2,
  'pages/usuario/perfil/MeusProdutosPage.tsx': 3,
  'pages/usuario/perfil/MinhasFichasPage.tsx': 2,
  'pages/usuario/servicos/PacoteConfirmacaoPage.tsx': 4,
  'pages/usuario/servicos/PacoteDetalhesPage.tsx': 4,
  'pages/usuario/servicos/PacoteSessaoSelecaoPage.tsx': 5,
  'pages/usuario/servicos/ServicoDetalhesPage.tsx': 3,
  'pages/usuario/servicos/ServicosPage.tsx': 12,
};

describe('cartões, raios e transições', () => {
  it('cartão usa bg-bg-card; bg-white só no branco de propósito', () => {
    const achado = contar(/\.tsx$/, /\bbg-white\b(?![/\w-])/g);
    expect(achado, 'bg-white novo em cartão? Use bg-bg-card. Branco sobre foto? Acrescente em BRANCO_DE_PROPOSITO.').toEqual(
      BRANCO_DE_PROPOSITO,
    );
  });

  it('raio avulso só nas telas pendentes, e a lista só encolhe', () => {
    const achado = contar(/\.tsx$/, /\brounded(?:-[a-z]{1,2})?-\[[^\]]+\]/g);
    expect(
      achado,
      'Use a escala (rounded-xl, rounded-2xl, rounded-full). Tela refeita? Atualize ou apague a linha dela em RAIO_AVULSO_PENDENTE.',
    ).toEqual(RAIO_AVULSO_PENDENTE);
  });

  it('nenhum transition-all', () => {
    const achado = contar(/\.(tsx|css)$/, /\btransition-all\b/g);
    expect(achado, 'Diga o que anima: transition, transition-colors, transition-[width]...').toEqual({});
  });
});
